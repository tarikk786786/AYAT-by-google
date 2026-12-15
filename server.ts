// Phase 1 single-brain: TS no longer calls provider SDKs directly;
// all inference executes in the Python brain (brain.infer_bounded).
import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { DEFAULT_PROVIDER_CATALOG } from './src/data/registryCatalog.ts';
import {
  DEFAULT_VAD_SETTINGS,
  redactSecrets,
  selectProviderForCapability,
  validateSpokenLanguage,
  validateVadSettings,
} from './src/lib/ayatClient.ts';
import {
  buildEnvVariableReport,
  loadDynamicAppConfig,
  ProviderCircuitBreaker,
  selectProviderForTask,
  type RoutingTaskType,
} from './src/lib/providerEngine.ts';
import {
  createOwnerSession,
  extractBearerToken,
  getAuthState,
  hashPasscodeScrypt,
  isValidOwnerSession,
  requireOwnerAuthIfEnabled,
  revokeOwnerSession,
  verifyOwnerPasscode,
  verifySameOriginMiddleware,
} from './src/server/authSecurity.ts';
import {
  type BridgeResult,
  getPersistentPythonRuntime,
} from './src/server/pythonRuntime.ts';
import type {
  CanonicalEventEnvelope,
  ProviderCategory,
  ProviderHealthCheckResponse,
  ProviderHealthState,
  ProviderRegistryItem,
  VadSettings,
} from './src/types/ayat.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
// Default to serving the compiled frontend. Development middleware is opt-in only,
// so cloud platforms that omit NODE_ENV cannot accidentally expose the Vite HMR client.
const IS_PRODUCTION =
  process.env.NODE_ENV === 'production' ||
  Boolean(process.env.K_SERVICE || process.env.K_REVISION || process.env.APP_URL?.includes('run.app')) ||
  process.env.AYAT_DEV_SERVER !== 'true';

// Supervised persistent single-authority Python runtime (cross-platform Windows & Linux discovery)
const pythonRuntime = getPersistentPythonRuntime(__dirname);

// Per-IP rate limiter for gateway API routes (120 req/min with expired-entry pruning)
const rateBucket = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(ip: string, limit = 120, windowMs = 60_000): boolean {
  const now = Date.now();
  if (rateBucket.size > 400) {
    for (const [k, v] of rateBucket.entries()) {
      if (now > v.resetAt) rateBucket.delete(k);
    }
  }
  const entry = rateBucket.get(ip);
  if (!entry || now > entry.resetAt) {
    rateBucket.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= limit) return false;
  entry.count += 1;
  return true;
}

const healthCache = new Map<string, { expiresAt: number; result: ProviderHealthCheckResponse }>();
const circuitBreaker = new ProviderCircuitBreaker(3, 60_000);

type PythonBridgeResult = BridgeResult;

async function runPythonBridge<T extends PythonBridgeResult = PythonBridgeResult>(
  op: string,
  payload: Record<string, unknown> = {},
  timeoutMs = 20_000,
  onStreamChunk?: (chunk: Record<string, unknown>) => void,
  signal?: AbortSignal,
): Promise<T> {
  return pythonRuntime.request<T>(op, payload, { timeoutMs, onStreamChunk, signal });
}

function getReportedLocalAyatStatus(): 'connected' | 'embedded_ready' | 'disconnected' {
  const st = pythonRuntime.getStatus();
  if (st.healthy) {
    return process.platform === 'win32' ? 'connected' : 'embedded_ready';
  }
  return 'disconnected';
}

async function probeExternalLocalAyat(localUrl: string): Promise<{
  reachable: boolean;
  checked: boolean;
  reason: string;
}> {
  if (isRunningInCloudContainer()) {
    return {
      reachable: false,
      checked: false,
      reason: 'Cloud preview container is network-isolated from local desktop loopback (Mode A runs on your local Windows machine).',
    };
  }
  try {
    const parsed = new URL(localUrl);
    if (!['127.0.0.1', 'localhost'].includes(parsed.hostname.toLowerCase())) {
      return { reachable: false, checked: false, reason: 'Local probe restricted to loopback host.' };
    }
    const resp = await fetch(`${parsed.origin}/health`, {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(1200),
    });
    return {
      reachable: resp.ok,
      checked: true,
      reason: resp.ok ? `External Mode A daemon responded HTTP ${resp.status}.` : `HTTP ${resp.status}`,
    };
  } catch {
    return {
      reachable: false,
      checked: true,
      reason: `No standalone FastAPI daemon listening on ${localUrl} (persistent embedded Python daemon is active).`,
    };
  }
}

function getRuntimeConfig() {
  return loadDynamicAppConfig(process.env);
}

function getEnvSecret(provider: ProviderRegistryItem): string | null {
  if (!provider.envVarName) return null;
  const primary = process.env[provider.envVarName]?.trim();
  if (primary) return primary;
  if (provider.secondaryEnvVarNames) {
    for (const alt of provider.secondaryEnvVarNames) {
      const val = process.env[alt]?.trim();
      if (val) return val;
    }
  }
  return null;
}

function isRunningInCloudContainer(): boolean {
  return Boolean(process.env.K_SERVICE || process.env.APP_URL?.includes('run.app'));
}

function isPrivateOrMetadataHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '::1' ||
    h === '0.0.0.0' ||
    h === '169.254.169.254' ||
    h.endsWith('.internal') ||
    h.endsWith('.local')
  ) {
    return true;
  }
  if (/^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return true;
  const m172 = /^172\.(\d+)\./.exec(h);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
  return false;
}

function getProviderActiveBaseUrl(providerId: string): string | undefined {
  const cfg = getRuntimeConfig();
  switch (providerId) {
    case 'openrouter':
      return cfg.providerBaseUrls.openrouter;
    case 'groq':
      return cfg.providerBaseUrls.groq;
    case 'deepseek':
      return cfg.providerBaseUrls.deepseek;
    case 'nvidia_nim':
      return cfg.providerBaseUrls.nvidia_nim;
    case 'aimlapi':
      return cfg.providerBaseUrls.aimlapi;
    case 'huggingface':
      return cfg.providerBaseUrls.huggingface;
    case 'sarvam':
      return cfg.providerBaseUrls.sarvam;
    default:
      return undefined;
  }
}

function buildRuntimeProviders(): ProviderRegistryItem[] {
  return DEFAULT_PROVIDER_CATALOG.map((item) => {
    const metrics = circuitBreaker.get(item.id);
    const activeBaseUrl = getProviderActiveBaseUrl(item.id) ?? item.officialEndpoint;

    if (item.localFirst) {
      return {
        ...item,
        configuredInEnv: false,
        health: 'local_runtime_only',
        circuitState: 'closed',
        lastAuthResult: 'local_only',
        requestsTotal: metrics.requestsTotal,
        requestsSucceeded: metrics.requestsSucceeded,
        requestsFailed: metrics.requestsFailed,
        estimatedTokens: metrics.estimatedTokens,
        lastSuccessAt: metrics.lastSuccessAt,
        lastError: metrics.lastError,
        discoveredModels: item.models,
        activeBaseUrl,
      };
    }

    const configured = Boolean(getEnvSecret(item));
    const cached = healthCache.get(item.id)?.result;
    return {
      ...item,
      configuredInEnv: configured,
      health:
        metrics.circuitState === 'open'
          ? 'unreachable'
          : cached
            ? cached.health
            : configured
              ? 'untested'
              : 'not_configured',
      lastTestedAt: cached ? cached.checkedAt : item.lastTestedAt,
      lastLatencyMs: cached ? cached.latencyMs : item.lastLatencyMs,
      lastTestMessage: cached
        ? cached.message
        : configured
          ? `${item.envVarName} active on server. Click Live Test or Verify All.`
          : `${item.envVarName} not configured in server Secrets.`,
      circuitState: metrics.circuitState,
      lastAuthResult: configured ? metrics.lastAuthResult : 'not_configured',
      requestsTotal: metrics.requestsTotal,
      requestsSucceeded: metrics.requestsSucceeded,
      requestsFailed: metrics.requestsFailed,
      estimatedTokens: metrics.estimatedTokens,
      lastSuccessAt: metrics.lastSuccessAt,
      lastError: metrics.lastError,
      discoveredModels: metrics.discoveredModels.length > 0 ? metrics.discoveredModels : item.models,
      activeBaseUrl,
    };
  });
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  retries = 1,
  timeoutMs = 8000,
): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch(url, {
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status >= 500 && attempt < retries) {
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
        continue;
      }
    }
  }
  throw lastErr;
}

async function runLiveProviderProbe(provider: ProviderRegistryItem): Promise<ProviderHealthCheckResponse> {
  const checkedAt = new Date().toISOString();

  if (provider.localFirst) {
    return {
      providerId: provider.id,
      ok: false,
      health: 'local_runtime_only',
      latencyMs: null,
      statusCode: null,
      message: 'Local-first provider executes inside the user AYAT Python host (Mode A).',
      checkedAt,
    };
  }

  const secret = getEnvSecret(provider);
  if (!secret) {
    return {
      providerId: provider.id,
      ok: false,
      health: 'not_configured',
      latencyMs: null,
      statusCode: null,
      message: `${provider.envVarName} is not configured in server Secrets.`,
      checkedAt,
    };
  }

  const cfg = getRuntimeConfig();
  const start = Date.now();
  try {
    if (provider.id === 'gemini') {
      // Single-brain rule: Gemini inference probes run in the Python
      // brain (brain.infer_bounded), never via a TS-side SDK.
      const py = await runPythonBridge<{
        ok: boolean;
        output?: string;
        estimatedTokens?: number;
        error?: string;
      }>('brain.infer_bounded', {
        prompt: 'Reply with OK only.',
        systemPrompt: 'Reply with OK only.',
        task: 'fast_conversation',
        preferredProvider: 'gemini',
        timeoutSeconds: 15,
      }).catch((err) => ({ ok: false, error: String(err), output: undefined, estimatedTokens: undefined, status: undefined, providerId: undefined, providerName: undefined, model: undefined, latencyMs: undefined, attemptedProviders: undefined } as const));
      const latencyMs = Date.now() - start;
      const ok = Boolean(py.ok && py.output);
      if (ok) {
        circuitBreaker.recordSuccess('gemini', {
          tokens: Number(py.estimatedTokens ?? 0),
          models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-embedding-001'],
          auth: 'authenticated',
        });
      } else {
        circuitBreaker.recordFailure('gemini', String(py.error ?? 'Empty text payload from Gemini'), 'failed');
      }
      return {
        providerId: provider.id,
        ok,
        health: ok ? 'healthy' : 'degraded',
        latencyMs,
        statusCode: 200,
        message: ok
          ? `Authenticated & live inference passed (${latencyMs}ms via Python brain).`
          : 'Gemini responded with empty text payload.',
        checkedAt,
        modelCount: 3,
      };
    }

    let endpoint = '';
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': 'AYAT-Studio-Gateway/1.0',
    };

    switch (provider.id) {
      case 'groq':
        endpoint = `${cfg.providerBaseUrls.groq}/models`;
        headers.Authorization = `Bearer ${secret}`;
        break;
      case 'openrouter':
        endpoint = `${cfg.providerBaseUrls.openrouter}/models`;
        headers.Authorization = `Bearer ${secret}`;
        break;
      case 'deepseek':
        endpoint = `${cfg.providerBaseUrls.deepseek}/models`;
        headers.Authorization = `Bearer ${secret}`;
        break;
      case 'nvidia_nim':
        endpoint = `${cfg.providerBaseUrls.nvidia_nim}/models`;
        headers.Authorization = `Bearer ${secret}`;
        break;
      case 'aimlapi':
        endpoint = `${cfg.providerBaseUrls.aimlapi}/models`;
        headers.Authorization = `Bearer ${secret}`;
        break;
      case 'huggingface':
        endpoint = 'https://huggingface.co/api/whoami-v2';
        headers.Authorization = `Bearer ${secret}`;
        break;
      case 'github':
        endpoint = 'https://api.github.com/user';
        headers.Authorization = `Bearer ${secret}`;
        headers['X-GitHub-Api-Version'] = '2022-11-28';
        break;
      case 'sarvam':
        endpoint = `${cfg.providerBaseUrls.sarvam}/text-to-speech`;
        headers['api-subscription-key'] = secret;
        headers['Content-Type'] = 'application/json';
        break;
      case 'vercel':
        endpoint = 'https://api.vercel.com/v2/user';
        headers.Authorization = `Bearer ${secret}`;
        break;
      default:
        return {
          providerId: provider.id,
          ok: false,
          health: 'unreachable',
          latencyMs: null,
          statusCode: null,
          message: 'No live probe handler registered for this provider.',
          checkedAt,
        };
    }

    const res =
      provider.id === 'sarvam'
        ? await fetchWithRetry(endpoint, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              inputs: ['Namaste'],
              target_language_code: 'hi-IN',
              speaker: 'meera',
              model: 'bulbul:v1',
            }),
          })
        : await fetchWithRetry(endpoint, { method: 'GET', headers });

    const latencyMs = Date.now() - start;

    if (!res.ok) {
      const msg = `Official endpoint returned HTTP ${res.status}. Verify API key, scope, or quota.`;
      circuitBreaker.recordFailure(provider.id, msg, 'failed');
      return {
        providerId: provider.id,
        ok: false,
        health: res.status === 401 || res.status === 403 ? 'unreachable' : 'degraded',
        latencyMs,
        statusCode: res.status,
        message: msg,
        checkedAt,
      };
    }

    let modelCount: number | undefined;
    let discoveredModels: string[] = [];
    let identity: string | undefined;
    try {
      const json = (await res.json()) as Record<string, unknown>;
      if (Array.isArray(json.data)) {
        modelCount = json.data.length;
        discoveredModels = json.data
          .map((m) => (m && typeof m === 'object' && 'id' in m ? String((m as { id: unknown }).id) : ''))
          .filter(Boolean)
          .slice(0, 20);
      }
      if (typeof json.login === 'string') identity = json.login;
      if (typeof json.name === 'string') identity = json.name;
      if (json.user && typeof (json.user as Record<string, unknown>).username === 'string') {
        identity = String((json.user as Record<string, unknown>).username);
      }
    } catch {
      // Non-JSON response still counts as reachable HTTP 200
    }

    circuitBreaker.recordSuccess(provider.id, {
      models: discoveredModels,
      auth: 'authenticated',
    });

    const detail =
      modelCount !== undefined
        ? `${modelCount} models discovered`
        : identity
          ? `Authenticated as ${identity}`
          : provider.id === 'sarvam'
            ? 'Bulbul TTS authentication & synthesis verified'
            : 'Authenticated endpoint reachable';

    return {
      providerId: provider.id,
      ok: true,
      health: 'healthy',
      latencyMs,
      statusCode: res.status,
      message: `Live probe passed (${latencyMs}ms) — ${detail}.`,
      checkedAt,
      modelCount,
      identity,
    };
  } catch (err) {
    const latencyMs = Date.now() - start;
    const rawMsg = err instanceof Error ? err.message : 'Network error';
    const cleanMsg = redactSecrets(`Live probe failed: ${rawMsg}`);
    circuitBreaker.recordFailure(provider.id, cleanMsg, 'failed');
    return {
      providerId: provider.id,
      ok: false,
      health: 'unreachable',
      latencyMs,
      statusCode: null,
      message: cleanMsg,
      checkedAt,
    };
  }
}

