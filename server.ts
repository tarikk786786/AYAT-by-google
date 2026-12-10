import { GoogleGenAI } from '@google/genai';
import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PROVIDER_CATALOG } from './src/data/sampleStudioData.ts';
import {
  redactSecrets,
  selectProviderForCapability,
  validateVadSettings,
} from './src/lib/ayatClient.ts';
import type {
  CanonicalEventEnvelope,
  ProviderCategory,
  ProviderHealthCheckResponse,
  ProviderRegistryItem,
  VadSettings,
} from './src/types/ayat.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Simple in-memory rate limiter for gateway API routes (60 req/min per IP)
const rateBucket = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(ip: string, limit = 60, windowMs = 60_000): boolean {
  const now = Date.now();
  const entry = rateBucket.get(ip);
  if (!entry || now > entry.resetAt) {
    rateBucket.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= limit) return false;
  entry.count += 1;
  return true;
}

// Short-lived health check cache to avoid hammering provider rate limits
const healthCache = new Map<string, { expiresAt: number; result: ProviderHealthCheckResponse }>();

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

function buildRuntimeProviders(): ProviderRegistryItem[] {
  return DEFAULT_PROVIDER_CATALOG.map((item) => {
    if (item.localFirst) {
      return {
        ...item,
        configuredInEnv: false,
        health: 'local_runtime_only',
      };
    }
    const configured = Boolean(getEnvSecret(item));
    const cached = healthCache.get(item.id)?.result;
    return {
      ...item,
      configuredInEnv: configured,
      health: cached
        ? cached.health
        : configured
          ? 'untested'
          : 'not_configured',
      lastTestedAt: cached ? cached.checkedAt : item.lastTestedAt,
      lastLatencyMs: cached ? cached.latencyMs : item.lastLatencyMs,
      lastTestMessage: cached
        ? cached.message
        : configured
          ? `${item.envVarName} detected on server. Click Test to verify live connectivity.`
          : `${item.envVarName} not configured in server Secrets.`,
    };
  });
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
      message: `${provider.envVarName} is not configured in server environment Secrets.`,
      checkedAt,
    };
  }

  const start = Date.now();
  try {
    if (provider.id === 'gemini') {
      const ai = new GoogleGenAI({ apiKey: secret });
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: 'Reply with OK only.',
        config: { maxOutputTokens: 8 },
      });
      const latencyMs = Date.now() - start;
      const ok = Boolean(response.text);
      return {
        providerId: provider.id,
        ok,
        health: ok ? 'healthy' : 'degraded',
        latencyMs,
        statusCode: 200,
        message: ok
          ? `Live @google/genai check passed (${latencyMs}ms).`
          : 'Gemini responded with empty text payload.',
        checkedAt,
      };
    }

    let endpoint = '';
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': 'AYAT-Studio-Gateway/1.0',
    };

    switch (provider.id) {
      case 'groq':
        endpoint = 'https://api.groq.com/openai/v1/models';
        headers.Authorization = `Bearer ${secret}`;
        break;
      case 'openrouter':
        endpoint = 'https://openrouter.ai/api/v1/models';
        headers.Authorization = `Bearer ${secret}`;
        break;
      case 'deepseek':
        endpoint = 'https://api.deepseek.com/v1/models';
        headers.Authorization = `Bearer ${secret}`;
        break;
      case 'nvidia_nim':
        endpoint = 'https://integrate.api.nvidia.com/v1/models';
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
        endpoint = 'https://api.sarvam.ai/v1/models';
        headers['api-subscription-key'] = secret;
        break;
      case 'aimlapi':
        endpoint = 'https://api.aimlapi.com/v1/models';
        headers.Authorization = `Bearer ${secret}`;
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

    const res = await fetch(endpoint, {
      method: 'GET',
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(7000),
    });
    const latencyMs = Date.now() - start;

    if (!res.ok) {
      return {
        providerId: provider.id,
        ok: false,
        health: res.status === 401 || res.status === 403 ? 'unreachable' : 'degraded',
        latencyMs,
        statusCode: res.status,
        message: `Official endpoint returned HTTP ${res.status}. Verify key scope or quota.`,
        checkedAt,
      };
    }

    let modelCount: number | undefined;
    let identity: string | undefined;
    try {
      const json = (await res.json()) as Record<string, unknown>;
      if (Array.isArray(json.data)) modelCount = json.data.length;
      if (typeof json.login === 'string') identity = json.login;
      if (typeof json.name === 'string') identity = json.name;
      if (json.user && typeof (json.user as Record<string, unknown>).username === 'string') {
        identity = String((json.user as Record<string, unknown>).username);
      }
    } catch {
      // Non-JSON or truncated payload still counts as reachable HTTP 200
    }

    const detail =
      modelCount !== undefined
        ? `${modelCount} models discovered`
        : identity
          ? `Authenticated identity: ${identity}`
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
    return {
      providerId: provider.id,
      ok: false,
      health: 'unreachable',
      latencyMs,
      statusCode: null,
      message: redactSecrets(`Live probe failed: ${rawMsg}`),
      checkedAt,
    };
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline security headers (avoid X-Frame-Options because AI Studio embeds in iframe)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=()');
    next();
  });

  app.use(express.json({ limit: '128kb' }));

  // Rate limit all /api/* routes
  app.use('/api', (req, res, next) => {
    const ip = req.ip || 'local';
    if (!checkRateLimit(ip)) {
      res.status(429).json({ error: 'Rate limit exceeded. Retry shortly.' });
      return;
    }
    next();
  });

  // 1. Gateway Health
  app.get('/api/gateway/health', (_req, res) => {
    const providers = buildRuntimeProviders();
    const cloudProviders = providers.filter((p) => !p.localFirst);
    const configuredCount = cloudProviders.filter((p) => p.configuredInEnv).length;
    const inCloud = isRunningInCloudContainer();
    const localAyatUrl = process.env.AYAT_LOCAL_URL || 'http://127.0.0.1:8000';

    res.json({
      gatewayOk: true,
      runtimeEnvironment: inCloud ? 'cloud_preview' : 'local_host',
      localAyatUrl,
      localAyatReachable: false,
      configuredProviderCount: configuredCount,
      totalCloudProviders: cloudProviders.length,
      lastCheckedAt: new Date().toISOString(),
      notice: inCloud
        ? 'Cloud preview container cannot reach your local Windows 127.0.0.1 AYAT daemon directly. Run AYAT Studio locally for Mode A or pair an outbound HTTPS/WSS relay for Mode B.'
        : 'Running on local host. Probe local AYAT daemon at 127.0.0.1:8000 to establish Mode A.',
    });
  });

  // 2. Local / Paired Remote AYAT Runtime Probe (with strict SSRF & host validation)
  app.post('/api/gateway/probe', async (req, res) => {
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
      res.status(400).json({
        reachable: false,
        status: 'error',
        message: 'Malformed URL.',
        checkedAt,
      });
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
            'DISCONNECTED: Set AYAT_PAIRED_RELAY_URL in server environment before probing a paired remote relay.',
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
      const target = `${parsed.origin}/health`;
      const probeRes = await fetch(target, {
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
        status: 'connected',
        message: `Connected to AYAT runtime at ${parsed.origin}.`,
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

  // 3. Canonical SSE Event Stream (Gateway Heartbeats & Status)
  app.get('/api/gateway/events', (req, res) => {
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
      localAyatStatus: 'disconnected',
    });

    const interval = setInterval(() => {
      sendEvent('gateway.heartbeat', {
        uptimeSec: Math.round(process.uptime()),
        localAyatStatus: 'disconnected',
      });
    }, 25_000);

    req.on('close', () => {
      clearInterval(interval);
      res.end();
    });
  });

  // 4. Unified Provider Registry List (never exposes secrets)
  app.get('/api/providers', (_req, res) => {
    res.json({
      providers: buildRuntimeProviders(),
      checkedAt: new Date().toISOString(),
    });
  });

  // 5. Real Live Provider Health & Connectivity Test
  app.post('/api/providers/:id/test', async (req, res) => {
    const providerId = String(req.params.id || '').trim();
    const provider = DEFAULT_PROVIDER_CATALOG.find((p) => p.id === providerId);
    if (!provider) {
      res.status(404).json({ error: `Unknown provider "${providerId}".` });
      return;
    }

    const cached = healthCache.get(providerId);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.result);
      return;
    }

    const result = await runLiveProviderProbe(provider);
    healthCache.set(providerId, {
      expiresAt: Date.now() + 15_000,
      result,
    });
    res.json(result);
  });

  // 6. Capability-Based Route Preview
  app.post('/api/providers/route', (req, res) => {
    const { category, preferLocalFirst, optimizeCost, requireConfiguredCloud } = (req.body ?? {}) as {
      category?: ProviderCategory;
      preferLocalFirst?: boolean;
      optimizeCost?: boolean;
      requireConfiguredCloud?: boolean;
    };
    if (!category) {
      res.status(400).json({ error: 'Provide a capability category (llm, stt, tts, vad, vision, search, embeddings).' });
      return;
    }
    const providers = buildRuntimeProviders();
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

  // 7. Config Validator (Silero VAD + Spoken Language Contract)
  app.post('/api/gateway/validate-config', (req, res) => {
    const { vad } = (req.body ?? {}) as { vad?: VadSettings };
    if (!vad) {
      res.status(400).json({ valid: false, errors: ['Missing vad configuration object.'] });
      return;
    }
    const result = validateVadSettings(vad);
    res.status(result.valid ? 200 : 400).json(result);
  });

  // Vite middleware in dev / static dist in prod
  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AYAT Studio Integration Gateway running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AYAT Studio Gateway:', redactSecrets(String(err)));
  process.exit(1);
});