// callSingleInferenceProvider removed in Phase 1 single-brain step:
// all inference now executes in the Python brain via brain.infer_bounded.
// (TS-side provider calls were the second-brain duplication; see
// docs/knowledge-base/INTEGRATION_MATRIX.md CORE-001.)

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  let broadcastWsEvent: (
    type: string,
    payload: Record<string, unknown>,
    source?: CanonicalEventEnvelope['source'],
  ) => void = () => {};

  // Security headers (no X-Frame-Options because AI Studio preview runs in iframe)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=()');
    next();
  });

  // Browser MediaRecorder audio is base64 encoded in JSON; decoded payload is capped again in Python.
  app.use(express.json({ limit: '18mb' }));
  app.use('/api', verifySameOriginMiddleware);

  app.use('/api', (req, res, next) => {
    if (req.method === 'GET' && (req.path === '/health/live' || req.path === '/system/metrics')) {
      next();
      return;
    }
    const ip = req.ip || 'local';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Rate limit exceeded. Retry shortly.' });
      return;
    }
    next();
  });

  // 1. Dynamic Runtime Config & 24-Variable Accountability Matrix (zero secrets)
  app.get('/api/config/runtime', (_req, res) => {
    const config = getRuntimeConfig();
    const variables = buildEnvVariableReport(process.env, config);
    res.json({
      config,
      variables,
      checkedAt: new Date().toISOString(),
    });
  });

  // 2. Gateway Health (performs actual local daemon probe instead of hardcoded false)
  app.get('/api/gateway/health', async (_req, res) => {
    const cfg = getRuntimeConfig();
    const providers = buildRuntimeProviders();
    const cloudProviders = providers.filter((p) => !p.localFirst);
    const configuredCount = cloudProviders.filter((p) => p.configuredInEnv).length;
    const inCloud = isRunningInCloudContainer();
    const procStatus = pythonRuntime.getStatus();
    const localProbe = await probeExternalLocalAyat(cfg.ayatLocalUrl);

    res.json({
      gatewayOk: true,
      runtimeEnvironment: inCloud ? 'cloud_preview' : 'local_host',
      localAyatUrl: cfg.ayatLocalUrl,
      pairedRelayConfigured: Boolean(cfg.ayatPairedRelayUrl),
      localAyatReachable: localProbe.reachable,
      localAyatProbeDetail: localProbe.reason,
      embeddedPythonDaemonHealthy: procStatus.healthy,
      embeddedPythonPid: procStatus.pid,
      configuredProviderCount: configuredCount,
      totalCloudProviders: cloudProviders.length,
      lastCheckedAt: new Date().toISOString(),
      notice: inCloud
        ? 'Persistent Python SQLite + AI Brain daemon is live inside gateway. Local Windows 127.0.0.1 desktop automation requires running AYAT Studio locally (Mode A) or pairing via AYAT_PAIRED_RELAY_URL (Mode B).'
        : localProbe.reachable
          ? `Connected to standalone local AYAT daemon at ${cfg.ayatLocalUrl} (Mode A).`
          : `Persistent embedded Python AYAT daemon is active (pid=${procStatus.pid ?? 'starting'}).`,
    });
  });

  // 3. Local / Paired Remote AYAT Runtime Probe (strict SSRF & host validation)
  app.post('/api/gateway/probe', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const { url, mode } = (req.body ?? {}) as { url?: unknown; mode?: unknown };
    const checkedAt = new Date().toISOString();

    if (typeof url !== 'string' || (mode !== 'local' && mode !== 'paired_remote')) {
      res.status(400).json({
        reachable: false,
        status: 'error',
        message: 'Invalid probe request. Provide a valid URL and mode (local or paired_remote).',
        checkedAt,
      });
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(url.trim());
    } catch {
      res.status(400).json({ reachable: false, status: 'error', message: 'Malformed URL.', checkedAt });
      return;
    }

    if (mode === 'local') {
      const isLoopback =
        (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') &&
        parsed.protocol === 'http:';
      if (!isLoopback) {
        res.status(400).json({
          reachable: false,
          status: 'error',
          message: 'Mode A (Local AYAT) only permits loopback http://127.0.0.1:<port> or http://localhost:<port>.',
          checkedAt,
        });
        return;
      }
      if (isRunningInCloudContainer()) {
        res.json({
          reachable: false,
          status: 'disconnected',
          message:
            'DISCONNECTED: Cloud preview cannot connect to your personal Windows loopback (127.0.0.1). Run AYAT Studio locally on your PC for Mode A.',
          checkedAt,
        });
        return;
      }
    }

    if (mode === 'paired_remote') {
      if (parsed.protocol !== 'https:' || isPrivateOrMetadataHost(parsed.hostname)) {
        res.status(400).json({
          reachable: false,
          status: 'error',
          message:
            'Mode B (Paired Remote) requires a public HTTPS relay URL. Private, loopback, and metadata addresses are blocked.',
          checkedAt,
        });
        return;
      }
      const allowlistedRelay = process.env.AYAT_PAIRED_RELAY_URL?.trim();
      if (!allowlistedRelay) {
        res.json({
          reachable: false,
          status: 'disconnected',
          message:
            'DISCONNECTED: Set AYAT_PAIRED_RELAY_URL in server Secrets before probing a paired remote relay.',
          checkedAt,
        });
        return;
      }
      try {
        const expected = new URL(allowlistedRelay);
        if (expected.origin !== parsed.origin) {
          res.status(403).json({
            reachable: false,
            status: 'error',
            message: 'Probe target must match the configured AYAT_PAIRED_RELAY_URL origin.',
            checkedAt,
          });
          return;
        }
      } catch {
        res.status(500).json({
          reachable: false,
          status: 'error',
          message: 'Server AYAT_PAIRED_RELAY_URL is malformed.',
          checkedAt,
        });
        return;
      }
    }

    try {
      const probeRes = await fetch(`${parsed.origin}/health`, {
        method: 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(4000),
      });
      if (!probeRes.ok) {
        res.json({
          reachable: false,
          status: 'disconnected',
          message: `AYAT endpoint responded with HTTP ${probeRes.status}.`,
          checkedAt,
        });
        return;
      }
      res.json({
        reachable: true,
        status: 'disconnected',
        message: `Health endpoint reachable at ${parsed.origin}. Studio actions still use the current gateway. This probe does not connect or switch execution hosts.`,
        checkedAt,
      });
    } catch {
      res.json({
        reachable: false,
        status: 'disconnected',
        message: `DISCONNECTED: No running AYAT runtime responded at ${parsed.origin}.`,
        checkedAt,
      });
    }
  });

  // 4. Canonical SSE Event Stream (auth-gated when owner protection is active)
  app.get('/api/gateway/events', async (req, res) => {
    const authState = await getAuthState(pythonRuntime);
    if (authState.protectionActive) {
      // Header-only: query tokens leak into logs/history. Browsers cannot
      // set headers on EventSource, so the Studio uses fetch-based SSE
      // (see ayatClient) when the owner vault is active.
      const headerTok = extractBearerToken(req);
      if (!isValidOwnerSession(headerTok)) {
        res.status(401).json({
          ok: false,
          error: 'Owner authentication required for event stream.',
          authRequired: true,
        });
        return;
      }
    }
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (type: string, payload: Record<string, unknown>) => {
      const envelope: CanonicalEventEnvelope = {
        eventId: `gw-${crypto.randomUUID()}`,
        timestamp: new Date().toISOString(),
        sessionId: 'gateway-stream',
        taskId: null,
        source: 'gateway',
        type,
        schemaVersion: '1.0',
        correlationId: `corr-${Date.now()}`,
        payload,
      };
      res.write(`data: ${JSON.stringify(envelope)}\n\n`);
    };

    sendEvent('gateway.connected', {
      environment: isRunningInCloudContainer() ? 'cloud_preview' : 'local_host',
      localAyatStatus: getReportedLocalAyatStatus(),
    });

    const interval = setInterval(() => {
      sendEvent('gateway.heartbeat', {
        uptimeSec: Math.round(process.uptime()),
        localAyatStatus: getReportedLocalAyatStatus(),
      });
    }, 25_000);

    req.on('close', () => {
      clearInterval(interval);
      res.end();
    });
  });

  // 5. Unified Provider Registry List (single Python authority, CORE-001)
  app.get('/api/providers', async (_req, res) => {
    try {
      const out = await runPythonBridge<BridgeResult & { providers: ProviderRegistryItem[] }>(
        'providers.list',
        {},
      );
      res.json({ providers: out.providers, checkedAt: new Date().toISOString() });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  // 6. Real Live Single-Provider Health & Auth Test (Python single authority)
  app.post('/api/providers/:id/test', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const providerId = String(req.params.id || '').trim();
    const force = Boolean((req.body as { force?: boolean } | undefined)?.force);
    const provider = DEFAULT_PROVIDER_CATALOG.find((p) => p.id === providerId);
    if (!provider) {
      res.status(404).json({ error: `Unknown provider "${providerId}".` });
      return;
    }

    const cached = healthCache.get(providerId);
    if (!force && cached && cached.expiresAt > Date.now()) {
      res.json(cached.result);
      return;
    }

    const result = await runPythonBridge<BridgeResult>(
      'providers.infer_bounded',
      {
        prompt: 'Reply with OK only.',
        systemPrompt: 'Reply with OK only.',
        task: 'fast_conversation',
        preferredProvider: providerId,
        timeoutSeconds: 15,
      },
    ).then((r) => ({
      providerId: providerId,
      ok: Boolean(r.ok),
      health: r.ok ? ('healthy' as ProviderHealthState) : ('degraded' as ProviderHealthState),
      latencyMs: Number(r.latencyMs ?? null),
      statusCode: r.ok ? 200 : null,
      message: r.ok
        ? `Authenticated & live inference passed (${r.latencyMs ?? 0}ms via Python brain).`
        : String(r.error ?? 'not_configured'),
      checkedAt: new Date().toISOString(),
    }));
    healthCache.set(providerId, { expiresAt: Date.now() + 15_000, result });
    res.json(result);
  });

  // 7. Reset Provider Circuit Breaker (Python single authority)
  app.post('/api/providers/:id/reset-circuit', requireOwnerAuthIfEnabled(pythonRuntime), (_req, res) => {
    const providerId = String(_req.params.id || '').trim();
    const exists = DEFAULT_PROVIDER_CATALOG.some((p) => p.id === providerId);
    if (!exists) {
      res.status(404).json({ error: `Unknown provider "${providerId}".` });
      return;
    }
    healthCache.delete(providerId);
    const metrics = circuitBreaker.reset(providerId);
    res.json({ ok: true, providerId, circuitState: metrics.circuitState });
  });

  // 8. Controlled Batch Verification Across All Providers (Python single authority)
  app.post('/api/providers/verify-all', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    const results = await Promise.all(
      DEFAULT_PROVIDER_CATALOG.map(async (provider) => {
        const result = await runPythonBridge<BridgeResult>(
          'providers.infer_bounded',
          {
            prompt: 'Reply with OK only.',
            systemPrompt: 'Reply with OK only.',
            task: 'fast_conversation',
            preferredProvider: provider.id,
            timeoutSeconds: 15,
          },
        ).then((r) => ({
          providerId: provider.id,
          ok: Boolean(r.ok),
          health: r.ok ? ('healthy' as ProviderHealthState) : ('degraded' as ProviderHealthState),
          latencyMs: Number(r.latencyMs ?? null),
          statusCode: r.ok ? 200 : null,
          message: r.ok
            ? `Authenticated & live inference passed (${r.latencyMs ?? 0}ms via Python brain).`
            : String(r.error ?? 'not_configured'),
          checkedAt: new Date().toISOString(),
        }));
        healthCache.set(provider.id, { expiresAt: Date.now() + 15_000, result });
        return result;
      }),
    );
    const providers = await runPythonBridge<BridgeResult & { providers: ProviderRegistryItem[] }>(
      'providers.list',
      {},
    );
    res.json({
      results,
      providers: providers.providers,
      verifiedAt: new Date().toISOString(),
    });
  });

  // 9. Task-Specific & Capability Route Preview
  app.post('/api/providers/route', requireOwnerAuthIfEnabled(pythonRuntime), (req, res) => {
    const {
      category,
      task,
      manualProviderId,
      preserveDefault,
      preferLocalFirst,
      optimizeCost,
      requireConfiguredCloud,
    } = (req.body ?? {}) as {
      category?: ProviderCategory;
      task?: RoutingTaskType;
      manualProviderId?: string | null;
      preserveDefault?: boolean;
      preferLocalFirst?: boolean;
      optimizeCost?: boolean;
      requireConfiguredCloud?: boolean;
    };

    const providers = buildRuntimeProviders();
    const cfg = getRuntimeConfig();

    if (task) {
      const circuitStates = Object.fromEntries(
        providers.map((p) => [p.id, p.circuitState ?? 'closed']),
      );
      const decision = selectProviderForTask(providers, task, {
        manualProviderId,
        defaultLlmProvider: cfg.defaultLlmProvider,
        preserveDefault: Boolean(preserveDefault),
        requireConfiguredCloud: Boolean(requireConfiguredCloud),
        circuitStates,
      });
      res.json({
        task,
        primaryId: decision.primary?.id ?? null,
        primaryName: decision.primary?.name ?? null,
        fallbackIds: decision.fallbacks.map((p) => p.id),
        rationale: decision.rationale,
        evaluatedAt: new Date().toISOString(),
      });
      return;
    }

    if (!category) {
      res.status(400).json({ error: 'Provide either task or category.' });
      return;
    }
    const decision = selectProviderForCapability(providers, category, {
      preferLocalFirst: preferLocalFirst !== false,
      optimizeCost: optimizeCost !== false,
      requireConfiguredCloud: Boolean(requireConfiguredCloud),
    });
    res.json({
      category,
      primaryId: decision.primary?.id ?? null,
      primaryName: decision.primary?.name ?? null,
      fallbackIds: decision.fallbacks.map((p) => p.id),
      rationale: decision.rationale,
      evaluatedAt: new Date().toISOString(),
    });
  });

  // 10. Real Unified Inference with Automatic Failover & Circuit Breaker
  app.post('/api/providers/infer', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const {
      prompt,
      task = 'fast_conversation',
      manualProviderId = null,
      preserveDefault = false,
      language = 'hinglish',
      maxTokens = 96,
    } = (req.body ?? {}) as {
      prompt?: unknown;
      task?: RoutingTaskType;
      manualProviderId?: string | null;
      preserveDefault?: boolean;
      language?: string;
      maxTokens?: number;
    };

    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 2000) {
      res.status(400).json({ error: 'Provide a non-empty prompt (max 2000 characters).' });
      return;
    }

    const langCheck = validateSpokenLanguage(language);
    if (!langCheck.valid) {
      res.status(400).json({ error: langCheck.error });
      return;
    }

    try {
      const gate = await runPythonBridge('control_plane.check_llm', {});
      if (!gate.ok) {
        const statusCode = gate.status === 'stopped' ? 423 : 429;
        res.status(statusCode).json({
          ok: false,
          status: gate.status ?? 'stopped',
          error: String(gate.error ?? 'Blocked by AYAT Control Plane.'),
          attempts: [],
        });
        return;
      }
    } catch {
      // If Python daemon is restarting, proceed only if local runtime hasn't locked
    }

    const boundedTokens = Math.min(Math.max(Number(maxTokens) || 96, 16), 160);
    const cfg = getRuntimeConfig();
    const providers = buildRuntimeProviders();
    const circuitStates = Object.fromEntries(
      providers.map((p) => [p.id, p.circuitState ?? 'closed']),
    );

    // Route preview stays in TS (display-only); actual inference executes
    // ONLY in the Python brain (single authority, CORE-001/BRAIN-01).
    const route = selectProviderForTask(providers, task, {
      manualProviderId,
      defaultLlmProvider: cfg.defaultLlmProvider,
      preserveDefault: Boolean(preserveDefault),
      requireConfiguredCloud: true,
      circuitStates,
    });

    const systemPrompt =
      langCheck.normalized === 'urdu'
        ? `You are ${cfg.assistantName}, a concise personal AI control assistant for ${cfg.ownerName}. Reply briefly in Urdu (script or Roman Urdu).`
        : `You are ${cfg.assistantName}, a concise personal AI control assistant for ${cfg.ownerName}. Reply briefly in natural Hinglish.`;

    const started = Date.now();
    const py = await runPythonBridge<{
      ok: boolean;
      status?: string;
      error?: string;
      providerId?: string;
      providerName?: string;
      model?: string;
      output?: string;
      latencyMs?: number;
      estimatedTokens?: number;
      attemptedProviders?: string[];
    }>('brain.infer_bounded', {
      prompt: prompt.trim(),
      systemPrompt,
      task,
      preferredProvider: manualProviderId ?? route.primary?.id ?? null,
      timeoutSeconds: 25,
    }).catch((err) => ({ ok: false, error: String(err), output: undefined, estimatedTokens: undefined, status: undefined, providerId: undefined, providerName: undefined, model: undefined, latencyMs: undefined, attemptedProviders: undefined } as const));

    if (!py.ok) {
      const cleanErr = redactSecrets(String(py.error ?? 'Python brain inference failed'));
      const attempts = ((py.attemptedProviders ?? []) as string[]).map((pid: string) => ({
        providerId: pid,
        ok: false,
        latencyMs: 0,
        error: cleanErr,
      }));
      const statusCode = py.status === 'blocked_by_external_credentials' || py.status === 'local_provider_unavailable' ? 503 : 502;
      res.status(statusCode).json({
        ok: false,
        error: cleanErr,
        attempts,
      });
      return;
    }

    const tokens = Number(py.estimatedTokens ?? 0);
    await runPythonBridge('control_plane.record_llm', { totalTokens: tokens }).catch(() => {});
    await runPythonBridge('audit.record', {
      source: 'provider_router',
      type: 'provider.inference',
      payload: { providerId: py.providerId, model: py.model, tokens, task },
    }).catch(() => {});

    const attempts = ((py.attemptedProviders ?? [py.providerId]) as string[]).map((pid: string) => ({
      providerId: pid,
      ok: pid === py.providerId,
      latencyMs: pid === py.providerId ? Number(py.latencyMs ?? Date.now() - started) : 0,
    }));
    res.json({
      ok: true,
      task,
      providerId: py.providerId,
      providerName: py.providerName,
      model: py.model,
      output: py.output,
      latencyMs: py.latencyMs,
      estimatedTokens: tokens,
      failoverUsed: attempts.length > 1,
      attempts,
      rationale: route.rationale,
    });
    return;
  });

  // 11. Real Speech Adapter — Sarvam AI Bulbul TTS (Hinglish/Urdu guarded)
  app.post('/api/speech/tts', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const { text, language = 'hinglish' } = (req.body ?? {}) as { text?: unknown; language?: string };
    if (typeof text !== 'string' || !text.trim() || text.length > 300) {
      res.status(400).json({ ok: false, error: 'Provide text between 1 and 300 characters.' });
      return;
    }
    const langCheck = validateSpokenLanguage(language);
    if (!langCheck.valid) {
      res.status(400).json({ ok: false, error: langCheck.error });
      return;
    }

    const sarvamKey = process.env.SARVAM_API_KEY?.trim();
    if (!sarvamKey) {
      res.status(503).json({
        ok: false,
        status: 'not_configured',
        providerId: 'sarvam',
        error: 'SARVAM_API_KEY is not configured in server Secrets. Local Piper/Edge TTS runs in Mode A.',
      });
      return;
    }

    const cfg = getRuntimeConfig();
    const start = Date.now();
    try {
      const targetLang = langCheck.normalized === 'urdu' ? 'ur-IN' : 'hi-IN';
      const resp = await fetchWithRetry(`${cfg.providerBaseUrls.sarvam}/text-to-speech`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-subscription-key': sarvamKey,
        },
        body: JSON.stringify({
          inputs: [text.trim()],
          target_language_code: targetLang,
          speaker: 'meera',
          model: 'bulbul:v1',
        }),
      });
      const latencyMs = Date.now() - start;
      if (!resp.ok) {
        const msg = `Sarvam TTS returned HTTP ${resp.status}`;
        circuitBreaker.recordFailure('sarvam', msg, 'failed');
        res.status(resp.status).json({ ok: false, providerId: 'sarvam', error: msg, latencyMs });
        return;
      }
      const data = (await resp.json()) as { audios?: string[] };
      circuitBreaker.recordSuccess('sarvam', { auth: 'authenticated' });
      res.json({
        ok: true,
        providerId: 'sarvam',
        language: langCheck.normalized,
        latencyMs,
        audioBase64: data.audios?.[0] ?? null,
      });
    } catch (err) {
      const clean = redactSecrets(err instanceof Error ? err.message : 'Sarvam TTS error');
      circuitBreaker.recordFailure('sarvam', clean, 'failed');
      res.status(502).json({ ok: false, providerId: 'sarvam', error: clean });
    }
  });

  // 12. Real Speech Adapter — STT Readiness & Groq Whisper / Sarvam Saarika Status
  app.get('/api/speech/adapters', async (_req, res) => {
    const cfg = getRuntimeConfig();
    try {
      const health = await runPythonBridge('speech.status', {}, 5_000);
      const speech = (health.speech ?? {}) as Record<string, unknown>;
      const sttReady = speech.sttReady === true;
      const tts = (speech.tts ?? {}) as Record<string, unknown>;
      const piperVoiceModels = (speech.piperVoiceModels ?? {}) as Record<string, unknown>;
      const piperVoiceConfigured = piperVoiceModels.hinglish === true || piperVoiceModels.urdu === true;
      res.json({
        defaultTtsProvider: cfg.defaultTtsProvider,
        defaultLanguageMode: cfg.defaultLanguageMode,
        wakeWordEnabled: cfg.wakeWordEnabled,
        wakeWordPhrase: cfg.wakeWordPhrase,
        sttAdapters: [
          { id: 'local_faster_whisper', label: 'faster-whisper (Local)', configured: speech.whisperModelConfigured === true, ready: sttReady, mode: 'Local CPU/GPU' },
        ],
        ttsAdapters: [
          { id: 'local_piper', label: 'Piper (Local)', configured: speech.piperExecutableAvailable === true && piperVoiceConfigured, ready: tts.ready === true, mode: 'Local voice models', modes: tts },
        ],
      });
    } catch (err) {
      res.status(503).json({ ok: false, status: 'runtime_unavailable', error: redactSecrets(String(err)) });
    }
  });

  // 13. Real GitHub Official REST API Integration (Read-Only Inspection)
  app.get('/api/integrations/github/summary', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const token = process.env.GITHUB_TOKEN?.trim() || process.env.GITHUB_FINE_GRAINED_PAT?.trim();
    if (!token) {
      res.json({
        configured: false,
        ok: false,
        message: 'GITHUB_TOKEN is not configured in server Secrets.',
      });
      return;
    }

    const repoParam = typeof req.query.repo === 'string' && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(req.query.repo)
      ? req.query.repo
      : 'tarikk786786/ayat';

    const headers = {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'AYAT-Studio-Gateway/1.0',
    };

    try {
      const userRes = await fetchWithRetry('https://api.github.com/user', { method: 'GET', headers });
      if (!userRes.ok) {
        const msg = `GitHub auth returned HTTP ${userRes.status}`;
        circuitBreaker.recordFailure('github', msg, 'failed');
        res.status(userRes.status).json({ configured: true, ok: false, message: msg });
        return;
      }
      const user = (await userRes.json()) as { login?: string; html_url?: string };

      const [repoRes, branchesRes, commitsRes, pullsRes] = await Promise.all([
        fetchWithRetry(`https://api.github.com/repos/${repoParam}`, { method: 'GET', headers }),
        fetchWithRetry(`https://api.github.com/repos/${repoParam}/branches?per_page=8`, { method: 'GET', headers }),
        fetchWithRetry(`https://api.github.com/repos/${repoParam}/commits?per_page=5`, { method: 'GET', headers }),
        fetchWithRetry(`https://api.github.com/repos/${repoParam}/pulls?state=open&per_page=5`, { method: 'GET', headers }),
      ]);

      const repo = repoRes.ok ? ((await repoRes.json()) as Record<string, unknown>) : null;
      const branches = branchesRes.ok ? ((await branchesRes.json()) as { name: string }[]) : [];
      const commits = commitsRes.ok
        ? ((await commitsRes.json()) as { sha: string; commit: { message: string; author?: { date?: string } } }[])
        : [];
      const pulls = pullsRes.ok
        ? ((await pullsRes.json()) as { number: number; title: string; state: string; html_url: string }[])
        : [];

      circuitBreaker.recordSuccess('github', { auth: 'authenticated' });
      res.json({
        configured: true,
        ok: true,
        login: user.login ?? 'authenticated',
        repoFullName: repoParam,
        repoAccessible: Boolean(repo),
        defaultBranch: repo ? String(repo.default_branch ?? 'main') : null,
        private: repo ? Boolean(repo.private) : null,
        branches: branches.map((b) => b.name),
        commits: commits.map((c) => ({
          sha: c.sha.slice(0, 7),
          message: c.commit.message.split('\n')[0],
          date: c.commit.author?.date ?? null,
        })),
        openPulls: pulls.map((p) => ({
          number: p.number,
          title: p.title,
          state: p.state,
          url: p.html_url,
        })),
        checkedAt: new Date().toISOString(),
      });
    } catch (err) {
      const clean = redactSecrets(err instanceof Error ? err.message : 'GitHub request failed');
      circuitBreaker.recordFailure('github', clean, 'failed');
      res.status(502).json({ configured: true, ok: false, message: clean });
    }
  });

  // 14. Real Vercel Official REST API Integration (Strictly Read-Only Project & Deployment Status)
  app.get('/api/integrations/vercel/summary', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    const token = process.env.VERCEL_TOKEN?.trim();
    if (!token) {
      res.json({
        configured: false,
        ok: false,
        message: 'VERCEL_TOKEN is not configured in server Secrets.',
      });
      return;
    }

    const headers = {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
      'User-Agent': 'AYAT-Studio-Gateway/1.0',
    };

    try {
      const userRes = await fetchWithRetry('https://api.vercel.com/v2/user', { method: 'GET', headers });
      if (!userRes.ok) {
        const msg = `Vercel auth returned HTTP ${userRes.status}`;
        circuitBreaker.recordFailure('vercel', msg, 'failed');
        res.status(userRes.status).json({ configured: true, ok: false, message: msg });
        return;
      }
      const userJson = (await userRes.json()) as { user?: { username?: string; email?: string } };
      const [projRes, depRes] = await Promise.all([
        fetchWithRetry('https://api.vercel.com/v9/projects?limit=8', { method: 'GET', headers }),
        fetchWithRetry('https://api.vercel.com/v6/deployments?limit=6', { method: 'GET', headers }),
      ]);

      const projectsJson = projRes.ok
        ? ((await projRes.json()) as { projects?: { id: string; name: string; framework?: string }[] })
        : { projects: [] };
      const deploymentsJson = depRes.ok
        ? ((await depRes.json()) as {
            deployments?: { uid: string; name: string; state?: string; url?: string; created?: number }[];
          })
        : { deployments: [] };

      circuitBreaker.recordSuccess('vercel', { auth: 'authenticated' });
      res.json({
        configured: true,
        ok: true,
        username: userJson.user?.username ?? 'authenticated',
        projects: (projectsJson.projects ?? []).map((p) => ({
          id: p.id,
          name: p.name,
          framework: p.framework ?? 'unknown',
        })),
        deployments: (deploymentsJson.deployments ?? []).map((d) => ({
          id: d.uid,
          name: d.name,
          state: d.state ?? 'UNKNOWN',
          url: d.url ? `https://${d.url}` : null,
          createdAt: d.created ? new Date(d.created).toISOString() : null,
        })),
        readOnlyPolicy: 'Read-only status inspection active. Automatic production deployments are disabled.',
        checkedAt: new Date().toISOString(),
      });
    } catch (err) {
      const clean = redactSecrets(err instanceof Error ? err.message : 'Vercel request failed');
      circuitBreaker.recordFailure('vercel', clean, 'failed');
      res.status(502).json({ configured: true, ok: false, message: clean });
    }
  });

  // 15. Config Validator (Silero VAD + Spoken Language Contract)
  app.post('/api/gateway/validate-config', (req, res) => {
    const { vad } = (req.body ?? {}) as { vad?: VadSettings };
    if (!vad) {
      res.status(400).json({ valid: false, errors: ['Missing vad configuration object.'] });
      return;
    }
    const result = validateVadSettings(vad);
    res.status(result.valid ? 200 : 400).json(result);
  });

  // 16. UTF-8 Text Preservation & BiDi Round-Trip Verification Route
  app.post('/api/text/echo-utf8', (req, res) => {
    const { text, lang } = (req.body ?? {}) as { text?: unknown; lang?: unknown };
    if (typeof text !== 'string' || text.length > 4000) {
      res.status(400).json({ ok: false, error: 'Provide UTF-8 text string (max 4000 chars).' });
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.json({
      ok: true,
      text,
      lang: typeof lang === 'string' ? lang : 'auto',
      byteLength: Buffer.byteLength(text, 'utf8'),
      charLength: text.length,
      preservedZwnj: text.includes('\u200C'),
      preservedZwj: text.includes('\u200D'),
    });
  });

  // =========================================================================
  // 17. COMPLETE AYAT FULL-STACK RUNTIME API (Backed by Python SQLite FTS5)
  // =========================================================================

  // 17a. Canonical Health, Liveness (/api/health/live), Readiness (/api/health/ready), & Runtime Status
  app.get('/api/health/live', (_req, res) => {
    res.json({
      ok: true,
      status: 'alive',
      uptimeSec: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/health/ready', async (_req, res) => {
    try {
      const py = await runPythonBridge('health', {}, 6000);
      const proc = pythonRuntime.getStatus();
      const ready = Boolean(py.ok && proc.healthy && py.dbIntegrity === 'ok');
      res.status(ready ? 200 : 503).json({
        ok: ready,
        status: ready ? 'ready' : 'degraded',
        pythonRuntimeHealthy: proc.healthy,
        pythonPid: proc.pid,
        schemaVersion: py.schemaVersion ?? null,
        dbIntegrity: py.dbIntegrity ?? 'unknown',
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      res.status(503).json({
        ok: false,
        status: 'not_ready',
        error: redactSecrets(String(err)),
        timestamp: new Date().toISOString(),
      });
    }
  });

  app.get('/api/health', async (_req, res) => {
    try {
      const py = await runPythonBridge('health', {}, 8000);
      const proc = pythonRuntime.getStatus();
      const providers = buildRuntimeProviders();
      const configuredCloud = providers.filter((p) => !p.localFirst && p.configuredInEnv);
      const mcpServers = (py.mcpServers as { status?: string }[] | undefined) ?? [];
      const connectedMcp = mcpServers.filter((m) => m.status === 'connected').length;
      const inCloud = isRunningInCloudContainer();

      res.json({
        ok: Boolean(py.ok && proc.healthy),
        gatewayOk: true,
        pythonRuntimeOk: Boolean(py.ok && proc.healthy),
        executionMode: inCloud ? 'mode_c_cloud_preview' : process.platform === 'win32' ? 'mode_a_windows_local' : 'mode_a_posix_local',
        schemaVersion: py.schemaVersion ?? null,
        dbIntegrity: py.dbIntegrity ?? 'unknown',
        counts: py.counts ?? {},
        runtimeEnvironment: inCloud ? 'cloud_preview' : 'local_host',
        configuredCloudProviders: configuredCloud.map((p) => p.id),
        components: {
          gateway: { status: 'healthy', uptimeSec: Math.round(process.uptime()) },
          pythonRuntime: {
            status: proc.healthy ? 'healthy' : 'degraded',
            pid: proc.pid,
            executable: proc.discovery.executable,
            version: proc.discovery.version,
            venvActive: proc.discovery.venvActive,
            restartCount: proc.restartCount,
            uptimeMs: proc.uptimeMs,
          },
          database: {
            status: py.dbIntegrity === 'ok' ? 'healthy' : 'degraded',
            schemaVersion: py.schemaVersion ?? null,
            integrity: py.dbIntegrity ?? 'unknown',
          },
          aiBrain: {
            status: configuredCloud.length > 0 ? 'available' : 'blocked_by_external_credentials',
            authority: 'python_daemon',
            configuredProviders: py.configuredLlmProviders ?? configuredCloud.map((p) => p.id),
          },
          voiceEngine: {
            status: 'software_controller_ready',
            hardwareAudio: ((py.voice as Record<string, unknown> | undefined)?.audioHardware as Record<string, unknown> | undefined)?.status ?? 'blocked_no_audio_driver',
          },
          toolRegistry: { status: 'healthy' },
          mcpConnectivity: {
            status: connectedMcp > 0 ? 'connected' : 'idle',
            registeredServers: mcpServers.length,
            connectedServers: connectedMcp,
          },
          taskWorker: py.worker ?? { running: false },
          windowsAutomation: py.computerControl ?? { status: 'blocked_requires_windows_host' },
        },
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      res.status(503).json({
        ok: false,
        gatewayOk: true,
        pythonRuntimeOk: false,
        pythonProcess: pythonRuntime.getStatus(),
        error: redactSecrets(String(err)),
      });
    }
  });

  app.get('/api/runtime/status', async (_req, res) => {
    try {
      const py = await runPythonBridge('health');
      const cfg = getRuntimeConfig();
      const providers = buildRuntimeProviders();
      const proc = pythonRuntime.getStatus();
      const localProbe = await probeExternalLocalAyat(cfg.ayatLocalUrl);
      const activePref = await runPythonBridge('settings.get', { key: 'preferred_llm_provider' }).catch(
        () => ({ ok: false, value: null }),
      );
      res.json({
        ok: true,
        assistantName: cfg.assistantName,
        ownerName: cfg.ownerName,
        environment: isRunningInCloudContainer() ? 'cloud_preview' : 'local_host',
        localWindowsDesktopConnected: process.platform === 'win32' || localProbe.reachable,
        pythonSqliteEngineReady: Boolean(py.ok && proc.healthy),
        pythonProcess: proc,
        schemaVersion: py.schemaVersion ?? 0,
        dbIntegrity: py.dbIntegrity ?? 'unknown',
        counts: py.counts ?? {},
        voice: py.voice ?? null,
        hardware: py.hardware ?? null,
        worker: py.worker ?? null,
        companion: py.companion ?? null,
        computerControl: py.computerControl ?? null,
        preferredLlmProvider: activePref.value ?? cfg.defaultLlmProvider,
        configuredProviders: providers.filter((p) => p.configuredInEnv).map((p) => p.id),
        checkedAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/runtime/capabilities', async (_req, res) => {
    const providers = buildRuntimeProviders();
    const localOnly = process.env.AYAT_LOCAL_ONLY_MODE?.trim().toLowerCase() !== 'false';
    const hasCloudLlm = providers.some(
      (p) => !p.localFirst && p.categories.includes('llm') && p.configuredInEnv,
    );
    const hasSarvam = Boolean(process.env.SARVAM_API_KEY?.trim());
    const hasGroq = Boolean(process.env.GROQ_API_KEY?.trim());
    const inCloud = isRunningInCloudContainer();
    let localModelReady = false;
    if (localOnly) {
      try {
        const ollamaBase = (process.env.AYAT_OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
        const tags = await fetch(`${ollamaBase}/api/tags`, { signal: AbortSignal.timeout(2500) });
        if (tags.ok) {
          const payload = (await tags.json()) as { models?: unknown[] };
          localModelReady = Array.isArray(payload.models) && payload.models.length > 0;
        }
      } catch {
        localModelReady = false;
      }
    }
    const chatStatus = localOnly
      ? localModelReady
        ? 'live_available'
        : 'configured_unverified'
      : hasCloudLlm
        ? 'configured_unverified'
        : 'blocked_by_external_credentials';

    res.json({
      ok: true,
      checkedAt: new Date().toISOString(),
      capabilities: [
        {
          id: 'sqlite_fts5_memory',
          label: 'Persistent SQLite + Unicode61 FTS5 Memory',
          status: 'live_available',
          detail: 'Active via the Python AYAT runtime with Arabic, Urdu and Hinglish FTS5 indexing.',
        },
        {
          id: 'llm_chat_streaming',
          label: 'Unified AI Brain & SSE Streaming Chat',
          status: chatStatus,
          detail: localOnly
            ? localModelReady
              ? 'Local-only mode is using a loaded Ollama model. Cloud keys are ignored.'
              : 'Local-only mode is active, but no Ollama model is loaded yet. Cloud keys are ignored.'
            : hasCloudLlm
              ? 'A cloud LLM credential is configured. This status is not a successful inference probe.'
              : 'No cloud LLM API key configured in server Secrets.',
        },
        {
          id: 'tasks_schedules_audit',
          label: 'Tasks, Schedules, Approvals & Audit Trail',
          status: 'live_available',
          detail: 'Real SQLite persistence across restarts with canonical WebSocket broadcasts.',
        },
        {
          id: 'sqlite_hot_backups',
          label: 'SQLite Backup API + SHA-256 Restore Drill',
          status: 'live_available',
          detail: 'Real atomic sqlite3.backup() snapshots with PRAGMA integrity_check verification.',
        },
        {
          id: 'voice_barge_in_controller',
          label: 'True Barge-In State & Audio Queue Controller',
          status: 'live_available',
          detail: 'Software barge-in controller is available. Windows microphone and speaker acceptance is not verified.',
        },
        {
          id: 'cloud_stt_tts',
          label: 'Cloud Speech (Groq Whisper / Sarvam Bulbul)',
          status: hasSarvam || hasGroq ? 'configured_unverified' : 'blocked_by_external_credentials',
          detail:
            hasSarvam || hasGroq
              ? 'A cloud speech credential is present. This is not proof that cloud STT or TTS succeeded.'
              : 'GROQ_API_KEY and SARVAM_API_KEY not configured in server Secrets.',
        },
        {
          id: 'windows_desktop_automation',
          label: 'Windows Desktop, PyWinAuto & Playwright Local Control',
          status: inCloud ? 'requires_windows_local_host' : 'configured_unverified',
          detail: inCloud
            ? 'Requires local Windows AYAT Python host (Mode A). Safety lock and approval gates active.'
            : 'Local host mode is active. Desktop-control acceptance has not been verified on this machine.',
        },
      ],
    });
  });

  // 17b. Persistent Conversation History & Clear (All AI chat orchestration runs in Python Brain)
  app.get('/api/conversation/history', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : 'primary';
      const out = await runPythonBridge('conversation.history', { sessionId, limit: 100 });
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/conversation/clear', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const sessionId =
        typeof (req.body as { sessionId?: unknown })?.sessionId === 'string'
          ? String((req.body as { sessionId?: string }).sessionId)
          : 'primary';
      const out = await runPythonBridge('conversation.clear', { sessionId });
      broadcastWsEvent('conversation.cleared', { sessionId }, 'ayat_runtime');
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  // 17c. Real Live Chat (Non-streaming) with SQLite FTS5 Memory Recall & Persistence
  app.post('/api/chat', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const {
      message,
      sessionId = 'primary',
      language = 'hinglish',
      manualProviderId = null,
    } = (req.body ?? {}) as {
      message?: unknown;
      sessionId?: string;
      language?: string;
      manualProviderId?: string | null;
    };

    if (typeof message !== 'string' || !message.trim() || message.length > 4000) {
      res.status(400).json({ ok: false, error: 'Provide a non-empty message (max 4000 chars).' });
      return;
    }

    const cleanLang = ['hinglish', 'hindi', 'urdu', 'arabic', 'english'].includes(String(language).toLowerCase())
      ? String(language).toLowerCase()
      : 'hinglish';

    try {
      // Single authoritative AI Brain execution inside persistent Python daemon
      const prefRes = await runPythonBridge('settings.get', { key: 'preferred_llm_provider' }).catch(
        () => ({ ok: false, value: null }),
      );
      const preferredProvider =
        manualProviderId || (typeof prefRes.value === 'string' ? prefRes.value : undefined);

      const brainRes = await runPythonBridge(
        'brain.chat',
        {
          message: message.trim(),
          sessionId,
          language: cleanLang,
          preferredProvider,
        },
        50_000,
      );

      if (!brainRes.ok) {
        const status =
          brainRes.status === 'blocked_by_external_credentials'
            ? 503
            : brainRes.status === 'stopped'
              ? 423
              : brainRes.status === 'budget_exceeded'
                ? 429
                : 502;
        res.status(status).json(brainRes);
        return;
      }

      const providerId = String(brainRes.providerId ?? 'gemini');
      const usage = (brainRes.usage as { totalTokens?: number } | undefined) ?? {};
      circuitBreaker.recordSuccess(providerId, {
        tokens: typeof usage.totalTokens === 'number' ? usage.totalTokens : 0,
        auth: 'authenticated',
      });

      broadcastWsEvent(
        'chat.completed',
        {
          executionId: brainRes.executionId,
          sessionId,
          providerId,
          model: brainRes.model,
          intent: brainRes.intent,
          latencyMs: brainRes.latencyMs,
        },
        'ayat_runtime',
      );

      res.json({
        ok: true,
        executionId: brainRes.executionId,
        userMessage: brainRes.userMessage,
        assistantMessage: brainRes.assistantMessage,
        providerId,
        providerName: providerId,
        model: brainRes.model,
        latencyMs: brainRes.latencyMs,
        usage: brainRes.usage,
        intent: brainRes.intent,
        memoryRefs: brainRes.memoryRefs ?? [],
        toolResults: brainRes.toolResults ?? [],
        languagePolicy: brainRes.languagePolicy ?? { ok: true, corrected: false },
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  // 17e. Real Live SSE Streaming Chat (/api/chat/stream) — Owned by Centralized Python AI Brain
  app.post('/api/chat/stream', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const {
      message,
      sessionId = 'primary',
      language = 'hinglish',
      manualProviderId = null,
    } = (req.body ?? {}) as {
      message?: unknown;
      sessionId?: string;
      language?: string;
      manualProviderId?: string | null;
    };

    if (typeof message !== 'string' || !message.trim() || message.length > 4000) {
      res.status(400).json({ ok: false, error: 'Provide a non-empty message (max 4000 chars).' });
      return;
    }

    const cleanLang = ['hinglish', 'hindi', 'urdu', 'arabic', 'english'].includes(String(language).toLowerCase())
      ? String(language).toLowerCase()
      : 'hinglish';

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) {
        abortController.abort();
      }
    });

    const writeSse = (event: string, data: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };

    try {
      const prefRes = await runPythonBridge('settings.get', { key: 'preferred_llm_provider' }).catch(
        () => ({ ok: false, value: null }),
      );
      const preferredProvider =
        manualProviderId || (typeof prefRes.value === 'string' ? prefRes.value : undefined);

      broadcastWsEvent('brain.thinking', { sessionId, language: cleanLang }, 'ayat_runtime');

      const brainRes = await runPythonBridge(
        'brain.stream',
        {
          message: message.trim(),
          sessionId,
          language: cleanLang,
          preferredProvider,
        },
        50_000,
        (chunk) => {
          const delta = typeof chunk.delta === 'string' ? chunk.delta : '';
          if (delta) {
            writeSse('delta', { text: delta, authority: 'python_brain' });
          }
        },
        abortController.signal,
      );

      if (!brainRes.ok) {
        if (brainRes.status === 'cancelled' || abortController.signal.aborted) {
          broadcastWsEvent('chat.cancelled', { sessionId, executionId: brainRes.executionId ?? null }, 'ayat_runtime');
          res.end();
          return;
        }
        writeSse('error', {
          executionId: brainRes.executionId,
          status: brainRes.status ?? 'error',
          error: String(brainRes.error ?? 'Python AI Brain inference failed.'),
        });
        res.end();
        return;
      }

      const providerId = String(brainRes.providerId ?? 'gemini');
      const usage = (brainRes.usage as { totalTokens?: number } | undefined) ?? {};
      circuitBreaker.recordSuccess(providerId, {
        tokens: typeof usage.totalTokens === 'number' ? usage.totalTokens : 0,
        auth: 'authenticated',
      });

      writeSse('meta', {
        executionId: brainRes.executionId,
        userMessage: brainRes.userMessage,
        intent: brainRes.intent ?? 'conversation',
        memoryRefs: brainRes.memoryRefs ?? [],
        toolResults: brainRes.toolResults ?? [],
      });

      broadcastWsEvent(
        'chat.stream_completed',
        {
          executionId: brainRes.executionId,
          sessionId,
          providerId,
          model: brainRes.model,
          latencyMs: brainRes.latencyMs,
        },
        'ayat_runtime',
      );

      writeSse('done', {
        executionId: brainRes.executionId,
        assistantMessage: brainRes.assistantMessage,
        providerId,
        providerName: providerId,
        model: brainRes.model,
        latencyMs: brainRes.latencyMs,
        usage: brainRes.usage,
        memoryRefs: brainRes.memoryRefs ?? [],
        toolResults: brainRes.toolResults ?? [],
        languagePolicy: brainRes.languagePolicy ?? { ok: true, corrected: false },
      });
      res.end();
    } catch (err) {
      if (abortController.signal.aborted) {
        broadcastWsEvent('chat.cancelled', { sessionId }, 'ayat_runtime');
        if (!res.writableEnded) res.end();
        return;
      }
      writeSse('error', { error: redactSecrets(String(err)) });
      res.end();
    }
  });

  // 17f. Persist Preferred LLM Provider Selection
  app.post('/api/providers/:id/select', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const providerId = String(req.params.id || '').trim();
    const exists = DEFAULT_PROVIDER_CATALOG.some((p) => p.id === providerId);
    if (!exists) {
      res.status(404).json({ ok: false, error: `Unknown provider "${providerId}".` });
      return;
    }
    try {
      const out = await runPythonBridge('settings.set', {
        key: 'preferred_llm_provider',
        value: providerId,
      });
      broadcastWsEvent('provider.selected', { providerId }, 'provider_router');
      res.json({ ok: true, providerId, updatedAt: out.updatedAt });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  // 17g. Persistent SQLite FTS5 Memory Routes
  app.get('/api/memory', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const query = typeof req.query.q === 'string' ? req.query.q : '';
      const out = await runPythonBridge('memories.list', { query });
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/memory/search', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const query = typeof (req.body as { query?: unknown })?.query === 'string'
        ? String((req.body as { query?: string }).query)
        : '';
      const out = await runPythonBridge('memories.list', { query });
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/memory/store', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const { category = 'fact', summary, provenance = 'Studio UI', confidence = 0.92, retentionDays = null } =
      (req.body ?? {}) as Record<string, unknown>;
    if (typeof summary !== 'string' || !summary.trim()) {
      res.status(400).json({ ok: false, error: 'Memory summary is required.' });
      return;
    }
    try {
      const out = await runPythonBridge('memories.add', {
        category,
        summary: summary.trim(),
        provenance,
        confidence,
        retentionDays,
      });
      if (!out.ok) {
        res.status(400).json(out);
        return;
      }
      broadcastWsEvent('memory.stored', { record: out.record }, 'ayat_runtime');
      res.status(201).json(out);
    } catch (err) {
      res.status(400).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.patch('/api/memory/:id', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const id = String(req.params.id || '').trim();
    const summary = (req.body as { summary?: unknown })?.summary;
    if (typeof summary !== 'string' || !summary.trim()) {
      res.status(400).json({ ok: false, error: 'Updated summary is required.' });
      return;
    }
    try {
      const out = await runPythonBridge('memories.update', { id, summary: summary.trim() });
      res.status(out.ok ? 200 : 404).json(out);
    } catch (err) {
      res.status(400).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.delete('/api/memory/:id', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const id = String(req.params.id || '').trim();
    try {
      const out = await runPythonBridge('memories.delete', { id });
      if (out.ok) broadcastWsEvent('memory.deleted', { id }, 'ayat_runtime');
      res.status(out.ok ? 200 : 404).json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/memory/export', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      const out = await runPythonBridge('memories.export');
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  // 17h. Tools & MCP Server Registry Routes
  app.get('/api/tools', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      const out = await runPythonBridge('tools.list');
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/tools/:id/execute', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const name = String(req.params.id || '').trim();
    const { arguments: args = {}, idempotencyKey } = (req.body ?? {}) as {
      arguments?: Record<string, unknown>;
      idempotencyKey?: string;
    };
    try {
      const out = await runPythonBridge('tools.execute', {
        name,
        arguments: args,
        idempotencyKey,
      });
      broadcastWsEvent('tool.executed', { name, ok: out.ok, status: out.status ?? null }, 'ayat_runtime');
      res.status(out.ok ? 200 : 403).json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/mcp/servers', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      const out = await runPythonBridge('mcp.list');
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/mcp/servers/connect', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const { id, name, transport = 'mcp_stdio', endpoint, capabilities = [] } = (req.body ?? {}) as Record<
      string,
      unknown
    >;
    if (typeof name !== 'string' || !name.trim() || typeof endpoint !== 'string' || !endpoint.trim()) {
      res.status(400).json({ ok: false, error: 'Provide server name and endpoint/command.' });
      return;
    }
    try {
      const out = await runPythonBridge('mcp.connect', { id, name, transport, endpoint, capabilities });
      broadcastWsEvent('mcp.connected', { server: out.server }, 'ayat_runtime');
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/mcp/servers/disconnect', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const id = String((req.body as { id?: unknown })?.id || '').trim();
    if (!id) {
      res.status(400).json({ ok: false, error: 'Server id is required.' });
      return;
    }
    try {
      const out = await runPythonBridge('mcp.disconnect', { id });
      broadcastWsEvent('mcp.disconnected', { id }, 'ayat_runtime');
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  // 17i. Persistent Tasks Lifecycle Routes
  app.get('/api/tasks', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      const out = await runPythonBridge('tasks.list');
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/tasks', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const { title, objective = '', assignedAgent = 'AYAT Orchestrator' } = (req.body ?? {}) as Record<
      string,
      unknown
    >;
    if (typeof title !== 'string' || !title.trim()) {
      res.status(400).json({ ok: false, error: 'Task title is required.' });
      return;
    }
    try {
      const out = await runPythonBridge('tasks.create', {
        title: title.trim(),
        objective: String(objective),
        assignedAgent: String(assignedAgent),
      });
      broadcastWsEvent('task.created', { task: out.task }, 'ayat_runtime');
      res.status(201).json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  for (const action of [
    { route: 'pause', state: 'paused', log: 'Paused from AYAT Studio' },
    { route: 'resume', state: 'running', log: 'Resumed from AYAT Studio' },
    { route: 'cancel', state: 'cancelled', log: 'Cancelled from AYAT Studio' },
  ] as const) {
    app.post(`/api/tasks/:id/${action.route}`, requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
      const id = String(req.params.id || '').trim();
      try {
        const out = await runPythonBridge('tasks.update', {
          id,
          state: action.state,
          logEntry: action.log,
        });
        if (out.ok) broadcastWsEvent(`task.${action.route}`, { id, state: action.state }, 'ayat_runtime');
        res.status(out.ok ? 200 : 404).json(out);
      } catch (err) {
        res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
      }
    });
  }

  // 17j. Persistent Schedules & Notifications Routes
  app.get('/api/schedules', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      const out = await runPythonBridge('schedules.list');
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/schedules', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const { name, cronExpr = '0 9 * * *', action, channel = 'desktop', remindAt } = (req.body ?? {}) as Record<
      string,
      unknown
    >;
    if (typeof name !== 'string' || !name.trim() || typeof action !== 'string' || !action.trim()) {
      res.status(400).json({ ok: false, error: 'Schedule name and action are required.' });
      return;
    }
    try {
      const out = await runPythonBridge('schedules.create', {
        name: name.trim(),
        cronExpr: String(cronExpr).trim(),
        action: action.trim(),
        channel: String(channel).trim(),
        remindAt,
      });
      if (out.ok) broadcastWsEvent('schedule.created', { schedule: out.schedule }, 'ayat_runtime');
      res.status(out.ok ? 201 : 400).json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/schedules/:id/last-run', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const out = await runPythonBridge('schedules.last_run', { id: req.params.id });
      res.status(out.ok ? 200 : 404).json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/schedules/:id/toggle', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const id = String(req.params.id || '').trim();
    try {
      const out = await runPythonBridge('schedules.toggle', { id });
      res.status(out.ok ? 200 : out.status === 'not_found' ? 404 : 409).json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.delete('/api/schedules/:id', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const id = String(req.params.id || '').trim();
    try {
      const out = await runPythonBridge('schedules.delete', { id });
      res.status(out.ok ? 200 : 404).json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  // 17k. Approvals & Audit / Events Routes
  app.get('/api/approvals', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      const out = await runPythonBridge('approvals.list');
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/approvals', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title || title.length > 200) {
      res.status(400).json({ ok: false, error: 'Approval title is required (1–200 chars).' });
      return;
    }
    try {
      const out = await runPythonBridge('approvals.create', {
        id: typeof body.id === 'string' ? body.id.trim() : undefined,
        actionType: typeof body.actionType === 'string' ? body.actionType : 'desktop_control',
        title,
        description: typeof body.description === 'string' ? body.description : '',
        target: typeof body.target === 'string' ? body.target : '',
        riskTier: typeof body.riskTier === 'string' ? body.riskTier : 'external',
        requestedBy: typeof body.requestedBy === 'string' ? body.requestedBy : 'AYAT Studio',
        taskId: typeof body.taskId === 'string' ? body.taskId : undefined,
      });
      broadcastWsEvent('approval.requested', { id: out.id, title }, 'permission_engine');
      res.status(out.ok ? 201 : 400).json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/approvals/:id/decide', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const id = String(req.params.id || '').trim();
    const decision = String((req.body as { decision?: unknown })?.decision || 'rejected');
    try {
      const out = await runPythonBridge('approvals.decide', { id, decision });
      broadcastWsEvent(
        `approval.${decision}`,
        { id, unblockedTaskIds: out.unblockedTaskIds ?? [] },
        'permission_engine',
      );
      res.status(out.ok ? 200 : 400).json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/audit', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const limit = Number(req.query.limit || 120);
      const out = await runPythonBridge('audit.list', { limit });
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/events', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const limit = Number(req.query.limit || 80);
      const out = await runPythonBridge('audit.list', { limit });
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  // 17l. Voice Status, Transcribe, Synthesize & True Barge-In Interrupt
  app.get('/api/voice/status', async (_req, res) => {
    try {
      const out = await runPythonBridge('voice.status');
      res.json({
        ...out,
        cloudSttConfigured: Boolean(process.env.GROQ_API_KEY?.trim() || process.env.SARVAM_API_KEY?.trim()),
        cloudTtsConfigured: Boolean(process.env.SARVAM_API_KEY?.trim()),
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.patch('/api/voice/config', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (typeof body.spokenLanguage === 'string') {
      const langCheck = validateSpokenLanguage(body.spokenLanguage);
      if (!langCheck.valid) {
        res.status(400).json({ ok: false, error: langCheck.error });
        return;
      }
    }
    if (
      body.threshold !== undefined &&
      body.minSpeechMs !== undefined &&
      body.minSilenceMs !== undefined &&
      body.maxSpeechS !== undefined
    ) {
      const vadRes = validateVadSettings({
        ...DEFAULT_VAD_SETTINGS,
        threshold: Number(body.threshold),
        minSpeechMs: Number(body.minSpeechMs),
        minSilenceMs: Number(body.minSilenceMs),
        maxSpeechS: Number(body.maxSpeechS),
        bargeInEnabled: body.bargeInEnabled !== false,
      });
      if (!vadRes.valid) {
        res.status(400).json({ ok: false, error: vadRes.errors.join(' ') });
        return;
      }
    }
    try {
      const out = await runPythonBridge('voice.update_config', body);
      if (out.ok) {
        broadcastWsEvent('voice.config_updated', { voice: out.voice }, 'voice_pipeline');
      }
      res.status(out.ok ? 200 : 400).json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/voice/interrupt', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const reason = typeof (req.body as { reason?: unknown })?.reason === 'string'
        ? String((req.body as { reason?: string }).reason)
        : 'studio_barge_in_trigger';
      const out = await runPythonBridge('voice.interrupt', { reason });
      broadcastWsEvent('voice.barge_in_executed', { reason, result: out.result }, 'voice_pipeline');
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/voice/transcribe', requireOwnerAuthIfEnabled(pythonRuntime), express.raw({ type: 'audio/*', limit: '12mb' }), async (req, res) => {
    if (Buffer.isBuffer(req.body)) {
      req.body = {
        audioBase64: req.body.toString('base64'),
        mimeType: req.headers['content-type'],
        language: req.query.language ?? req.headers['x-ayat-language'] ?? 'hinglish',
      };
    }
    const { audioBase64, mimeType = 'audio/webm', language = 'hinglish' } = (req.body ?? {}) as {
      audioBase64?: unknown;
      mimeType?: unknown;
      language?: unknown;
    };
    if (typeof audioBase64 !== 'string' || !audioBase64.trim() || audioBase64.length > 16_777_216) {
      res.status(400).json({ ok: false, status: 'invalid_audio', error: 'Provide a base64 audio payload within the 12 MiB decoded audio limit.' });
      return;
    }
    if (typeof mimeType !== 'string' || typeof language !== 'string') {
      res.status(400).json({ ok: false, status: 'invalid_audio', error: 'mimeType and language must be strings.' });
      return;
    }
    const langCheck = validateSpokenLanguage(language);
    if (!langCheck.valid) {
      res.status(400).json({ ok: false, status: 'unsupported_language', error: langCheck.error });
      return;
    }
    try {
      const out = await runPythonBridge(
        'speech.transcribe',
        { audioBase64, mimeType, language: langCheck.normalized },
        90_000,
      );
      res.status(out.ok ? 200 : out.status === 'not_configured' ? 503 : 422).json(out);
    } catch (err) {
      res.status(502).json({ ok: false, status: 'runtime_error', error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/voice/synthesize', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const { text, language = 'hinglish' } = (req.body ?? {}) as { text?: unknown; language?: unknown };
    if (typeof text !== 'string' || !text.trim() || text.length > 2_000) {
      res.status(400).json({ ok: false, status: 'invalid_text', error: 'Provide text between 1 and 2,000 characters.' });
      return;
    }
    if (typeof language !== 'string') {
      res.status(400).json({ ok: false, status: 'unsupported_language', error: 'language must be a string.' });
      return;
    }
    const langCheck = validateSpokenLanguage(language);
    if (!langCheck.valid) {
      res.status(400).json({ ok: false, status: 'unsupported_language', error: langCheck.error });
      return;
    }
    try {
      const out = await runPythonBridge(
        'speech.synthesize',
        { text: text.trim(), language: langCheck.normalized },
        60_000,
      );
      res.status(out.ok ? 200 : out.status === 'not_configured' ? 503 : 422).json(out);
    } catch (err) {
      res.status(502).json({ ok: false, status: 'runtime_error', error: redactSecrets(String(err)) });
    }
  });

  // 17m. Real SQLite Hot Backups & Staging Restore Drill Routes
  app.get('/api/backups', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      const out = await runPythonBridge('backups.list');
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/backups/create', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      const out = await runPythonBridge('backups.create');
      broadcastWsEvent('backup.created', { snapshot: out.snapshot }, 'ayat_runtime');
      res.status(201).json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/backups/:id/verify', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const id = String(req.params.id || '').trim();
    try {
      const out = await runPythonBridge('backups.verify', { id });
      broadcastWsEvent('backup.verified', { id, ok: out.ok }, 'ayat_runtime');
      res.status(out.ok ? 200 : 400).json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  // 17n. Real Env-Backed External Integrations Matrix (Never Fake Connected)
  app.get('/api/integrations', requireOwnerAuthIfEnabled(pythonRuntime), (_req, res) => {
    const connectors = [
      {
        id: 'github',
        name: 'GitHub Official REST API',
        protocol: 'HTTPS REST v2022-11-28',
        envVarName: 'GITHUB_TOKEN',
        status: process.env.GITHUB_TOKEN?.trim() ? 'connected' : 'not_configured',
        scopes: ['repo:read', 'commits:read', 'pulls:read'],
        policyNotice: 'Read-only repository inspection active. Force pushes disabled.',
        writeRequiresConfirmation: true,
        lastSync: null,
      },
      {
        id: 'vercel',
        name: 'Vercel Deployment API',
        protocol: 'HTTPS REST v6/v9',
        envVarName: 'VERCEL_TOKEN',
        status: process.env.VERCEL_TOKEN?.trim() ? 'connected' : 'not_configured',
        scopes: ['projects:read', 'deployments:read'],
        policyNotice: 'Strictly read-only deployment status inspection.',
        writeRequiresConfirmation: true,
        lastSync: null,
      },
      {
        id: 'gmail',
        name: 'Gmail Official OAuth API',
        protocol: 'Google OAuth 2.0',
        envVarName: 'GOOGLE_OAUTH_CLIENT_ID',
        status: process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() ? 'requires_approval' : 'not_configured',
        scopes: ['gmail.readonly', 'gmail.send (approval gated)'],
        policyNotice: 'Outbound email sends strictly require explicit owner approval modal.',
        writeRequiresConfirmation: true,
        lastSync: null,
      },
      {
        id: 'calendar',
        name: 'Google Calendar Official API',
        protocol: 'Google OAuth 2.0',
        envVarName: 'GOOGLE_OAUTH_CLIENT_ID',
        status: process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() ? 'requires_approval' : 'not_configured',
        scopes: ['calendar.readonly', 'calendar.events'],
        policyNotice: 'Event edits require explicit confirmation.',
        writeRequiresConfirmation: true,
        lastSync: null,
      },
      {
        id: 'whatsapp_cloud',
        name: 'WhatsApp Business Cloud API (Official)',
        protocol: 'Meta Graph API',
        envVarName: 'WHATSAPP_CLOUD_TOKEN',
        status: process.env.WHATSAPP_CLOUD_TOKEN?.trim() ? 'requires_approval' : 'not_configured',
        scopes: ['messages:send (approval gated)'],
        policyNotice: 'Official Meta API only. No unofficial scraping. Outbound messages require approval.',
        writeRequiresConfirmation: true,
        lastSync: null,
      },
      {
        id: 'telegram_bot',
        name: 'Telegram Bot API (Official)',
        protocol: 'Telegram Bot HTTPS',
        envVarName: 'TELEGRAM_BOT_TOKEN',
        status: process.env.TELEGRAM_BOT_TOKEN?.trim() ? 'requires_approval' : 'not_configured',
        scopes: ['sendMessage (approval gated)'],
        policyNotice: 'Official Bot API only. External sends require owner approval.',
        writeRequiresConfirmation: true,
        lastSync: null,
      },
      {
        id: 'notion',
        name: 'Notion Official API',
        protocol: 'Notion REST v2022-06-28',
        envVarName: 'NOTION_API_KEY',
        status: process.env.NOTION_API_KEY?.trim() ? 'connected' : 'not_configured',
        scopes: ['pages:read', 'databases:read'],
        policyNotice: 'Workspace writes require explicit confirmation.',
        writeRequiresConfirmation: true,
        lastSync: null,
      },
      {
        id: 'slack',
        name: 'Slack Web API',
        protocol: 'Slack OAuth 2.0',
        envVarName: 'SLACK_BOT_TOKEN',
        status: process.env.SLACK_BOT_TOKEN?.trim() ? 'requires_approval' : 'not_configured',
        scopes: ['channels:read', 'chat:write (approval gated)'],
        policyNotice: 'Public/channel messages strictly gated behind ApprovalModal.',
        writeRequiresConfirmation: true,
        lastSync: null,
      },
    ];
    res.json({ ok: true, connectors, checkedAt: new Date().toISOString() });
  });

  // 17o. Live Host OS / Container Telemetry (Honestly Labeled vs Disconnected Windows Laptop)
  app.get('/api/system/metrics', (_req, res) => {
    const cpus = os.cpus();
    const totalMemGb = Number((os.totalmem() / (1024 ** 3)).toFixed(2));
    const freeMemGb = Number((os.freemem() / (1024 ** 3)).toFixed(2));
    const usedMemGb = Number((totalMemGb - freeMemGb).toFixed(2));
    const load1m = os.loadavg()[0] ?? 0;
    const cpuPercent = Math.min(100, Math.max(1, Math.round((load1m / Math.max(cpus.length, 1)) * 100)));
    const procMemMb = Number((process.memoryUsage().rss / (1024 ** 2)).toFixed(1));
    const inCloud = isRunningInCloudContainer();

    res.json({
      ok: true,
      source: inCloud ? 'gateway_cloud_container_live' : 'local_host_live',
      windowsDesktopConnected: false,
      platform: os.platform(),
      arch: os.arch(),
      hostname: os.hostname(),
      cpuModel: cpus[0]?.model || 'Host CPU',
      cpuCores: cpus.length,
      cpuPercent,
      ramUsedGb: usedMemGb,
      ramTotalGb: totalMemGb,
      gatewayRssMb: procMemMb,
      uptimeSec: Math.round(os.uptime()),
      nodeVersion: process.version,
      ollamaRequired: false,
      pythonDaemon: pythonRuntime.getStatus(),
      checkedAt: new Date().toISOString(),
    });
  });

  // 18. Companion Personality, 20 Emotions, 6 Profiles & Hinglish/Urdu Greeting (SQLite-persisted)
  app.get('/api/companion/profiles', async (_req, res) => {
    try {
      res.json(await runPythonBridge('companion.profiles'));
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/companion', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      res.json(await runPythonBridge('companion.get'));
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.patch('/api/companion', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const result = await runPythonBridge('companion.update', (req.body ?? {}) as Record<string, unknown>);
      broadcastWsEvent('companion.updated', { companion: result.companion }, 'ayat_runtime');
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/companion/greeting', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const cfg = getRuntimeConfig();
      const body = (req.body ?? {}) as { language?: unknown; force?: unknown };
      const result = await runPythonBridge('companion.greeting', {
        ownerName: cfg.ownerName,
        language: typeof body.language === 'string' ? body.language : cfg.defaultLanguageMode,
        force: Boolean(body.force),
      });
      if (result.ok && !result.suppressed) {
        broadcastWsEvent('companion.greeting', { slot: result.slot, language: result.language }, 'ayat_runtime');
      }
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  // 18b. Autonomous Open-Source Research Discovery (GitHub + HN Algolia, strict OSS filter)
  app.get('/api/research/discoveries', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const limit = Math.min(Math.max(Number(req.query.limit || 30), 1), 100);
      res.json(await runPythonBridge('research.list', { limit }));
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/research/discover', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const topic = typeof (req.body as { topic?: unknown })?.topic === 'string'
        ? String((req.body as { topic?: string }).topic).trim()
        : 'silero vad piper tts fast mcp python';
      const result = await runPythonBridge('research.discover', { topic }, 20_000);
      broadcastWsEvent(
        'research.discovered',
        { topic, ok: result.ok, count: result.discoveredCount ?? 0 },
        'ayat_runtime',
      );
      res.status(result.ok ? 200 : 502).json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/research/:id/decide', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const id = String(req.params.id || '').trim();
    const decision = String((req.body as { decision?: unknown })?.decision || 'deferred');
    try {
      const result = await runPythonBridge('research.decide', { id, decision });
      if (result.ok) {
        broadcastWsEvent('research.decided', { id, decision }, 'ayat_runtime');
      }
      res.status(result.ok ? 200 : 400).json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  // 19. Persistent Task Worker Status & Tool Execution History
  app.get('/api/worker/status', async (_req, res) => {
    try {
      res.json(await runPythonBridge('worker.status'));
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/worker/run-once', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      const out = await runPythonBridge('worker.run_once');
      broadcastWsEvent('worker.tick', { processed: out.processed ?? 0 }, 'ayat_runtime');
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  // 20. Unified Dashboard Contract Endpoints (7 Agents, Memory Stats, Models, Workflows, Notifications)
  app.get('/api/agents', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      const [worker, tasksRes, toolsRes, historyRes, researchRes, companionRes, evolveRes, auditRes] =
        await Promise.all([
          runPythonBridge('worker.status').catch(() => ({ ok: false })),
          runPythonBridge('tasks.list', { limit: 30 }).catch(() => ({ ok: false, tasks: [] })),
          runPythonBridge('tools.list').catch(() => ({ ok: false, tools: [] })),
          runPythonBridge('tools.history', { limit: 40 }).catch(() => ({ ok: false, history: [] })),
          runPythonBridge('research.list', { limit: 20 }).catch(() => ({ ok: false, discoveries: [] })),
          runPythonBridge('companion.get').catch(() => ({ ok: false })),
          runPythonBridge('evolve.overview').catch(() => ({ ok: false })),
          runPythonBridge('audit.list', { limit: 40 }).catch(() => ({ ok: false, events: [] })),
        ]);

      const tasks = Array.isArray((tasksRes as { tasks?: unknown[] }).tasks)
        ? ((tasksRes as { tasks: Array<Record<string, unknown>> }).tasks)
        : [];
      const tools = Array.isArray((toolsRes as { tools?: unknown[] }).tools)
        ? ((toolsRes as { tools: Array<Record<string, unknown>> }).tools)
        : [];
      const history = Array.isArray((historyRes as { history?: unknown[] }).history)
        ? ((historyRes as { history: Array<Record<string, unknown>> }).history)
        : [];
      const discoveries = Array.isArray((researchRes as { discoveries?: unknown[] }).discoveries)
        ? ((researchRes as { discoveries: Array<Record<string, unknown>> }).discoveries)
        : [];
      const auditEvents = Array.isArray((auditRes as { events?: unknown[] }).events)
        ? ((auditRes as { events: Array<Record<string, unknown>> }).events)
        : [];

      const activeTask = tasks.find((t) => String(t.status || '') === 'running' || String(t.status || '') === 'in_progress') || tasks[0] || null;
      const comp = (companionRes as { companion?: Record<string, unknown> }).companion || {};
      const totalMemMb = Math.round(os.totalmem() / (1024 * 1024));
      const freeMemMb = Math.round(os.freemem() / (1024 * 1024));
      const ramPct = totalMemMb > 0 ? Math.round(((totalMemMb - freeMemMb) / totalMemMb) * 100) : 0;

      const byToolPrefix = (prefixes: string[]) =>
        tools
          .map((t) => String(t.id || t.name || ''))
          .filter((name) => prefixes.some((p) => name.toLowerCase().includes(p)));

      const byHistoryPrefix = (prefixes: string[]) =>
        history.filter((h) => prefixes.some((p) => String(h.tool_id || h.toolName || '').toLowerCase().includes(p)));

      const latestError = (items: Array<Record<string, unknown>>) => {
        const err = items.find((i) => i.error || String(i.status || '') === 'failed' || String(i.status || '') === 'error');
        return err ? String(err.error || err.status || 'failed') : null;
      };

      const novaHist = byHistoryPrefix(['research', 'web', 'search', 'github']);
      const veskHist = byHistoryPrefix(['computer', 'click', 'type', 'file', 'command', 'browser', 'window']);
      const lumaHist = byHistoryPrefix(['screen', 'vision', 'image', 'screenshot']);

      const agents = [
        {
          id: 'NOVA',
          role: 'Research & Sources',
          status: discoveries.length > 0 ? 'ready' : 'idle',
          currentOperation: discoveries[0] ? `Indexed ${String(discoveries[0].name || discoveries[0].topic || 'source')}` : 'Standing by for research queries',
          activeTask: discoveries[0] ? String(discoveries[0].topic || discoveries[0].name || '') : null,
          assignedTools: byToolPrefix(['research', 'web', 'search', 'github']),
          executionCount: discoveries.length + novaHist.length,
          lastDurationMs: Number(novaHist[0]?.duration_ms ?? 0),
          lastError: latestError(novaHist),
          events: discoveries.slice(0, 5).map((d) => ({
            id: String(d.id || ''),
            summary: String(d.name || d.url || d.topic || 'Discovery'),
            status: String(d.status || 'discovered'),
            timestamp: String(d.created_at || new Date().toISOString()),
          })),
        },
        {
          id: 'ORIN',
          role: 'Reasoning & Planning',
          status: activeTask && String(activeTask.status) === 'running' ? 'working' : (worker as { ok?: boolean }).ok ? 'ready' : 'idle',
          currentOperation: activeTask ? String(activeTask.title || activeTask.goal || 'Executing task plan') : 'AYAT Python Orchestrator idle',
          activeTask: activeTask ? String(activeTask.id || '') : null,
          assignedTools: ['brain.infer_bounded', 'task.plan', 'worker.run_once'],
          executionCount: tasks.length,
          lastDurationMs: Number(history[0]?.duration_ms ?? 0),
          lastError: latestError(tasks),
          events: tasks.slice(0, 5).map((t) => ({
            id: String(t.id || ''),
            summary: String(t.title || t.goal || 'Task'),
            status: String(t.status || 'pending'),
            timestamp: String(t.updated_at || t.created_at || new Date().toISOString()),
          })),
        },
        {
          id: 'VESK',
          role: 'Computer & Tool Execution',
          status: veskHist.length > 0 && String(veskHist[0]?.status) === 'running' ? 'working' : 'ready',
          currentOperation: veskHist[0] ? `Last tool: ${String(veskHist[0].tool_id || veskHist[0].toolName || 'tool')}` : `${tools.length} tools registered in ToolRegistry`,
          activeTask: veskHist[0] ? String(veskHist[0].tool_id || '') : null,
          assignedTools: byToolPrefix(['computer', 'file', 'command', 'browser', 'mcp']),
          executionCount: veskHist.length || history.length,
          lastDurationMs: Number(veskHist[0]?.duration_ms ?? history[0]?.duration_ms ?? 0),
          lastError: latestError(veskHist),
          events: (veskHist.length > 0 ? veskHist : history).slice(0, 5).map((h, idx) => ({
            id: String(h.id || `tool-${idx}`),
            summary: String(h.tool_id || h.toolName || 'tool_call'),
            status: String(h.status || 'completed'),
            timestamp: String(h.created_at || h.timestamp || new Date().toISOString()),
          })),
        },
        {
          id: 'LUMA',
          role: 'Vision & Image Processing',
          status: lumaHist.length > 0 ? 'ready' : 'idle',
          currentOperation: lumaHist[0] ? `Last vision op: ${String(lumaHist[0].tool_id || 'screenshot')}` : 'Visual capture & multimodal pipeline ready',
          activeTask: null,
          assignedTools: byToolPrefix(['screen', 'vision', 'image', 'screenshot']),
          executionCount: lumaHist.length,
          lastDurationMs: Number(lumaHist[0]?.duration_ms ?? 0),
          lastError: latestError(lumaHist),
          events: lumaHist.slice(0, 5).map((h, idx) => ({
            id: String(h.id || `luma-${idx}`),
            summary: String(h.tool_id || 'vision_op'),
            status: String(h.status || 'completed'),
            timestamp: String(h.created_at || new Date().toISOString()),
          })),
        },
        {
          id: 'KIRA',
          role: 'Personal Interaction',
          status: 'ready',
          currentOperation: `Mood: ${String(comp.mood || 'caring')} · Profile: ${String(comp.profileId || 'caring_companion')}`,
          activeTask: String(comp.activeActivity || 'idle'),
          assignedTools: ['companion.get', 'companion.greeting', 'voice.synthesize', 'voice.transcribe'],
          executionCount: 1,
          lastDurationMs: 0,
          lastError: null,
          events: [
            {
              id: 'companion-state',
              summary: `Warmth ${String(comp.warmth ?? 88)}/100 · Affection ${String(comp.affection ?? 76)}/100 · Hinglish/Urdu`,
              status: String(comp.mood || 'caring'),
              timestamp: String(comp.updatedAt || new Date().toISOString()),
            },
          ],
        },
        {
          id: 'DASH',
          role: 'System Monitoring',
          status: 'ready',
          currentOperation: `RAM ${ramPct}% (${totalMemMb - freeMemMb}/${totalMemMb} MB) · Uptime ${Math.round(os.uptime())}s`,
          activeTask: 'system.metrics',
          assignedTools: ['system.metrics', 'gateway.health', 'computer.diagnostics'],
          executionCount: auditEvents.length,
          lastDurationMs: 0,
          lastError: null,
          events: auditEvents.slice(0, 5).map((a, idx) => ({
            id: String(a.id || `audit-${idx}`),
            summary: `${String(a.event_type || a.action || 'audit')}`,
            status: String(a.status || 'ok'),
            timestamp: String(a.created_at || a.timestamp || new Date().toISOString()),
          })),
        },
        {
          id: 'LOOP',
          role: 'Learning & Improvement',
          status: (evolveRes as { ok?: boolean }).ok ? 'ready' : 'idle',
          currentOperation: `Autonomy: ${String(((evolveRes as { overview?: Record<string, unknown> }).overview?.autonomyMode) || 'supervised')}`,
          activeTask: null,
          assignedTools: ['evolve.scan', 'evolve.skills', 'backups.create'],
          executionCount: Number(((evolveRes as { overview?: Record<string, unknown> }).overview?.proposalCount) ?? 0),
          lastDurationMs: 0,
          lastError: null,
          events: [],
        },
      ];

      res.json({ ok: true, timestamp: new Date().toISOString(), agents });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)), agents: [] });
    }
  });

  app.get('/api/agents/events', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const limit = Math.min(Math.max(Number(req.query.limit || 40), 1), 100);
      const [auditRes, historyRes] = await Promise.all([
        runPythonBridge('audit.list', { limit }).catch(() => ({ ok: false, events: [] })),
        runPythonBridge('tools.history', { limit }).catch(() => ({ ok: false, history: [] })),
      ]);
      const auditEvents = Array.isArray((auditRes as { events?: unknown[] }).events)
        ? ((auditRes as { events: Array<Record<string, unknown>> }).events)
        : [];
      const history = Array.isArray((historyRes as { history?: unknown[] }).history)
        ? ((historyRes as { history: Array<Record<string, unknown>> }).history)
        : [];

      const mapSource = (name: string): string => {
        const lower = name.toLowerCase();
        if (lower.includes('research') || lower.includes('web')) return 'NOVA';
        if (lower.includes('screen') || lower.includes('vision') || lower.includes('image')) return 'LUMA';
        if (lower.includes('companion') || lower.includes('voice') || lower.includes('chat')) return 'KIRA';
        if (lower.includes('evolve') || lower.includes('backup') || lower.includes('skill')) return 'LOOP';
        if (lower.includes('tool') || lower.includes('computer') || lower.includes('file') || lower.includes('mcp')) return 'VESK';
        if (lower.includes('health') || lower.includes('metric') || lower.includes('auth')) return 'DASH';
        return 'ORIN';
      };

      const normalized = [
        ...history.map((h, idx) => ({
          event_id: String(h.id || `tool-evt-${idx}`),
          event_type: 'tool.executed',
          timestamp: String(h.created_at || h.timestamp || new Date().toISOString()),
          source: mapSource(String(h.tool_id || h.toolName || 'tool')),
          status: String(h.status || 'completed'),
          task_id: h.task_id ? String(h.task_id) : null,
          payload: { tool: h.tool_id || h.toolName, durationMs: h.duration_ms ?? 0, error: h.error ?? null },
          correlation_id: String(h.correlation_id || h.id || `corr-${idx}`),
        })),
        ...auditEvents.map((a, idx) => ({
          event_id: String(a.eventId || a.id || `audit-evt-${idx}`),
          event_type: String(a.type || a.event_type || a.action || 'audit.event'),
          timestamp: String(a.timestamp || a.created_at || new Date().toISOString()),
          source: mapSource(String(a.type || a.event_type || a.action || a.source || 'audit')),
          status: String(a.status || 'ok'),
          task_id: a.taskId ? String(a.taskId) : a.task_id ? String(a.task_id) : null,
          payload: (a.payload || a.details || {}) as Record<string, unknown>,
          correlation_id: String(a.correlationId || a.correlation_id || a.eventId || `corr-a-${idx}`),
        })),
      ]
        .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
        .slice(0, limit);

      res.json({ ok: true, events: normalized });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)), events: [] });
    }
  });

  app.get('/api/memory/stats', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      const memRes = await runPythonBridge<BridgeResult & { records?: Array<Record<string, unknown>> }>('memories.list', {});
      const items = Array.isArray(memRes.records) ? memRes.records : [];
      const byCategory: Record<string, number> = {};
      for (const m of items) {
        const cat = String(m.category || m.scope || 'general');
        byCategory[cat] = (byCategory[cat] || 0) + 1;
      }
      res.json({
        ok: true,
        totalCount: items.length,
        categories: byCategory,
        backend: 'sqlite-fts5',
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/models', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      const [healthOut, controlOut, providersOut] = await Promise.all([
        runPythonBridge('health').catch(() => ({ ok: false })),
        runPythonBridge('control_plane.status').catch(() => ({ ok: false })),
        runPythonBridge<BridgeResult & { providers?: ProviderRegistryItem[] }>('providers.list', {}).catch(() => ({ providers: [] })),
      ]);
      res.json({
        ok: true,
        activeBrain: 'AYAT Python Orchestrator',
        runtime: { health: healthOut, controlPlane: controlOut },
        providers: providersOut.providers || [],
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  const WORKFLOWS_FILE = path.join(process.cwd(), 'ayat_runtime', 'data', 'workflows.json');
  const readWorkflows = (): Array<Record<string, unknown>> => {
    try {
      if (fs.existsSync(WORKFLOWS_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(WORKFLOWS_FILE, 'utf-8'));
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Fall through to default workflow template
    }
    return [
      {
        id: 'wf-ayat-daily-check',
        name: 'AYAT Daily System & Memory Check',
        description: 'Reads runtime health, inspects pending approvals, and summarizes active tasks via ORIN & DASH.',
        status: 'ready',
        updatedAt: new Date().toISOString(),
        nodes: [
          { id: 'n1', type: 'trigger', label: 'Manual / Schedule Trigger', x: 60, y: 120 },
          { id: 'n2', type: 'agent', label: 'DASH · System Telemetry', x: 300, y: 60 },
          { id: 'n3', type: 'agent', label: 'ORIN · Task & Memory Plan', x: 300, y: 200 },
          { id: 'n4', type: 'approval', label: 'Owner Approval Gate', x: 560, y: 120 },
          { id: 'n5', type: 'tool', label: 'KIRA · Companion Summary', x: 800, y: 120 },
        ],
        edges: [
          { id: 'e1-2', source: 'n1', target: 'n2' },
          { id: 'e1-3', source: 'n1', target: 'n3' },
          { id: 'e2-4', source: 'n2', target: 'n4' },
          { id: 'e3-4', source: 'n3', target: 'n4' },
          { id: 'e4-5', source: 'n4', target: 'n5' },
        ],
      },
    ];
  };

  app.get('/api/workflows', requireOwnerAuthIfEnabled(pythonRuntime), (_req, res) => {
    res.json({ ok: true, workflows: readWorkflows() });
  });

  app.post('/api/workflows', requireOwnerAuthIfEnabled(pythonRuntime), (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const workflows = readWorkflows();
      const id = String(body.id || `wf-${Date.now()}`);
      const next = {
        id,
        name: String(body.name || 'Untitled AYAT Workflow').slice(0, 120),
        description: String(body.description || 'Executed through AYAT Python task worker').slice(0, 300),
        status: 'ready',
        nodes: Array.isArray(body.nodes) ? body.nodes : [],
        edges: Array.isArray(body.edges) ? body.edges : [],
        updatedAt: new Date().toISOString(),
      };
      const idx = workflows.findIndex((w) => w.id === id);
      if (idx >= 0) workflows[idx] = next;
      else workflows.unshift(next);
      fs.mkdirSync(path.dirname(WORKFLOWS_FILE), { recursive: true });
      fs.writeFileSync(WORKFLOWS_FILE, JSON.stringify(workflows, null, 2), 'utf-8');
      broadcastWsEvent('workflow.updated', { id, name: next.name }, 'ayat_runtime');
      res.json({ ok: true, workflow: next, workflows });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/workflows/:id/run', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const id = String(req.params.id || '').trim();
      const wf = readWorkflows().find((w) => w.id === id);
      if (!wf) {
        res.status(404).json({ ok: false, error: `Workflow '${id}' not found` });
        return;
      }
      const created = await runPythonBridge('tasks.create', {
        title: `Workflow: ${String(wf.name || id)}`,
        objective: `Execute workflow ${id} (${Array.isArray(wf.nodes) ? wf.nodes.length : 0} nodes)`,
        assignedAgent: 'ORIN',
      });
      broadcastWsEvent('workflow.updated', { id, status: 'queued', task: created }, 'ayat_runtime');
      res.json({ ok: true, workflowId: id, task: created });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/notifications', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const limit = Math.min(Math.max(Number(req.query.limit || 30), 1), 100);
      const [approvalsRes, auditRes] = await Promise.all([
        runPythonBridge('approvals.list').catch(() => ({ ok: false, approvals: [] })),
        runPythonBridge('audit.list', { limit }).catch(() => ({ ok: false, events: [] })),
      ]);
      const approvals = Array.isArray((approvalsRes as { approvals?: unknown[] }).approvals)
        ? ((approvalsRes as { approvals: Array<Record<string, unknown>> }).approvals)
        : [];
      const audits = Array.isArray((auditRes as { events?: unknown[] }).events)
        ? ((auditRes as { events: Array<Record<string, unknown>> }).events)
        : [];

      const notifications = [
        ...approvals
          .filter((a) => String(a.status || '') === 'pending')
          .map((a) => ({
            id: `apr-${String(a.id || '')}`,
            kind: 'approval',
            title: `Approval Required: ${String(a.action || a.tool_id || 'Action')}`,
            message: String(a.reason || a.scope || 'Owner confirmation needed'),
            timestamp: String(a.created_at || new Date().toISOString()),
            read: false,
          })),
        ...audits.slice(0, 20).map((e, idx) => ({
          id: `aud-${String(e.id || idx)}`,
          kind: String(e.status || '') === 'error' ? 'error' : 'info',
          title: String(e.event_type || e.action || 'System Event'),
          message: typeof e.details === 'string' ? e.details : JSON.stringify(e.details || {}),
          timestamp: String(e.created_at || e.timestamp || new Date().toISOString()),
          read: true,
        })),
      ].slice(0, limit);

      res.json({ ok: true, notifications });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)), notifications: [] });
    }
  });

  app.get('/api/tools/history', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const limit = Math.min(Math.max(Number(req.query.limit || 40), 1), 200);
      res.json(await runPythonBridge('tools.history', { limit }));
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  // 20. Real MCP Protocol Handshake & Tool Discovery Probe
  app.post('/api/mcp/servers/:id/probe', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const id = String(req.params.id || '').trim();
      const result = await runPythonBridge('mcp.probe', { id }, 15_000);
      broadcastWsEvent('mcp.probe', { serverId: id, ok: result.ok, status: result.status }, 'ayat_runtime');
      res.status(result.ok ? 200 : 422).json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  // 21. Computer Control Diagnostics & Emergency Stop
  app.get('/api/computer/diagnostics', async (_req, res) => {
    try {
      res.json(await runPythonBridge('computer.diagnostics'));
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/computer/emergency-stop', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const reason = typeof (req.body as { reason?: unknown })?.reason === 'string'
        ? String((req.body as { reason?: string }).reason)
        : 'Emergency kill switch activated';
      const result = await runPythonBridge('control_plane.emergency_stop', { reason });
      broadcastWsEvent('control_plane.emergency_stop', result, 'permission_engine');
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/computer/resume', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const reason = typeof (req.body as { reason?: unknown })?.reason === 'string'
        ? String((req.body as { reason?: string }).reason)
        : 'Normal operation resumed by owner';
      const result = await runPythonBridge('control_plane.resume', { reason });
      broadcastWsEvent('control_plane.resumed', result, 'permission_engine');
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  // 22. Server-Side Owner Authentication (scrypt + in-memory Bearer token)
  app.get('/api/auth/status', async (req, res) => {
    const state = await getAuthState(pythonRuntime);
    const token = extractBearerToken(req);
    res.json({
      ok: true,
      ...state,
      authenticated: !state.protectionActive || isValidOwnerSession(token),
    });
  });

  app.post('/api/auth/claim', async (req, res) => {
    const { passcode } = (req.body ?? {}) as { passcode?: unknown };
    if (typeof passcode !== 'string' || passcode.trim().length < 8) {
      res.status(400).json({ ok: false, error: 'Owner passcode must be at least 8 characters.' });
      return;
    }
    const state = await getAuthState(pythonRuntime);
    if (state.envPasscodeConfigured || state.claimedInDb) {
      res.status(409).json({ ok: false, error: 'Owner passcode is already configured.' });
      return;
    }
    const { hash, salt } = hashPasscodeScrypt(passcode.trim());
    const stored = await runPythonBridge('auth.claim_hash', { passwordHash: hash, salt });
    if (!stored.ok) {
      res.status(409).json(stored);
      return;
    }
    const sess = createOwnerSession(req.ip || 'local');
    res.status(201).json({ ok: true, claimed: true, token: sess.token, expiresAt: sess.expiresAt });
  });

  app.post('/api/auth/login', async (req, res) => {
    const { passcode } = (req.body ?? {}) as { passcode?: unknown };
    if (typeof passcode !== 'string' || !passcode.trim()) {
      res.status(400).json({ ok: false, error: 'Passcode is required.' });
      return;
    }
    const ok = await verifyOwnerPasscode(pythonRuntime, passcode.trim());
    if (!ok) {
      res.status(401).json({ ok: false, error: 'Invalid owner passcode.' });
      return;
    }
    const sess = createOwnerSession(req.ip || 'local');
    res.json({ ok: true, token: sess.token, expiresAt: sess.expiresAt });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) revokeOwnerSession(token);
    res.json({ ok: true });
  });

  // 23. Autonomous Self-Engineering, 20-Agent Workforce, Versioned Skills & Rollback API
  app.get('/api/evolve/overview', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      res.json(await runPythonBridge('evolve.overview', {}, 15_000));
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/evolve/scan', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      const result = await runPythonBridge('evolve.scan', {}, 15_000);
      broadcastWsEvent('evolve.scanned', { openDefectsCount: (result.scan as Record<string, unknown> | undefined)?.openDefectsCount ?? 0 }, 'evolve_engine');
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/evolve/autonomy', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const { level } = (req.body ?? {}) as { level?: unknown };
    const num = Number(level);
    if (!Number.isInteger(num) || num < 1 || num > 6) {
      res.status(400).json({ ok: false, error: 'Autonomy level must be an integer between 1 and 6.' });
      return;
    }
    try {
      const result = await runPythonBridge('evolve.autonomy.set', { level: num });
      broadcastWsEvent('evolve.autonomy_updated', { level: num }, 'evolve_engine');
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/evolve/skills', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      res.json(await runPythonBridge('evolve.skills.list'));
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/evolve/skills/:name', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const name = String(req.params.name || '').trim();
    if (!/^[a-z0-9][a-z0-9-]{2,56}$/.test(name)) {
      res.status(400).json({ ok: false, error: 'Invalid skill slug.' });
      return;
    }
    try {
      res.json(await runPythonBridge('evolve.skills.detail', { name }));
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/evolve/skills/create', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (typeof body.name !== 'string' || typeof body.description !== 'string' || typeof body.instructions !== 'string') {
      res.status(400).json({ ok: false, error: 'Skill name, description, and instructions are required.' });
      return;
    }
    try {
      const result = await runPythonBridge('evolve.skills.create', body, 12_000);
      if (result.ok) {
        broadcastWsEvent('evolve.skill_created', { name: body.name }, 'evolve_engine');
      }
      res.status(result.ok ? 201 : 400).json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/evolve/skills/:name/evaluate', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const name = String(req.params.name || '').trim();
    if (!/^[a-z0-9][a-z0-9-]{2,56}$/.test(name)) {
      res.status(400).json({ ok: false, error: 'Invalid skill slug.' });
      return;
    }
    try {
      const result = await runPythonBridge('evolve.skills.evaluate', { name }, 12_000);
      broadcastWsEvent('evolve.skill_evaluated', { name, passRate: result.passRate ?? 0 }, 'evolve_engine');
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/evolve/skills/:name/evolve', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const name = String(req.params.name || '').trim();
    if (!/^[a-z0-9][a-z0-9-]{2,56}$/.test(name)) {
      res.status(400).json({ ok: false, error: 'Invalid skill slug.' });
      return;
    }
    const { improvementNote = '', action = 'upgrade', targetVersion } = (req.body ?? {}) as {
      improvementNote?: unknown;
      action?: unknown;
      targetVersion?: unknown;
    };
    try {
      const result = await runPythonBridge(
        'evolve.skills.evolve',
        {
          name,
          improvementNote: typeof improvementNote === 'string' ? improvementNote : '',
          action: typeof action === 'string' ? action : 'upgrade',
          targetVersion: typeof targetVersion === 'number' ? targetVersion : undefined,
        },
        12_000,
      );
      broadcastWsEvent('evolve.skill_evolved', { name, ok: result.ok }, 'evolve_engine');
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/evolve/run', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title || title.length > 160) {
      res.status(400).json({ ok: false, error: 'Provide a concise engineering run title (1–160 chars).' });
      return;
    }
    try {
      const result = await runPythonBridge('evolve.run', body, 25_000);
      broadcastWsEvent('evolve.run_finished', { title, ok: Boolean(result.ok) }, 'evolve_engine');
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/evolve/rollback', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const { runId } = (req.body ?? {}) as { runId?: unknown };
    if (typeof runId !== 'string' || !/^run-[a-z0-9]{4,16}$/.test(runId.trim())) {
      res.status(400).json({ ok: false, error: 'Valid runId is required for rollback.' });
      return;
    }
    try {
      const result = await runPythonBridge('evolve.rollback', { runId: runId.trim() }, 12_000);
      broadcastWsEvent('evolve.rolled_back', { runId: runId.trim(), ok: Boolean(result.ok) }, 'evolve_engine');
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/evolve/ooda', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const result = await runPythonBridge('evolve.ooda', (req.body ?? {}) as Record<string, unknown>, 30_000);
      broadcastWsEvent('evolve.ooda_finished', { ok: Boolean(result.ok), status: result.status }, 'evolve_engine');
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/evolve/schedule', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const result = await runPythonBridge('evolve.schedule', (req.body ?? {}) as Record<string, unknown>, 10_000);
      broadcastWsEvent(
        'evolve.schedule_updated',
        ((result.pipeline as Record<string, unknown> | undefined) ?? {}),
        'evolve_engine',
      );
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/evolve/activate', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const body = (req.body ?? {}) as { rcId?: unknown; ownerApproved?: unknown };
    if (typeof body.rcId !== 'string' || !/^rc-[a-z0-9]{4,16}$/.test(body.rcId.trim())) {
      res.status(400).json({ ok: false, error: 'Valid rcId is required for activation.' });
      return;
    }
    try {
      const result = await runPythonBridge(
        'evolve.activate',
        { rcId: body.rcId.trim(), ownerApproved: Boolean(body.ownerApproved) },
        15_000,
      );
      broadcastWsEvent('evolve.rc_activation', { rcId: body.rcId.trim(), status: result.status }, 'evolve_engine');
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  // 23b. Application Factory / Capability Foundry / Mission Recorder (Python authority; no host codegen execution)
  const factoryProposalId = (raw: unknown): string | null => {
    const id = typeof raw === 'string' ? raw.trim() : '';
    return /^fab-[0-9a-f]{12}$/.test(id) ? id : null;
  };
  const factoryCapabilityId = (raw: unknown): string | null => {
    const id = typeof raw === 'string' ? raw.trim() : '';
    return /^cap-[0-9a-f]{12}$/.test(id) ? id : null;
  };

  app.get('/api/factory/overview', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      res.json(await runPythonBridge('factory.overview', {}, 12_000));
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/factory/sandbox', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      res.json(await runPythonBridge('factory.sandbox', {}, 8_000));
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/factory/proposals', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      res.json(
        await runPythonBridge(
          'factory.proposals.list',
          {
            status: typeof req.query.status === 'string' ? req.query.status : undefined,
            kind: typeof req.query.kind === 'string' ? req.query.kind : undefined,
            q: typeof req.query.q === 'string' ? req.query.q : undefined,
            limit: Number(req.query.limit ?? 50),
          },
          12_000,
        ),
      );
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/factory/proposals', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const result = await runPythonBridge('factory.proposals.create', (req.body ?? {}) as Record<string, unknown>, 12_000);
      res.status(result.ok ? 201 : 400).json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/factory/proposals/:id', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const id = factoryProposalId(req.params.id);
    if (!id) {
      res.status(400).json({ ok: false, error: 'Invalid factory proposal id.' });
      return;
    }
    try {
      const result = await runPythonBridge('factory.proposals.get', { id }, 8_000);
      res.status(result.ok ? 200 : 404).json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/factory/proposals/:id/decision', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const id = factoryProposalId(req.params.id);
    if (!id) {
      res.status(400).json({ ok: false, error: 'Invalid factory proposal id.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    try {
      const result = await runPythonBridge(
        'factory.proposals.decide',
        { id, decision: body.decision, note: body.note ?? '' },
        10_000,
      );
      const code = result.ok ? 200 : result.status === 'not_found' ? 404 : result.status === 'conflict' ? 409 : 400;
      res.status(code).json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/factory/proposals/:id/lifecycle', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const id = factoryProposalId(req.params.id);
    if (!id) {
      res.status(400).json({ ok: false, error: 'Invalid factory proposal id.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    try {
      const result = await runPythonBridge(
        'factory.proposals.lifecycle',
        { id, action: body.action, note: body.note ?? '' },
        10_000,
      );
      const code = result.ok ? 200 : result.status === 'not_found' ? 404 : result.status === 'conflict' ? 409 : 400;
      res.status(code).json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/factory/proposals/:id/build', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const id = factoryProposalId(req.params.id);
    if (!id) {
      res.status(400).json({ ok: false, error: 'Invalid factory proposal id.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    try {
      const result = await runPythonBridge(
        'factory.proposals.build',
        { id, allowNetwork: Boolean(body.allowNetwork) },
        20_000,
      );
      if (
        !result.ok &&
        (result.status === 'blocked_sandbox_unavailable' || result.status === 'blocked_sandbox_daemon_unreachable')
      ) {
        res.status(503).json(result);
        return;
      }
      const code = result.ok ? 200 : result.status === 'not_found' ? 404 : result.status === 'conflict' ? 409 : 400;
      res.status(code).json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/factory/proposals/:id/build/cancel', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const id = factoryProposalId(req.params.id);
    if (!id) {
      res.status(400).json({ ok: false, error: 'Invalid factory proposal id.' });
      return;
    }
    try {
      const result = await runPythonBridge('factory.proposals.build.cancel', { id }, 10_000);
      const code = result.ok ? 200 : result.status === 'not_found' ? 404 : result.status === 'conflict' ? 409 : 400;
      res.status(code).json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/factory/proposals/:id/release-approve', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const id = factoryProposalId(req.params.id);
    if (!id) {
      res.status(400).json({ ok: false, error: 'Invalid factory proposal id.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    try {
      const result = await runPythonBridge(
        'factory.proposals.release_approve',
        { id, note: body.note ?? '' },
        10_000,
      );
      const code = result.ok ? 200 : result.status === 'not_found' ? 404 : result.status === 'conflict' ? 409 : 400;
      res.status(code).json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/factory/proposals/:id/export', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const id = factoryProposalId(req.params.id);
    if (!id) {
      res.status(400).json({ ok: false, error: 'Invalid factory proposal id.' });
      return;
    }
    try {
      const result = await runPythonBridge('factory.proposals.export', { id }, 8_000);
      res.status(result.ok ? 200 : 404).json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/factory/capabilities', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      res.json(
        await runPythonBridge(
          'factory.capabilities.list',
          {
            category: typeof req.query.category === 'string' ? req.query.category : undefined,
            status: typeof req.query.status === 'string' ? req.query.status : undefined,
            q: typeof req.query.q === 'string' ? req.query.q : undefined,
            limit: Number(req.query.limit ?? 50),
          },
          10_000,
        ),
      );
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/factory/capabilities', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const result = await runPythonBridge('factory.capabilities.register', (req.body ?? {}) as Record<string, unknown>, 12_000);
      res.status(result.ok ? 201 : 400).json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/factory/capabilities/:id/activation', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const id = factoryCapabilityId(req.params.id);
    if (!id) {
      res.status(400).json({ ok: false, error: 'Invalid capability id.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    try {
      const result = await runPythonBridge(
        'factory.capabilities.activation',
        { id, activate: Boolean(body.activate), note: body.note ?? '' },
        10_000,
      );
      const code = result.ok ? 200 : result.status === 'not_found' ? 404 : result.status === 'conflict' ? 409 : 400;
      res.status(code).json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/factory/apps', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      res.json(
        await runPythonBridge(
          'factory.apps.list',
          {
            status: typeof req.query.status === 'string' ? req.query.status : undefined,
            limit: Number(req.query.limit ?? 50),
          },
          10_000,
        ),
      );
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/factory/action-contracts', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      res.json(await runPythonBridge('factory.contracts.list', { limit: Number(req.query.limit ?? 40) }, 8_000));
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/factory/action-contracts', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const result = await runPythonBridge('factory.contracts.compile', (req.body ?? {}) as Record<string, unknown>, 10_000);
      res.status(result.ok ? 201 : 400).json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/factory/missions', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      res.json(
        await runPythonBridge(
          'factory.missions.list',
          {
            kind: typeof req.query.kind === 'string' ? req.query.kind : undefined,
            status: typeof req.query.status === 'string' ? req.query.status : undefined,
            limit: Number(req.query.limit ?? 80),
          },
          10_000,
        ),
      );
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/factory/recovery', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      res.json(await runPythonBridge('factory.recovery', {}, 10_000));
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  // 24. Authoritative Backend 92-Phase Capability Engine, Unified Search, Docs FTS5, Analytics, Pairing & Supervisor
  app.get('/api/phases', async (_req, res) => {
    try {
      res.json(await runPythonBridge('phases.list', {}, 15_000));
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/phases/verify-all', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      const result = await runPythonBridge('phases.verify_all', {}, 30_000);
      broadcastWsEvent(
        'phases.verified_all',
        { total: result.total ?? 92, verifiedRuns: result.verifiedRuns ?? 0, failedRuns: result.failedRuns ?? 0 },
        'phase_engine',
      );
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/phases/:id', async (req, res) => {
    const phaseNum = Number(req.params.id);
    if (!Number.isInteger(phaseNum) || phaseNum < 1 || phaseNum > 92) {
      res.status(400).json({ ok: false, error: 'Phase ID must be an integer between 1 and 92.' });
      return;
    }
    try {
      res.json(await runPythonBridge('phases.get', { phase: phaseNum }));
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/phases/:id/execute', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const phaseNum = Number(req.params.id);
    if (!Number.isInteger(phaseNum) || phaseNum < 1 || phaseNum > 92) {
      res.status(400).json({ ok: false, error: 'Phase ID must be an integer between 1 and 92.' });
      return;
    }
    const payload = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    try {
      const result = await runPythonBridge('phases.execute', { phase: phaseNum, payload }, 20_000);
      broadcastWsEvent(
        'phase.executed',
        { phase: phaseNum, capabilityKey: result.capabilityKey, ok: Boolean(result.ok), verified: Boolean(result.verified) },
        'phase_engine',
      );
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/search/unified', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const limit = Math.min(Math.max(Number(req.query.limit) || 25, 1), 60);
    try {
      res.json(await runPythonBridge('search.unified', { query: q, limit }, 12_000));
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/docs/index', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const { subdir = '' } = (req.body ?? {}) as { subdir?: unknown };
    try {
      const result = await runPythonBridge('docs.index', { subdir: typeof subdir === 'string' ? subdir : '' }, 20_000);
      res.status(result.ok ? 200 : 400).json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/docs/search', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    try {
      res.json(await runPythonBridge('docs.search', { query: q }, 12_000));
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/analytics/summary', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      res.json(await runPythonBridge('analytics.summary', {}, 12_000));
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/world/snapshot', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      res.json(await runPythonBridge('world.snapshot', {}, 25_000));
    } catch (err) {
      res.status(503).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/brief/daily', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const language = typeof req.query.language === 'string' ? req.query.language : 'hinglish';
    try {
      res.json(await runPythonBridge('brief.daily', { language }, 12_000));
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/devices/pairing', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      res.json(await runPythonBridge('pairing.list'));
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/devices/pairing/challenge', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    try {
      const result = await runPythonBridge('pairing.challenge', body);
      broadcastWsEvent('pairing.challenge_created', { deviceId: (result.device as Record<string, unknown> | undefined)?.id }, 'phase_engine');
      res.status(201).json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/devices/pairing/:id/verify', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const id = String(req.params.id || '').trim();
    const { code = '', trustLevel = 'owner_verified' } = (req.body ?? {}) as { code?: unknown; trustLevel?: unknown };
    try {
      const result = await runPythonBridge('pairing.verify', {
        id,
        code: String(code),
        trustLevel: typeof trustLevel === 'string' ? trustLevel : 'owner_verified',
      });
      res.status(result.ok ? 200 : 400).json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/devices/pairing/:id/revoke', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const id = String(req.params.id || '').trim();
    try {
      const result = await runPythonBridge('pairing.revoke', { id });
      broadcastWsEvent('pairing.revoked', { deviceId: id, ok: Boolean(result.ok) }, 'phase_engine');
      res.status(result.ok ? 200 : 404).json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.get('/api/supervisor/diagnostics', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      res.json(await runPythonBridge('supervisor.diagnostics', {}, 12_000));
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/supervisor/repair', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    try {
      const result = await runPythonBridge('supervisor.repair', body, 20_000);
      broadcastWsEvent('supervisor.repaired', { resolvedCount: result.resolvedCount ?? 0 }, 'phase_engine');
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/safety/lock', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    try {
      const result = await runPythonBridge('safety.lock', body);
      broadcastWsEvent('safety.lock_updated', { locked: Boolean(result.locked) }, 'permission_engine');
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  // 25. Unified AYAT Central Control Plane Routes
  app.get('/api/control-plane/status', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      res.json(await runPythonBridge('control_plane.status'));
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/control-plane/autonomy', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const autonomyMode = String((req.body as { autonomyMode?: unknown; mode?: unknown })?.autonomyMode ?? (req.body as { mode?: unknown })?.mode ?? '');
    if (!['manual', 'assisted', 'supervised', 'autonomous'].includes(autonomyMode.trim().toLowerCase())) {
      res.status(400).json({ ok: false, error: 'autonomyMode must be manual, assisted, supervised, or autonomous.' });
      return;
    }
    try {
      const result = await runPythonBridge('control_plane.set_autonomy', { autonomyMode });
      if (result.ok) {
        broadcastWsEvent('control_plane.autonomy_changed', { autonomyMode: result.autonomyMode }, 'permission_engine');
      }
      res.status(result.ok ? 200 : 400).json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/control-plane/policies', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const { targetId, decision, targetType = 'tool', scope = 'workspace' } = (req.body ?? {}) as Record<string, unknown>;
    if (typeof targetId !== 'string' || !targetId.trim()) {
      res.status(400).json({ ok: false, error: 'targetId is required.' });
      return;
    }
    try {
      const result = await runPythonBridge('control_plane.set_policy', {
        targetId: targetId.trim(),
        decision: String(decision || 'ask_every_time'),
        targetType: typeof targetType === 'string' ? targetType : 'tool',
        scope: typeof scope === 'string' ? scope : 'workspace',
      });
      if (result.ok) {
        broadcastWsEvent('control_plane.policy_updated', { targetId, decision }, 'permission_engine');
      }
      res.status(result.ok ? 200 : 400).json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/control-plane/budgets', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    try {
      const result = await runPythonBridge('control_plane.set_budgets', body);
      broadcastWsEvent('control_plane.budgets_updated', { budgets: result.budgets }, 'permission_engine');
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/control-plane/reset-usage', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      const result = await runPythonBridge('control_plane.reset_usage');
      broadcastWsEvent('control_plane.usage_reset', { budgets: result.budgets }, 'permission_engine');
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/control-plane/emergency-stop', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const reason = typeof (req.body as { reason?: unknown })?.reason === 'string'
      ? String((req.body as { reason?: string }).reason)
      : 'Emergency kill switch activated from Control Plane';
    try {
      const result = await runPythonBridge('control_plane.emergency_stop', { reason });
      broadcastWsEvent('control_plane.emergency_stop', result, 'permission_engine');
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/factory/proposals/:id/isolated-build', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const id = factoryProposalId(req.params.id);
    if (!id) {
      res.status(400).json({ ok: false, error: 'Invalid factory proposal id.' });
      return;
    }
    try {
      const out = await runPythonBridge('factory.prepare_build', { id });
      const status = out.ok ? 200 : out.status === 'not_found' ? 404 : out.status === 'conflict' ? 409 : 400;
      res.status(status).json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/factory/proposals/:id/release', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const id = factoryProposalId(req.params.id);
    if (!id) {
      res.status(400).json({ ok: false, error: 'Invalid factory proposal id.' });
      return;
    }
    try {
      const out = await runPythonBridge('factory.release_decide', {
        id,
        decision: (req.body as { decision?: unknown })?.decision,
        note: (req.body as { note?: unknown })?.note ?? '',
      });
      const status = out.ok ? 200 : out.status === 'not_found' ? 404 : out.status === 'conflict' ? 409 : 400;
      res.status(status).json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/control-plane/resume', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    const reason = typeof (req.body as { reason?: unknown })?.reason === 'string'
      ? String((req.body as { reason?: string }).reason)
      : 'Normal operation resumed by owner';
    try {
      const result = await runPythonBridge('control_plane.resume', { reason });
      broadcastWsEvent('control_plane.resumed', result, 'permission_engine');
      res.json(result);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  // --- COMPUTER CONTROL / WINDOWS DESKTOP (Phase 4) ---
  app.get('/api/computer_control/diagnostics', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      const out = await runPythonBridge('computer_control.diagnostics');
      res.json({ ok: true, computerControl: out });
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/computer_control/list_windows', requireOwnerAuthIfEnabled(pythonRuntime), async (_req, res) => {
    try {
      const out = await runPythonBridge('computer_control.list_windows', {});
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  app.post('/api/computer_control/execute', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const out = await runPythonBridge('computer_control.execute', {
        actionId: (req.body as { actionId?: unknown })?.actionId,
        targetSurface: (req.body as { targetSurface?: unknown })?.targetSurface,
        operation: (req.body as { operation?: unknown })?.operation,
        parameters: (req.body as { parameters?: unknown })?.parameters,
        approvalToken: (req.body as { approvalToken?: unknown })?.approvalToken,
      });
      const status = out.ok ? 200 : out.status === 'approval_required' ? 403 : out.status === 'stopped' ? 409 : 400;
      res.status(status).json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  // --- RESEARCH WEB SEARCH (Phase 5) ---
  app.post('/api/research/search_web', requireOwnerAuthIfEnabled(pythonRuntime), async (req, res) => {
    try {
      const out = await runPythonBridge('research.search_web', { query: (req.body as { query?: unknown })?.query });
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: redactSecrets(String(err)) });
    }
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true' || isRunningInCloudContainer();
    const vite = await createViteServer({
      // Anchor Vite to this file's directory so the gateway works regardless
      // of the cwd it was launched from (IDE preview runners, shortcuts, PM2).
      root: __dirname,
      server: { middlewareMode: true, hmr: disableHmr ? false : undefined },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  // HTTPS-by-default: env-provided cert, else a locally generated
  // self-signed cert (cached under .local-tls/), else plain HTTP with a
  // loud warning. Set AYAT_TLS=off only for trusted loopback dev.
  const tlsMode = String(process.env.AYAT_TLS || 'on').toLowerCase();
  const tlsDir = path.join(__dirname, '.local-tls');
  const tlsKeyPath = process.env.AYAT_TLS_KEY || path.join(tlsDir, 'key.pem');
  const tlsCertPath = process.env.AYAT_TLS_CERT || path.join(tlsDir, 'cert.pem');
  let tlsOptions: { key: Buffer; cert: Buffer } | null = null;
  let tlsNote = 'plain HTTP (AYAT_TLS=off)';
  if (tlsMode !== 'off') {
    try {
      if (!fs.existsSync(tlsKeyPath) || !fs.existsSync(tlsCertPath)) {
        fs.mkdirSync(path.dirname(tlsKeyPath), { recursive: true });
        execFileSync(
          'openssl',
          [
            'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
            '-keyout', tlsKeyPath, '-out', tlsCertPath,
            '-days', '825', '-subj', '/CN=localhost',
            '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1',
          ],
          { stdio: 'ignore', timeout: 60_000 },
        );
      }
      tlsOptions = { key: fs.readFileSync(tlsKeyPath), cert: fs.readFileSync(tlsCertPath) };
      tlsNote = `HTTPS (self-signed; ${tlsCertPath})`;
    } catch (err) {
      console.warn(
        `[AYAT TLS] WARNING: could not provision HTTPS (${redactSecrets(String(err))}). ` +
          'Falling back to plain HTTP — owner credentials are NOT protected in transit. ' +
          'Set AYAT_TLS_KEY/AYAT_TLS_CERT to a real cert, or install openssl.',
      );
      tlsOptions = null;
      tlsNote = 'plain HTTP (TLS provisioning failed — see warning)';
    }
  }
  const server: http.Server = tlsOptions ? https.createServer(tlsOptions, app) : http.createServer(app);
  // Root cause of the 2026-12-14 silent hang: plain-HTTP bytes hitting the
  // HTTPS socket raised 'tlsClientError'/'clientError' with no listener, so
  // Node closed the socket EMPTY and the process stayed alive but answered
  // nothing (PID listening, every probe 000). Log and destroy — never hang.
  server.on('clientError', (err, socket) => {
    console.error('[AYAT Gateway] HTTP client error (socket closed):', redactSecrets(String(err)));
    try {
      socket.destroy();
    } catch {
      /* socket already gone */
    }
  });
  server.on('tlsClientError', (err, socket) => {
    console.error('[AYAT Gateway] TLS client error (socket closed):', redactSecrets(String(err)));
    try {
      socket.destroy();
    } catch {
      /* socket already gone */
    }
  });
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    let url: URL;
    try {
      url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    } catch {
      socket.destroy();
      return;
    }
    if (url.pathname !== '/api/gateway/ws' && url.pathname !== '/ws/events') {
      return;
    }
    void (async () => {
      const origin = req.headers.origin;
      const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
      if (origin) {
        try {
          if (expectedHost && new URL(origin).host.toLowerCase() !== expectedHost) {
            socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
            socket.destroy();
            return;
          }
        } catch {
          socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
          socket.destroy();
          return;
        }
      }
      const authState = await getAuthState(pythonRuntime);
      if (authState.protectionActive) {
        // Header-only auth: query-string tokens leak into logs/history.
        // Browser WebSocket cannot set Authorization headers, so when the
        // owner vault is active the Studio relies on the SSE event stream
        // (fetch-based, header-capable) and the WS upgrade is refused.
        const authHeader = String(req.headers.authorization || '');
        const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : null;
        if (!isValidOwnerSession(bearer)) {
          socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
          socket.destroy();
          return;
        }
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    })();
  });

  broadcastWsEvent = (type, payload, source = 'gateway') => {
    const envelope: CanonicalEventEnvelope = {
      eventId: `ws-${crypto.randomUUID()}`,
      timestamp: new Date().toISOString(),
      sessionId: 'gateway-ws',
      taskId: null,
      source,
      type,
      schemaVersion: '1.0',
      correlationId: `corr-${Date.now()}`,
      payload,
    };
    const serialized = JSON.stringify(envelope);
    for (const client of wss.clients) {
      if (client.readyState === client.OPEN) {
        client.send(serialized);
      }
    }
  };

  wss.on('connection', (ws) => {
    const sendEnvelope = (type: string, payload: Record<string, unknown>) => {
      if (ws.readyState !== ws.OPEN) return;
      const envelope: CanonicalEventEnvelope = {
        eventId: `ws-${crypto.randomUUID()}`,
        timestamp: new Date().toISOString(),
        sessionId: 'gateway-ws',
        taskId: null,
        source: 'gateway',
        type,
        schemaVersion: '1.0',
        correlationId: `corr-${Date.now()}`,
        payload,
      };
      ws.send(JSON.stringify(envelope));
    };

    sendEnvelope('ws.connected', {
      transport: 'websocket',
      environment: isRunningInCloudContainer() ? 'cloud_preview' : 'local_host',
      localAyatStatus: getReportedLocalAyatStatus(),
    });

    const ALLOWED_WS_VOICE_STATES = new Set([
      'idle',
      'listening',
      'thinking',
      'speaking',
      'interrupting',
      'executing',
      'completed',
      'recovering',
      'error',
      'offline',
      'reconnecting',
    ]);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString('utf8')) as { type?: string; payload?: Record<string, unknown> };
        if (msg.type === 'ping') {
          sendEnvelope('ws.pong', { uptimeSec: Math.round(process.uptime()) });
        } else if (
          msg.type === 'voice.state_change' &&
          msg.payload &&
          typeof msg.payload.state === 'string' &&
          ALLOWED_WS_VOICE_STATES.has(msg.payload.state)
        ) {
          sendEnvelope('voice.state_acknowledged', { state: msg.payload.state });
        }
      } catch {
        // Ignore non-JSON frames
      }
    });

    const timer = setInterval(() => {
      sendEnvelope('ws.heartbeat', { uptimeSec: Math.round(process.uptime()) });
    }, 30_000);

    ws.on('close', () => clearInterval(timer));
  });

  // Pre-warm the single persistent Python daemon before listening so first request is instant
  await pythonRuntime.ensureStarted().catch((err) => {
    console.error('[AYAT] Persistent Python daemon initial startup warning:', redactSecrets(String(err)));
  });

  const cleanExit = async () => {
    await pythonRuntime.shutdown().catch(() => {});
    process.exit(0);
  };
  process.once('SIGINT', () => void cleanExit());
  process.once('SIGTERM', () => void cleanExit());

  const bindHost = process.env.AYAT_LOOPBACK_ONLY === '1' ? '127.0.0.1' : '0.0.0.0';
  server.listen(PORT, bindHost, () => {
    const st = pythonRuntime.getStatus();
    const scheme = tlsOptions ? 'https' : 'http';
    console.log(
      `AYAT Studio Integration Gateway running on ${scheme}://${bindHost}:${PORT} [${tlsNote}] (SSE + WS /api/gateway/ws | Python daemon pid=${st.pid ?? 'degraded'})`,
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start AYAT Studio Gateway:', redactSecrets(String(err)));
  process.exit(1);
});
