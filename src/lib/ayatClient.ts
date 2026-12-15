import type {
  ApprovalRequest,
  AutonomyMode,
  CanonicalEventEnvelope,
  ControlPlaneStatusPayload,
  PairedDevice,
  ProviderCategory,
  ProviderHealthCheckResponse,
  ProviderRegistryItem,
  SpokenLanguage,
  VadSettings,
  VoiceState,
} from '../types/ayat.ts';

export const ALLOWED_SPOKEN_LANGUAGES: readonly SpokenLanguage[] = ['hinglish', 'urdu'] as const;

export const DEFAULT_VAD_SETTINGS: VadSettings = {
  engine: 'silero_vad',
  threshold: 0.5,
  minSpeechMs: 250,
  minSilenceMs: 700,
  maxSpeechS: 30.0,
  bargeInEnabled: true,
  wakeWordEnabled: false,
  wakeWordPhrase: 'Hey Ayat',
  spokenLanguage: 'hinglish',
  ttsProvider: 'piper_local',
  sttProvider: 'faster_whisper',
};

/**
 * Enforces the mandatory AYAT spoken-language contract:
 * Hinglish and Urdu are permitted for spoken output/input.
 */
export function validateSpokenLanguage(candidate: string): {
  valid: boolean;
  normalized?: SpokenLanguage;
  error?: string;
} {
  const clean = candidate.trim().toLowerCase();
  if (clean === 'hinglish' || clean === 'urdu') {
    return { valid: true, normalized: clean };
  }
  return {
    valid: false,
    error: `Spoken language "${candidate}" is blocked by AYAT policy. Use Hinglish or Urdu.`,
  };
}

/**
 * Canonical Voice State Machine supporting true barge-in:
 * IDLE -> LISTENING -> THINKING -> SPEAKING -> INTERRUPTING -> LISTENING
 */
const ALLOWED_VOICE_TRANSITIONS: Record<VoiceState, readonly VoiceState[]> = {
  idle: ['listening', 'thinking', 'executing', 'offline', 'reconnecting', 'error'],
  listening: ['thinking', 'idle', 'error', 'offline', 'reconnecting'],
  thinking: ['speaking', 'executing', 'listening', 'idle', 'error', 'recovering'],
  speaking: ['interrupting', 'completed', 'idle', 'listening', 'error'],
  interrupting: ['listening', 'idle', 'recovering', 'error'],
  executing: ['completed', 'speaking', 'thinking', 'recovering', 'error', 'idle'],
  completed: ['idle', 'listening'],
  recovering: ['idle', 'listening', 'offline', 'error'],
  error: ['recovering', 'idle', 'offline'],
  offline: ['reconnecting', 'idle'],
  reconnecting: ['idle', 'offline', 'error'],
};

export function transitionVoiceState(
  current: VoiceState,
  next: VoiceState,
): { ok: boolean; state: VoiceState; reason?: string } {
  if (current === next) {
    return { ok: true, state: next };
  }
  const allowed = ALLOWED_VOICE_TRANSITIONS[current];
  if (!allowed || !allowed.includes(next)) {
    return {
      ok: false,
      state: current,
      reason: `Invalid voice transition: ${current} -> ${next}`,
    };
  }
  return { ok: true, state: next };
}

/**
 * Redacts common secret token prefixes before any text enters logs, UI audit trails, or exports.
 */
const SECRET_PATTERNS: RegExp[] = [
  /\bAQ\.[A-Za-z0-9._-]{16,}\b/g,
  /\bAIza[0-9A-Za-z_-]{20,}\b/g,
  /\bsk-or-v1-[0-9a-fA-F]{16,}\b/g,
  /\bsk-[A-Za-z0-9_-]{16,}\b/g,
  /\bnvapi-[A-Za-z0-9_-]{16,}\b/g,
  /\bhf_[A-Za-z0-9]{12,}\b/g,
  /\bghp_[A-Za-z0-9]{16,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bgsk_[A-Za-z0-9]{16,}\b/g,
  /\bvcp_[A-Za-z0-9]{16,}\b/g,
  /\bBearer\s+[A-Za-z0-9._-]{16,}\b/gi,
];

export function redactSecrets(input: string): string {
  let sanitized = input;
  for (const pattern of SECRET_PATTERNS) {
    sanitized = sanitized.replace(pattern, '[REDACTED_SECRET]');
  }
  return sanitized;
}

/**
 * Deduplicates canonical event envelopes by eventId while preserving chronological order (newest first).
 */
export function mergeCanonicalEvents(
  existing: CanonicalEventEnvelope[],
  incoming: CanonicalEventEnvelope[],
  maxItems = 120,
): CanonicalEventEnvelope[] {
  const byId = new Map<string, CanonicalEventEnvelope>();
  for (const evt of [...existing, ...incoming]) {
    if (!evt.eventId) continue;
    byId.set(evt.eventId, evt);
  }
  return Array.from(byId.values())
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, maxItems);
}

/**
 * Validates whether an action requires an explicit user confirmation modal.
 */
const CONSEQUENTIAL_ACTIONS: ReadonlySet<ApprovalRequest['actionType']> = new Set([
  'send_message',
  'send_email',
  'delete_data',
  'desktop_control',
  'apply_update',
  'revoke_device',
  'emergency_lock',
  'expand_scope',
]);

export function requiresExplicitApproval(actionType: string): boolean {
  return CONSEQUENTIAL_ACTIONS.has(actionType as ApprovalRequest['actionType']);
}

const COST_RANK: Record<ProviderRegistryItem['costTier'], number> = {
  local_free: 0,
  free_tier: 1,
  limited_free: 2,
  paid: 3,
};

/**
 * Capability-Based Automatic Provider Router:
 * Selects the highest-priority enabled, non-deferred provider for a capability,
 * preferring local-first / free-tier when optimizeCost is enabled, and producing
 * an ordered failover chain excluding unreachable/unconfigured cloud providers when strict.
 */
export function selectProviderForCapability(
  providers: ProviderRegistryItem[],
  category: ProviderCategory,
  options: {
    preferLocalFirst?: boolean;
    optimizeCost?: boolean;
    requireConfiguredCloud?: boolean;
  } = {},
): {
  primary: ProviderRegistryItem | null;
  fallbacks: ProviderRegistryItem[];
  rationale: string;
} {
  const {
    preferLocalFirst = true,
    optimizeCost = true,
    requireConfiguredCloud = false,
  } = options;

  const eligible = providers.filter((p) => {
    if (!p.enabled) return false;
    if (p.selectionStatus === 'deferred') return false;
    if (!p.categories.includes(category)) return false;
    if (p.health === 'unreachable') return false;
    if (requireConfiguredCloud && !p.localFirst && !p.configuredInEnv) return false;
    return true;
  });

  const sorted = [...eligible].sort((a, b) => {
    if (preferLocalFirst && a.localFirst !== b.localFirst) {
      return a.localFirst ? -1 : 1;
    }
    if (optimizeCost && COST_RANK[a.costTier] !== COST_RANK[b.costTier]) {
      return COST_RANK[a.costTier] - COST_RANK[b.costTier];
    }
    return a.priority - b.priority;
  });

  if (sorted.length === 0) {
    return {
      primary: null,
      fallbacks: [],
      rationale: `No eligible provider available for capability "${category}".`,
    };
  }

  const [primary, ...fallbacks] = sorted;
  return {
    primary,
    fallbacks,
    rationale: `Selected ${primary.name} (${primary.costTier}, priority ${primary.priority}) with ${fallbacks.length} fallback(s).`,
  };
}

export function validateVadSettings(settings: VadSettings): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (settings.threshold < 0.1 || settings.threshold > 0.95) {
    errors.push('Silero VAD threshold must be between 0.10 and 0.95.');
  }
  if (settings.minSpeechMs < 50 || settings.minSpeechMs > 2000) {
    errors.push('Minimum speech window must be between 50ms and 2000ms.');
  }
  if (settings.minSilenceMs < 150 || settings.minSilenceMs > 5000) {
    errors.push('Minimum silence window must be between 150ms and 5000ms.');
  }
  if (settings.maxSpeechS < 3 || settings.maxSpeechS > 120) {
    errors.push('Max speech duration must be between 3s and 120s.');
  }
  const langCheck = validateSpokenLanguage(settings.spokenLanguage);
  if (!langCheck.valid && langCheck.error) {
    errors.push(langCheck.error);
  }
  return { valid: errors.length === 0, errors };
}

// =========================================================================
// Memory-Only Owner Session Token & Auth-Aware Fetch Wrapper
// =========================================================================

let inMemoryOwnerToken: string | null = null;
const authRequiredListeners = new Set<() => void>();
const authTokenListeners = new Set<(token: string | null) => void>();

export function getOwnerSessionToken(): string | null {
  return inMemoryOwnerToken;
}

export function setOwnerSessionToken(token: string | null): void {
  inMemoryOwnerToken = token ? token.trim() || null : null;
  for (const cb of authTokenListeners) {
    try {
      cb(inMemoryOwnerToken);
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function onOwnerAuthRequired(listener: () => void): () => void {
  authRequiredListeners.add(listener);
  return () => authRequiredListeners.delete(listener);
}

export function onOwnerTokenChange(listener: (token: string | null) => void): () => void {
  authTokenListeners.add(listener);
  return () => authTokenListeners.delete(listener);
}

function ownerAuthHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getOwnerSessionToken();
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

let activeConnectionContext: {
  mode: import('../types/ayat.ts').ConnectionMode;
  status: import('../types/ayat.ts').ConnectionStatus;
  localUrl: string;
  pairedUrl: string;
} = {
  mode: 'preview',
  status: 'disconnected',
  localUrl: 'http://127.0.0.1:8000',
  pairedUrl: '',
};

export function setActiveConnectionContext(
  next: Partial<typeof activeConnectionContext>,
): typeof activeConnectionContext {
  activeConnectionContext = { ...activeConnectionContext, ...next };
  return activeConnectionContext;
}

export function getActiveConnectionContext(): typeof activeConnectionContext {
  return { ...activeConnectionContext };
}

export function assertActionAllowedForMode(
  ctx: Pick<typeof activeConnectionContext, 'mode' | 'pairedUrl'> = activeConnectionContext,
): { ok: boolean; reason?: string } {
  if (ctx.mode === 'preview') {
    return {
      ok: false,
      reason: 'Preview mode is read-only — connect to Local or Paired AYAT runtime before sending actions.',
    };
  }
  if (ctx.mode === 'paired_remote' && !ctx.pairedUrl.trim()) {
    return {
      ok: false,
      reason: 'Paired remote mode requires a configured paired runtime URL.',
    };
  }
  return { ok: true };
}

async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const method = (init.method || 'GET').toUpperCase();
  const isActionPath =
    method !== 'GET' &&
    !input.startsWith('/api/gateway/probe') &&
    !input.startsWith('/api/auth/');
  if (isActionPath) {
    const guard = assertActionAllowedForMode();
    if (!guard.ok && activeConnectionContext.status !== 'connected') {
      throw new Error(guard.reason);
    }
  }
  const mergedHeaders = ownerAuthHeaders({
    ...(init.headers as Record<string, string> | undefined),
    'X-AYAT-Connection-Mode': activeConnectionContext.mode,
    ...(activeConnectionContext.mode === 'paired_remote' && activeConnectionContext.pairedUrl
      ? { 'X-AYAT-Target-Host': activeConnectionContext.pairedUrl }
      : {}),
  });
  const res = await fetch(input, { ...init, headers: mergedHeaders });
  if (res.status === 401) {
    for (const cb of authRequiredListeners) {
      try {
        cb();
      } catch {
        // Ignore subscriber errors
      }
    }
  }
  return res;
}

export function getAuthenticatedWsUrl(path: string): string {
  // No query-string token: tokens in URLs leak into logs and history.
  // Browser WebSocket cannot send an Authorization header, so when the
  // owner vault is active the gateway refuses the WS upgrade and the
  // Studio falls back to the header-authenticated fetch SSE stream.
  const proto = typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = typeof window !== 'undefined' ? window.location.host : '127.0.0.1:3000';
  return `${proto}//${host}${path.startsWith('/') ? path : `/${path}`}`;
}

export function getAuthenticatedSseUrl(path: string): string {
  return path.startsWith('/') ? path : `/${path}`;
}

export interface FetchSseHandle {
  abort: () => void;
  done: Promise<void>;
}

/**
 * Fetch-based SSE: sends the owner Bearer token as a header (EventSource
 * cannot). Parses `data:` frames and dispatches each payload to onEvent.
 * onError fires on transport failure so callers can show honest state.
 */
export function streamSseEvents(
  path: string,
  onEvent: (data: string) => void,
  onError?: (err: Error) => void,
): FetchSseHandle {
  const controller = new AbortController();
  const done = (async () => {
    try {
      const headers: Record<string, string> = { Accept: 'text/event-stream' };
      const token = getOwnerSessionToken();
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(getAuthenticatedSseUrl(path), {
        headers,
        signal: controller.signal,
        credentials: 'same-origin',
      });
      if (!res.ok || !res.body) {
        throw new Error(`SSE stream failed (${res.status})`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { value, done: streamDone } = await reader.read();
        if (streamDone) throw new Error('Event stream closed');
        buffer += decoder.decode(value, { stream: true });
        let idx = buffer.indexOf('\n\n');
        while (idx >= 0) {
          const frame = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          const dataLines = frame
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim());
          if (dataLines.length > 0) onEvent(dataLines.join('\n'));
          idx = buffer.indexOf('\n\n');
        }
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        onError?.(err instanceof Error ? err : new Error(String(err)));
      }
    }
  })();
  return { abort: () => controller.abort(), done };
}

/**
 * Typed HTTP Client for AYAT Integration Gateway (/api/gateway/* and /api/providers/*)
 */
export interface GatewayHealthPayload {
  gatewayOk: boolean;
  runtimeEnvironment: 'cloud_preview' | 'local_host';
  localAyatUrl: string;
  localAyatReachable: boolean;
  embeddedPythonDaemonHealthy?: boolean;
  configuredProviderCount: number;
  totalCloudProviders: number;
  lastCheckedAt: string;
  notice: string;
}

export async function fetchGatewayHealth(): Promise<GatewayHealthPayload> {
  const res = await apiFetch('/api/gateway/health');
  if (!res.ok) {
    throw new Error(`Gateway health check failed (${res.status})`);
  }
  return res.json();
}

export async function probeAyatRuntime(url: string, mode: 'local' | 'paired_remote'): Promise<{
  reachable: boolean;
  authenticated?: boolean;
  status: 'connected' | 'disconnected' | 'error';
  message: string;
  checkedAt: string;
}> {
  const res = await apiFetch('/api/gateway/probe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, mode }),
  });
  const probe = (await res.json()) as {
    reachable: boolean;
    status: 'connected' | 'disconnected' | 'error';
    message: string;
    checkedAt: string;
  };
  if (!probe.reachable) {
    return { ...probe, authenticated: false, status: probe.status === 'error' ? 'error' : 'disconnected' };
  }
  // Probe alone establishes reachability; confirm authenticated AYAT capability handshake.
  try {
    const capRes = await apiFetch('/api/runtime/capabilities');
    if (capRes.status === 401 || capRes.status === 403 || !capRes.ok) {
      return {
        ...probe,
        authenticated: false,
        status: 'disconnected',
        message: 'Host is reachable, but AYAT capability handshake requires owner authentication.',
      };
    }
    const caps = (await capRes.json()) as { ok?: boolean };
    if (!caps.ok) {
      return {
        ...probe,
        authenticated: false,
        status: 'disconnected',
        message: 'Host reachable, capability handshake did not confirm AYAT authority.',
      };
    }
    return { ...probe, authenticated: true, status: 'connected' };
  } catch {
    return {
      ...probe,
      authenticated: false,
      status: 'disconnected',
      message: 'Host reachable, capability handshake failed.',
    };
  }
}

export async function fetchServerProviders(): Promise<{
  providers: ProviderRegistryItem[];
  checkedAt: string;
}> {
  const res = await apiFetch('/api/providers');
  if (!res.ok) {
    throw new Error(`Failed to fetch provider registry (${res.status})`);
  }
  return res.json();
}

export async function testServerProvider(
  providerId: string,
  force = false,
): Promise<ProviderHealthCheckResponse> {
  const res = await apiFetch(`/api/providers/${encodeURIComponent(providerId)}/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ force }),
  });
  return res.json();
}

export async function verifyAllServerProviders(): Promise<{
  results: ProviderHealthCheckResponse[];
  providers: ProviderRegistryItem[];
  verifiedAt: string;
}> {
  const res = await apiFetch('/api/providers/verify-all', { method: 'POST' });
  if (!res.ok) throw new Error(`Verify-all failed (${res.status})`);
  return res.json();
}

export async function resetProviderCircuit(providerId: string): Promise<{ ok: boolean }> {
  const res = await apiFetch(`/api/providers/${encodeURIComponent(providerId)}/reset-circuit`, {
    method: 'POST',
  });
  return res.json();
}

export async function fetchRuntimeConfig(): Promise<{
  config: import('./providerEngine.ts').DynamicAppConfig;
  variables: import('./providerEngine.ts').EnvVariableReportRow[];
  checkedAt: string;
}> {
  const res = await apiFetch('/api/config/runtime');
  if (!res.ok) throw new Error(`Failed to fetch runtime config (${res.status})`);
  return res.json();
}

export async function runBoundedInference(payload: {
  prompt: string;
  task: import('./providerEngine.ts').RoutingTaskType;
  manualProviderId?: string | null;
  preserveDefault?: boolean;
  language?: SpokenLanguage;
  maxTokens?: number;
}): Promise<{
  ok: boolean;
  providerId?: string;
  providerName?: string;
  model?: string;
  output?: string;
  latencyMs?: number;
  estimatedTokens?: number;
  failoverUsed?: boolean;
  attempts?: { providerId: string; ok: boolean; latencyMs: number; error?: string }[];
  rationale?: string;
  error?: string;
}> {
  const res = await apiFetch('/api/providers/infer', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function fetchGitHubSummary(repo = 'tarikk786786/ayat'): Promise<{
  configured: boolean;
  ok: boolean;
  login?: string;
  repoFullName?: string;
  repoAccessible?: boolean;
  defaultBranch?: string | null;
  branches?: string[];
  commits?: { sha: string; message: string; date: string | null }[];
  openPulls?: { number: number; title: string; state: string; url: string }[];
  message?: string;
  checkedAt?: string;
}> {
  const res = await apiFetch(`/api/integrations/github/summary?repo=${encodeURIComponent(repo)}`);
  return res.json();
}

export async function fetchVercelSummary(): Promise<{
  configured: boolean;
  ok: boolean;
  username?: string;
  projects?: { id: string; name: string; framework: string }[];
  deployments?: { id: string; name: string; state: string; url: string | null; createdAt: string | null }[];
  readOnlyPolicy?: string;
  message?: string;
  checkedAt?: string;
}> {
  const res = await apiFetch('/api/integrations/vercel/summary');
  return res.json();
}

// =========================================================================
// Live Full-Stack Python SQLite FTS5 & Streaming Chat Client Helpers
// =========================================================================

export async function fetchRuntimeCapabilities(): Promise<{
  ok: boolean;
  checkedAt: string;
  capabilities: import('../types/ayat.ts').RuntimeCapabilityItem[];
}> {
  const res = await apiFetch('/api/runtime/capabilities');
  if (!res.ok) throw new Error(`Capabilities check failed (${res.status})`);
  return res.json();
}

export async function fetchSystemMetrics(): Promise<import('../types/ayat.ts').SystemMetricsSnapshot> {
  const res = await apiFetch('/api/system/metrics');
  if (!res.ok) throw new Error(`System metrics failed (${res.status})`);
  return res.json();
}

export async function fetchConversationHistory(sessionId = 'primary'): Promise<{
  ok: boolean;
  messages: import('../types/ayat.ts').ChatMessage[];
}> {
  const res = await apiFetch(`/api/conversation/history?sessionId=${encodeURIComponent(sessionId)}`);
  return res.json();
}

export async function clearConversationHistory(sessionId = 'primary'): Promise<{ ok: boolean }> {
  const res = await apiFetch('/api/conversation/clear', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId }),
  });
  return res.json();
}

export async function streamChatMessage(
  payload: {
    message: string;
    language: import('../types/ayat.ts').WrittenLanguage;
    sessionId?: string;
    manualProviderId?: string | null;
  },
  callbacks: {
    onMeta?: (meta: { intent: string; memoryRefs: string[]; userMessage?: import('../types/ayat.ts').ChatMessage }) => void;
    onDelta?: (delta: { text: string; providerId: string; model: string }) => void;
    onDone?: (done: {
      assistantMessage: import('../types/ayat.ts').ChatMessage;
      providerId: string;
      providerName: string;
      model: string;
      latencyMs: number;
      memoryRefs: string[];
      languagePolicy?: { ok?: boolean; corrected?: boolean; reason?: string };
    }) => void;
    onError?: (error: string) => void;
    onCancelled?: () => void;
    onInterrupted?: (reason: string) => void;
  },
  signal?: AbortSignal,
): Promise<void> {
  try {
    const res = await apiFetch('/api/chat/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });

    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => `HTTP ${res.status}`);
      callbacks.onError?.(errText || `Stream failed (${res.status})`);
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let terminal = false;

    const consumeBlocks = (chunk: string) => {
      buffer += chunk;
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? '';
      for (const block of blocks) {
        const lines = block.split(/\r?\n/);
        let eventName = 'message';
        const data: string[] = [];
        for (const line of lines) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
        }
        if (data.length === 0) continue;
        let parsed;
        try {
          parsed = JSON.parse(data.join('\n'));
        } catch {
          continue;
        }
        if (!parsed || typeof parsed !== 'object') continue;
        if (eventName === 'meta') callbacks.onMeta?.(parsed);
        else if (eventName === 'delta') callbacks.onDelta?.(parsed);
        else if (eventName === 'done' && parsed.assistantMessage) {
          terminal = true;
          callbacks.onDone?.(parsed);
          return;
        } else if (eventName === 'error') {
          terminal = true;
          callbacks.onError?.(parsed.error || 'Stream error');
          return;
        }
      }
    };

    try {
      while (!terminal) {
        let chunk: ReadableStreamReadResult<Uint8Array>;
        try {
          chunk = await reader.read();
        } catch (err) {
          if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) throw err;
          callbacks.onError?.('Connection lost before the reply was complete.');
          return;
        }
        if (chunk.done) {
          consumeBlocks(decoder.decode());
          if (!terminal) {
            if (signal?.aborted) callbacks.onCancelled?.();
            else if (callbacks.onInterrupted) callbacks.onInterrupted('Response stream closed before completion');
            else callbacks.onError?.('Connection closed before the reply was complete.');
          }
          return;
        }
        consumeBlocks(decoder.decode(chunk.value, { stream: true }));
      }
    } finally {
      void reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  } catch (err) {
    if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      callbacks.onCancelled?.();
      return;
    }
    throw err;
  }
}

export async function fetchMemories(query = ''): Promise<{
  ok: boolean;
  records: import('../types/ayat.ts').MemoryRecord[];
}> {
  const url = query.trim() ? `/api/memory?q=${encodeURIComponent(query.trim())}` : '/api/memory';
  const res = await apiFetch(url);
  return res.json();
}

export async function storeMemoryRecord(payload: {
  category: import('../types/ayat.ts').MemoryRecord['category'];
  summary: string;
  provenance?: string;
}): Promise<{ ok: boolean; record?: import('../types/ayat.ts').MemoryRecord; error?: string }> {
  const res = await apiFetch('/api/memory/store', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function updateMemoryRecord(
  id: string,
  summary: string,
): Promise<{ ok: boolean; record?: import('../types/ayat.ts').MemoryRecord; error?: string }> {
  const res = await apiFetch(`/api/memory/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ summary }),
  });
  return res.json();
}

export async function deleteMemoryRecord(id: string): Promise<{ ok: boolean; deleted?: boolean }> {
  const res = await apiFetch(`/api/memory/${encodeURIComponent(id)}`, { method: 'DELETE' });
  return res.json();
}

export async function exportMemoriesJson(): Promise<{ ok: boolean; export?: Record<string, unknown> }> {
  const res = await apiFetch('/api/memory/export');
  return res.json();
}

export async function fetchTasks(): Promise<{ ok: boolean; tasks: import('../types/ayat.ts').TaskRecord[] }> {
  const res = await apiFetch('/api/tasks');
  return res.json();
}

export async function createTaskRecord(payload: {
  title: string;
  objective: string;
  assignedAgent?: string;
}): Promise<{ ok: boolean; task?: import('../types/ayat.ts').TaskRecord; error?: string }> {
  const res = await apiFetch('/api/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function transitionTaskRecord(
  id: string,
  action: 'pause' | 'resume' | 'cancel',
): Promise<{ ok: boolean; task?: import('../types/ayat.ts').TaskRecord }> {
  const res = await apiFetch(`/api/tasks/${encodeURIComponent(id)}/${action}`, { method: 'POST' });
  return res.json();
}

export async function fetchSchedules(): Promise<{
  ok: boolean;
  schedules: import('../types/ayat.ts').ScheduleRecord[];
}> {
  const res = await apiFetch('/api/schedules');
  return res.json();
}

export async function fetchScheduleLastRun(id: string, signal?: AbortSignal): Promise<{
  ok: boolean;
  error?: string;
  run?: import('../types/ayat.ts').ScheduleRunReport | null;
}> {
  const res = await apiFetch(`/api/schedules/${encodeURIComponent(id)}/last-run`, { signal });
  return res.json();
}

export async function createScheduleRecord(payload: import('../types/ayat.ts').ScheduleDraft): Promise<{ ok: boolean; schedule?: import('../types/ayat.ts').ScheduleRecord; error?: string }> {
  const res = await apiFetch('/api/schedules', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function toggleScheduleRecord(id: string): Promise<{ ok: boolean; enabled?: boolean; error?: string }> {
  const res = await apiFetch(`/api/schedules/${encodeURIComponent(id)}/toggle`, { method: 'POST' });
  return res.json();
}

export async function deleteScheduleRecord(id: string): Promise<{ ok: boolean }> {
  const res = await apiFetch(`/api/schedules/${encodeURIComponent(id)}`, { method: 'DELETE' });
  return res.json();
}

export async function fetchRuntimeTools(): Promise<{
  ok: boolean;
  tools: { name: string; description: string; riskTier: string; enabled: boolean }[];
}> {
  const res = await apiFetch('/api/tools');
  return res.json();
}

export async function executeRuntimeTool(
  name: string,
  args: Record<string, unknown> = {},
): Promise<{ ok: boolean; status?: string; result?: unknown; error?: string }> {
  const res = await apiFetch(`/api/tools/${encodeURIComponent(name)}/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ arguments: args }),
  });
  return res.json();
}

export async function fetchMcpServers(): Promise<{
  ok: boolean;
  servers: import('../types/ayat.ts').McpServerRecord[];
}> {
  const res = await apiFetch('/api/mcp/servers');
  return res.json();
}

export async function connectMcpServer(payload: {
  name: string;
  transport: 'mcp_stdio' | 'mcp_http';
  endpoint: string;
  capabilities?: string[];
}): Promise<{ ok: boolean; server?: import('../types/ayat.ts').McpServerRecord; error?: string }> {
  const res = await apiFetch('/api/mcp/servers/connect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function disconnectMcpServer(id: string): Promise<{ ok: boolean }> {
  const res = await apiFetch('/api/mcp/servers/disconnect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id }),
  });
  return res.json();
}

export async function fetchBackups(): Promise<{
  ok: boolean;
  snapshots: import('../types/ayat.ts').BackupSnapshot[];
}> {
  const res = await apiFetch('/api/backups');
  return res.json();
}

export async function createLiveBackup(): Promise<{
  ok: boolean;
  snapshot?: import('../types/ayat.ts').BackupSnapshot;
  error?: string;
}> {
  const res = await apiFetch('/api/backups/create', { method: 'POST' });
  return res.json();
}

export async function verifyLiveBackup(id: string): Promise<{
  ok: boolean;
  integrityCheck?: string;
  sha256Match?: boolean;
  error?: string;
}> {
  const res = await apiFetch(`/api/backups/${encodeURIComponent(id)}/verify`, { method: 'POST' });
  return res.json();
}

export async function fetchAuditEvents(limit = 120): Promise<{
  ok: boolean;
  events: CanonicalEventEnvelope[];
}> {
  const res = await apiFetch(`/api/audit?limit=${limit}`);
  return res.json();
}

export async function triggerVoiceBargeIn(reason = 'studio_barge_in_trigger'): Promise<{
  ok: boolean;
  result?: {
    interrupted?: boolean;
    status?: string;
    flushedChunks: number;
    ttsCancelled: boolean;
    state: string;
    simulated?: boolean;
  };
}> {
  const res = await apiFetch('/api/voice/interrupt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason }),
  });
  return res.json();
}

export async function fetchLiveIntegrations(): Promise<{
  ok: boolean;
  connectors: import('../types/ayat.ts').IntegrationConnector[];
}> {
  const res = await apiFetch('/api/integrations');
  return res.json();
}

export async function selectPreferredProvider(providerId: string): Promise<{ ok: boolean; providerId?: string }> {
  const res = await apiFetch(`/api/providers/${encodeURIComponent(providerId)}/select`, { method: 'POST' });
  return res.json();
}

export interface CompanionProfilePreset {
  id: string;
  label: string;
  description: string;
  mood: string;
  warmth: number;
  confidence: number;
  humor: number;
  formality: number;
  expressiveness: number;
  proactivity: number;
  affection: number;
  sensibility: number;
  responseLength: 'concise' | 'balanced' | 'detailed';
  voiceStyle: string;
  speakingSpeed: number;
  initiative: 'reactive' | 'balanced' | 'proactive';
}

export interface CompanionStateData {
  profileId: string;
  mood: string;
  warmth: number;
  confidence: number;
  humor: number;
  formality: number;
  expressiveness: number;
  proactivity: number;
  affection: number;
  sensibility: number;
  responseLength: string;
  voiceStyle: string;
  speakingSpeed: number;
  initiative: string;
  activeActivity: string;
  interruptionState: string;
  quietHoursStart: string;
  quietHoursEnd: string;
  lastGreetingAt: string | null;
  lastGreetingSlot: string | null;
  lastSocialIntent: string;
  lastInteractionAt: string | null;
}

export async function fetchCompanionProfiles(): Promise<{
  ok: boolean;
  emotions: string[];
  profiles: CompanionProfilePreset[];
}> {
  const res = await apiFetch('/api/companion/profiles');
  return res.json();
}

export async function fetchCompanionState(): Promise<{
  ok: boolean;
  companion?: CompanionStateData;
  error?: string;
}> {
  const res = await apiFetch('/api/companion');
  return res.json();
}

export async function updateCompanionState(
  patch: Record<string, unknown>,
): Promise<{ ok: boolean; companion?: CompanionStateData; error?: string }> {
  const res = await apiFetch('/api/companion', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  return res.json();
}

export async function triggerCompanionGreeting(payload: {
  language?: SpokenLanguage;
  force?: boolean;
} = {}): Promise<{
  ok: boolean;
  suppressed?: boolean;
  reason?: string;
  slot?: string;
  returningUser?: boolean;
  language?: string;
  greeting?: string;
  deliveredAt?: string;
  companion?: CompanionStateData;
  error?: string;
}> {
  const res = await apiFetch('/api/companion/greeting', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export interface ResearchDiscoveryRecord {
  id: string;
  title: string;
  category: string;
  sourceUrl: string;
  score: number;
  license: string;
  costPolicy: string;
  summary: string;
  benchmarkNote: string;
  decision: 'pending' | 'approved_for_review' | 'deferred' | 'rejected';
  topic: string;
  createdAt: string;
  updatedAt: string;
}

export async function fetchResearchDiscoveries(limit = 30): Promise<{
  ok: boolean;
  discoveries: ResearchDiscoveryRecord[];
  error?: string;
}> {
  const res = await apiFetch(`/api/research/discoveries?limit=${limit}`);
  return res.json();
}

export async function runResearchDiscovery(topic = 'silero vad piper tts fast mcp python'): Promise<{
  ok: boolean;
  status?: string;
  discoveredCount?: number;
  warnings?: string[];
  discoveries?: ResearchDiscoveryRecord[];
  error?: string;
}> {
  const res = await apiFetch('/api/research/discover', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic }),
  });
  return res.json();
}

export async function decideResearchDiscovery(
  id: string,
  decision: 'approved_for_review' | 'deferred' | 'rejected',
): Promise<{ ok: boolean; id?: string; decision?: string; error?: string }> {
  const res = await apiFetch(`/api/research/${encodeURIComponent(id)}/decide`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision }),
  });
  return res.json();
}

export async function synthesizeSarvamTts(
  text: string,
  language: SpokenLanguage = 'hinglish',
): Promise<{
  ok: boolean;
  providerId?: string;
  language?: string;
  latencyMs?: number;
  audioBase64?: string | null;
  error?: string;
}> {
  const res = await apiFetch('/api/speech/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, language }),
  });
  return res.json();
}

export interface LocalSpeechResult {
  ok: boolean;
  status?: string;
  provider?: string;
  language?: SpokenLanguage;
  recognitionLanguage?: string;
  transcript?: string;
  audioBase64?: string;
  mimeType?: string;
  audioBytes?: number;
  textCharacters?: number;
  error?: string;
}

export async function transcribeLocalSpeech(
  audio: Blob,
  language: SpokenLanguage = 'hinglish',
  signal?: AbortSignal,
): Promise<LocalSpeechResult> {
  if (!audio.size) {
    return { ok: false, status: 'invalid_audio', error: 'The microphone recording was empty.' };
  }
  const mimeType = audio.type.split(';', 1)[0] || 'audio/webm';
  const res = await apiFetch(
    `/api/voice/transcribe?language=${encodeURIComponent(language)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': mimeType },
      body: audio,
      signal,
    },
  );
  const result = (await res.json()) as LocalSpeechResult;
  if (!res.ok && !result.error) {
    return { ...result, ok: false, error: `Local transcription failed (HTTP ${res.status}).` };
  }
  return result;
}

export async function synthesizeLocalSpeech(
  text: string,
  language: SpokenLanguage = 'hinglish',
): Promise<LocalSpeechResult> {
  const res = await apiFetch('/api/voice/synthesize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, language }),
  });
  const result = (await res.json()) as LocalSpeechResult;
  if (!res.ok && !result.error) {
    return { ...result, ok: false, error: `Local synthesis failed (HTTP ${res.status}).` };
  }
  return result;
}

export async function validateGatewayConfig(vad: VadSettings): Promise<{
  valid: boolean;
  errors: string[];
}> {
  const res = await apiFetch('/api/gateway/validate-config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ vad }),
  });
  return res.json();
}

export async function verifyUtf8RoundTrip(
  text: string,
  lang: string,
): Promise<{
  ok: boolean;
  text?: string;
  byteLength?: number;
  charLength?: number;
  preservedZwnj?: boolean;
  error?: string;
}> {
  const res = await apiFetch('/api/text/echo-utf8', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, lang }),
  });
  return res.json();
}

export async function probeMcpServer(id: string): Promise<{
  ok: boolean;
  status?: string;
  discoveredTools?: string[];
  error?: string;
}> {
  const res = await apiFetch(`/api/mcp/servers/${encodeURIComponent(id)}/probe`, { method: 'POST' });
  return res.json();
}

export async function triggerComputerEmergencyStop(): Promise<{ ok: boolean; emergencyStopped?: boolean }> {
  const res = await apiFetch('/api/computer/emergency-stop', { method: 'POST' });
  return res.json();
}

export async function fetchSystemHealth(): Promise<import('../types/ayat.ts').SystemHealthPayload> {
  const res = await apiFetch('/api/health');
  if (!res.ok) throw new Error(`Health check failed (${res.status})`);
  return res.json();
}

export async function fetchWorkerStatus(): Promise<import('../types/ayat.ts').WorkerStatusPayload> {
  const res = await apiFetch('/api/worker/status');
  return res.json();
}

export async function runWorkerOnce(): Promise<{
  ok: boolean;
  processed?: number;
  worker?: import('../types/ayat.ts').WorkerStatusPayload['worker'];
  error?: string;
}> {
  const res = await apiFetch('/api/worker/run-once', { method: 'POST' });
  return res.json();
}

export async function fetchToolHistory(limit = 30): Promise<{
  ok: boolean;
  history: import('../types/ayat.ts').ToolExecutionHistoryItem[];
}> {
  const res = await apiFetch(`/api/tools/history?limit=${limit}`);
  return res.json();
}

export async function fetchVoiceStatus(): Promise<import('../types/ayat.ts').VoiceStatusPayload> {
  const res = await apiFetch('/api/voice/status');
  return res.json();
}

export async function fetchComputerDiagnostics(): Promise<import('../types/ayat.ts').ComputerDiagnosticsPayload> {
  const res = await apiFetch('/api/computer/diagnostics');
  return res.json();
}

export async function resumeComputerControl(): Promise<{
  ok: boolean;
  emergencyStopped?: boolean;
  error?: string;
}> {
  const res = await apiFetch('/api/computer/resume', { method: 'POST' });
  return res.json();
}

export interface ComputerControlDiagnosticsPayload {
  ok: boolean;
  computerControl?: {
    platform: string;
    windowsHost: boolean;
    emergencyStopped: boolean;
    libraries?: { pywinauto: boolean; playwright: boolean; pyautogui: boolean };
    status: string;
    historyCount: number;
  };
}

export async function fetchComputerControlDiagnostics(): Promise<ComputerControlDiagnosticsPayload> {
  const res = await apiFetch('/api/computer_control/diagnostics');
  return res.json();
}

export interface ComputerControlListWindowsPayload {
  ok?: boolean;
  windows?: { id: string; appName: string; title: string; displayId: string; state: string; pid: number }[];
  count?: number;
  error?: string;
}

export async function listComputerControlWindows(): Promise<ComputerControlListWindowsPayload> {
  const res = await apiFetch('/api/computer_control/list_windows', { method: 'POST' });
  return res.json();
}

export interface ComputerControlExecutePayload {
  actionId: string;
  targetSurface: string;
  operation: string;
  parameters?: Record<string, unknown>;
  approvalToken?: string;
}

export async function executeComputerControlAction(
  payload: ComputerControlExecutePayload,
): Promise<{ ok?: boolean; status?: string; error?: string; [key: string]: unknown }> {
  const res = await apiFetch('/api/computer_control/execute', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export interface SearchWebPayload {
  query: string;
}

export interface SearchWebResult {
  ok?: boolean;
  query?: string;
  results?: unknown[];
  count?: number;
  error?: string;
}

export async function searchWeb(payload: SearchWebPayload): Promise<SearchWebResult> {
  const res = await apiFetch('/api/research/search_web', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function fetchAuthStatus(): Promise<import('../types/ayat.ts').OwnerAuthStatusPayload> {
  const res = await apiFetch('/api/auth/status');
  return res.json();
}

export async function claimOwnerPasscode(passcode: string): Promise<{
  ok: boolean;
  token?: string;
  expiresAt?: string;
  error?: string;
}> {
  const res = await apiFetch('/api/auth/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  const data = await res.json();
  if (data.ok && data.token) setOwnerSessionToken(data.token);
  return data;
}

export async function loginOwnerPasscode(passcode: string): Promise<{
  ok: boolean;
  token?: string;
  expiresAt?: string;
  error?: string;
}> {
  const res = await apiFetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
  const data = await res.json();
  if (data.ok && data.token) setOwnerSessionToken(data.token);
  return data;
}

export async function logoutOwnerSession(): Promise<{ ok: boolean }> {
  const res = await apiFetch('/api/auth/logout', { method: 'POST' });
  setOwnerSessionToken(null);
  return res.json();
}

export async function fetchApprovals(): Promise<{
  ok: boolean;
  approvals: ApprovalRequest[];
}> {
  const res = await apiFetch('/api/approvals');
  return res.json();
}

export async function createApprovalRequest(payload: {
  id?: string;
  actionType: ApprovalRequest['actionType'];
  title: string;
  description: string;
  target: string;
  riskTier: ApprovalRequest['riskTier'];
  requestedBy?: string;
  taskId?: string;
}): Promise<{ ok: boolean; id?: string; approval?: ApprovalRequest; error?: string }> {
  const res = await apiFetch('/api/approvals', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function decideApproval(
  id: string,
  decision: 'approved' | 'rejected',
): Promise<{
  ok: boolean;
  approvalToken?: string | null;
  unblockedTaskIds?: string[];
  error?: string;
}> {
  const res = await apiFetch(`/api/approvals/${encodeURIComponent(id)}/decide`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision }),
  });
  return res.json();
}

export const updateCompanionStateAuthed = updateCompanionState;
export const probeMcpServerAuthed = probeMcpServer;

export async function fetchEvolveOverview(): Promise<import('../types/ayat.ts').EvolutionOverviewPayload> {
  const res = await apiFetch('/api/evolve/overview');
  if (!res.ok) throw new Error(`Evolution overview failed (${res.status})`);
  return res.json();
}

export async function runArchitectureScan(): Promise<{
  ok: boolean;
  scan?: { openDefectsCount: number; defects: import('../types/ayat.ts').EngineeringDefectItem[] };
  error?: string;
}> {
  const res = await apiFetch('/api/evolve/scan', { method: 'POST' });
  return res.json();
}

export async function setEvolveAutonomyLevel(level: number): Promise<{
  ok: boolean;
  autonomyLevel?: number;
  error?: string;
}> {
  const res = await apiFetch('/api/evolve/autonomy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ level }),
  });
  return res.json();
}

export async function createCustomSkill(payload: {
  name: string;
  domain: string;
  description: string;
  instructions: string;
  validationCmd?: string;
  activationKeywords?: string[];
}): Promise<{ ok: boolean; skill?: import('../types/ayat.ts').EngineeringSkillItem; error?: string }> {
  const res = await apiFetch('/api/evolve/skills/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function evaluateSkill(name: string): Promise<{
  ok: boolean;
  passRate?: number;
  durationMs?: number;
  checks?: { check: string; passed: boolean }[];
  error?: string;
}> {
  const res = await apiFetch(`/api/evolve/skills/${encodeURIComponent(name)}/evaluate`, {
    method: 'POST',
  });
  return res.json();
}

export async function evolveSkillVersion(
  name: string,
  payload: { improvementNote: string; action?: 'upgrade' | 'retire' | 'restore'; targetVersion?: number },
): Promise<{
  ok: boolean;
  newVersion?: number;
  previousVersion?: number;
  reverted?: boolean;
  reason?: string;
  error?: string;
}> {
  const res = await apiFetch(`/api/evolve/skills/${encodeURIComponent(name)}/evolve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function runAutonomousEngineeringCycle(payload: {
  title: string;
  objective: string;
  targetDomain?: string;
  autonomyLevel?: number;
  candidateModuleName?: string;
}): Promise<{
  ok: boolean;
  awaitingApproval?: boolean;
  approvalId?: string;
  run?: import('../types/ayat.ts').EngineeringRunItem;
  error?: string;
}> {
  const res = await apiFetch('/api/evolve/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function rollbackEngineeringRun(runId: string): Promise<{
  ok: boolean;
  runId?: string;
  status?: string;
  restoredFiles?: string[];
  error?: string;
}> {
  const res = await apiFetch('/api/evolve/rollback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ runId }),
  });
  return res.json();
}

export async function runEvolveOoda(payload: {
  topic?: string;
  trigger?: string;
  requireContainerSandbox?: boolean;
}): Promise<{
  ok: boolean;
  status?: string;
  message?: string;
  error?: string;
  selectedCandidate?: { id: string; title: string; license: string; sourceUrl: string; score: number };
  rejectedCandidates?: Array<{ title: string; sourceUrl: string; license: string; reason: string }>;
  deduplicatedCount?: number;
  releaseCandidate?: import('../types/ayat.ts').ReleaseCandidateItem;
  run?: import('../types/ayat.ts').EngineeringRunItem;
}> {
  const res = await apiFetch('/api/evolve/ooda', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function configureEvolveSchedule(payload: {
  weeklyEnabled?: boolean;
  paused?: boolean;
  intervalHours?: number;
  cancelActive?: boolean;
}): Promise<{
  ok: boolean;
  pipeline?: import('../types/ayat.ts').EvolutionOverviewPayload['pipeline'];
  error?: string;
}> {
  const res = await apiFetch('/api/evolve/schedule', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function activateEvolveReleaseCandidate(
  rcId: string,
  ownerApproved: boolean,
): Promise<{
  ok: boolean;
  status?: string;
  rolledBack?: boolean;
  healthError?: string;
  versionTag?: string;
  message?: string;
  error?: string;
}> {
  const res = await apiFetch('/api/evolve/activate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rcId, ownerApproved }),
  });
  return res.json();
}

export async function fetchBackendPhases(): Promise<{
  ok: boolean;
  authority: string;
  total: number;
  stats: import('../types/ayat.ts').PhaseMatrixStats;
  phases: import('../types/ayat.ts').PhaseRecord[];
  checkedAt: string;
}> {
  const res = await apiFetch('/api/phases');
  if (!res.ok) throw new Error(`Failed to fetch backend phases (${res.status})`);
  return res.json();
}

export async function executeBackendPhase(
  phase: number,
  payload: Record<string, unknown> = {},
): Promise<{
  ok: boolean;
  runId?: string;
  phaseNum?: number;
  capabilityKey?: string;
  status?: string;
  verified?: boolean;
  latencyMs?: number;
  executedAt?: string;
  output?: Record<string, unknown>;
  phase?: import('../types/ayat.ts').PhaseRecord;
  error?: string;
}> {
  const res = await apiFetch(`/api/phases/${phase}/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function verifyAllBackendPhases(): Promise<{
  ok: boolean;
  total: number;
  verifiedRuns: number;
  windowsHostGated: number;
  failedRuns: number;
  stats: import('../types/ayat.ts').PhaseMatrixStats;
  phases: import('../types/ayat.ts').PhaseRecord[];
  verifiedAt: string;
}> {
  const res = await apiFetch('/api/phases/verify-all', { method: 'POST' });
  if (!res.ok) throw new Error(`Verify-all phases failed (${res.status})`);
  return res.json();
}

export async function unifiedBackendSearch(
  query: string,
  limit = 25,
): Promise<{
  ok: boolean;
  query: string;
  totalHits: number;
  results: import('../types/ayat.ts').UnifiedSearchHit[];
}> {
  const res = await apiFetch(`/api/search/unified?q=${encodeURIComponent(query)}&limit=${limit}`);
  return res.json();
}

export async function indexWorkspaceDocs(subdir = ''): Promise<{
  ok: boolean;
  indexedCount?: number;
  sampleFiles?: { path: string; title: string; sizeBytes: number; sha256: string }[];
  error?: string;
}> {
  const res = await apiFetch('/api/docs/index', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subdir }),
  });
  return res.json();
}

export async function searchWorkspaceDocs(query: string): Promise<{
  ok: boolean;
  count: number;
  matches: { path: string; title: string; snippet?: string; citation: string; sha256?: string }[];
}> {
  const res = await apiFetch(`/api/docs/search?q=${encodeURIComponent(query)}`);
  return res.json();
}

export async function fetchAnalyticsSummary(): Promise<{
  ok: boolean;
  schemaVersion: number;
  tableCounts: Record<string, number>;
  toolLatencyStats: { sampleSize: number; avgMs: number; maxMs: number };
}> {
  const res = await apiFetch('/api/analytics/summary');
  return res.json();
}

export async function fetchDailyBrief(language: SpokenLanguage = 'hinglish'): Promise<{
  ok: boolean;
  headline: string;
  counts: Record<string, number>;
  activeTasks: { id: string; title: string; state: string; progress: number; checkpoint: string }[];
}> {
  const res = await apiFetch(`/api/brief/daily?language=${encodeURIComponent(language)}`);
  return res.json();
}

export async function fetchSupervisorDiagnostics(): Promise<
  import('../types/ayat.ts').SupervisorDiagnosticsPayload
> {
  const res = await apiFetch('/api/supervisor/diagnostics');
  return res.json();
}

export async function runSupervisorRepair(maxTier = 2): Promise<{
  ok: boolean;
  resolvedCount?: number;
  docsReindexed?: number;
  tier3AwaitingApproval?: number;
  error?: string;
}> {
  const res = await apiFetch('/api/supervisor/repair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ maxTier }),
  });
  return res.json();
}

export async function updateVoiceConfig(payload: {
  threshold?: number;
  minSpeechMs?: number;
  minSilenceMs?: number;
  maxSpeechS?: number;
  wakeWordEnabled?: boolean;
  wakeWordPhrase?: string;
  spokenLanguage?: SpokenLanguage;
  bargeInEnabled?: boolean;
}): Promise<import('../types/ayat.ts').VoiceStatusPayload> {
  const res = await apiFetch('/api/voice/config', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function fetchPairedDevices(): Promise<{
  ok: boolean;
  devices: PairedDevice[];
  error?: string;
}> {
  const res = await apiFetch('/api/devices/pairing');
  return res.json();
}

export async function createDevicePairingChallenge(payload: {
  name: string;
  platform: PairedDevice['platform'];
  remoteMicGranted: boolean;
  pushCategories?: string[];
}): Promise<{
  ok: boolean;
  device?: PairedDevice;
  challengeCode?: string;
  error?: string;
}> {
  const res = await apiFetch('/api/devices/pairing/challenge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function verifyDevicePairingCode(
  id: string,
  code: string,
  trustLevel: 'owner_verified' | 'read_only' = 'owner_verified',
): Promise<{
  ok: boolean;
  id?: string;
  trustLevel?: string;
  activeSession?: boolean;
  error?: string;
}> {
  const res = await apiFetch(`/api/devices/pairing/${encodeURIComponent(id)}/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, trustLevel }),
  });
  return res.json();
}

export async function revokePairedDevice(id: string): Promise<{
  ok: boolean;
  id?: string;
  error?: string;
}> {
  const res = await apiFetch(`/api/devices/pairing/${encodeURIComponent(id)}/revoke`, {
    method: 'POST',
  });
  return res.json();
}

export async function fetchControlPlaneStatus(): Promise<ControlPlaneStatusPayload> {
  const res = await apiFetch('/api/control-plane/status');
  return res.json();
}

export async function setAutonomyMode(
  autonomyMode: AutonomyMode,
): Promise<{ ok: boolean; autonomyMode?: AutonomyMode; status?: ControlPlaneStatusPayload; error?: string }> {
  const res = await apiFetch('/api/control-plane/autonomy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ autonomyMode }),
  });
  return res.json();
}

export async function setControlPolicy(payload: {
  targetId: string;
  targetType?: string;
  decision: 'allow' | 'ask_every_time' | 'deny';
  scope?: string;
}): Promise<{ ok: boolean; status?: ControlPlaneStatusPayload; error?: string }> {
  const res = await apiFetch('/api/control-plane/policies', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function updateExecutionBudgets(payload: {
  maxLlmCallsSession?: number;
  maxTokensDay?: number;
  maxExecutionTimeoutSeconds?: number;
  maxConcurrentTasks?: number;
}): Promise<{ ok: boolean; budgets?: ControlPlaneStatusPayload['budgets']; error?: string }> {
  const res = await apiFetch('/api/control-plane/budgets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function resetControlUsage(): Promise<{
  ok: boolean;
  budgets?: ControlPlaneStatusPayload['budgets'];
  error?: string;
}> {
  const res = await apiFetch('/api/control-plane/reset-usage', { method: 'POST' });
  return res.json();
}

export async function triggerEmergencyStopAll(
  reason = 'Emergency kill switch activated from Studio',
): Promise<{ ok: boolean; emergencyStopped?: boolean; error?: string }> {
  const res = await apiFetch('/api/control-plane/emergency-stop', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason }),
  });
  return res.json();
}

export async function resumeControlPlane(
  reason = 'Normal operation resumed by owner',
): Promise<{ ok: boolean; emergencyStopped?: boolean; error?: string }> {
  const res = await apiFetch('/api/control-plane/resume', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason }),
  });
  return res.json();
}

export async function transcribeLocalVoice(payload: {
  audioBase64: string;
  mimeType: string;
  language: SpokenLanguage;
}): Promise<{ ok: boolean; text?: string; transcript?: string; status?: string; error?: string; language?: string }> {
  const res = await apiFetch('/api/voice/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function synthesizeLocalVoice(payload: {
  text: string;
  language: SpokenLanguage;
}): Promise<{ ok: boolean; audioBase64?: string | null; status?: string; error?: string; mimeType?: string }> {
  const res = await apiFetch('/api/voice/synthesize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

// --- Application Factory / Capability Foundry (live Python runtime) -------------

export async function fetchFactoryOverview(): Promise<import('../types/ayat.ts').FactoryOverviewPayload> {
  const res = await apiFetch('/api/factory/overview');
  return res.json();
}

export async function fetchFactorySandbox(): Promise<import('../types/ayat.ts').FactorySandboxStatus> {
  const res = await apiFetch('/api/factory/sandbox');
  return res.json();
}

export async function fetchFactoryProposals(params?: {
  status?: string;
  kind?: string;
  q?: string;
  limit?: number;
}): Promise<{
  ok: boolean;
  proposals: import('../types/ayat.ts').FactoryProposal[];
  count: number;
  totalMatching?: number;
  sandbox?: import('../types/ayat.ts').FactorySandboxStatus;
  error?: string;
}> {
  const qs = new URLSearchParams();
  if (params?.status) qs.set('status', params.status);
  if (params?.kind) qs.set('kind', params.kind);
  if (params?.q) qs.set('q', params.q);
  if (params?.limit) qs.set('limit', String(params.limit));
  const res = await apiFetch(`/api/factory/proposals${qs.toString() ? `?${qs}` : ''}`);
  return res.json();
}

export async function createFactoryProposal(payload: {
  kind: 'application' | 'capability';
  title: string;
  objective: string;
  summary?: string;
  category?: string;
  requirements?: string[];
  dependencies?: string[];
  requestedPermissions?: string[];
}): Promise<{ ok: boolean; proposal?: import('../types/ayat.ts').FactoryProposal; error?: string }> {
  const res = await apiFetch('/api/factory/proposals', {
    method: 'POST',
    headers: ownerAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function decideFactoryProposal(
  id: string,
  decision: 'mark_reviewed' | 'approve_for_isolated_build' | 'reject',
  note = '',
): Promise<{ ok: boolean; proposal?: import('../types/ayat.ts').FactoryProposal; status?: string; error?: string }> {
  const res = await apiFetch(`/api/factory/proposals/${encodeURIComponent(id)}/decision`, {
    method: 'POST',
    headers: ownerAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ decision, note }),
  });
  return res.json();
}

export async function factoryProposalLifecycle(
  id: string,
  action: string,
  note = '',
): Promise<{ ok: boolean; proposal?: import('../types/ayat.ts').FactoryProposal; status?: string; error?: string }> {
  const res = await apiFetch(`/api/factory/proposals/${encodeURIComponent(id)}/lifecycle`, {
    method: 'POST',
    headers: ownerAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ action, note }),
  });
  return res.json();
}

export async function startFactoryBuild(
  id: string,
): Promise<{
  ok: boolean;
  status?: string;
  proposal?: import('../types/ayat.ts').FactoryProposal;
  verification?: import('../types/ayat.ts').FactoryVerificationReport;
  sandbox?: import('../types/ayat.ts').FactorySandboxStatus;
  error?: string;
}> {
  const res = await apiFetch(`/api/factory/proposals/${encodeURIComponent(id)}/build`, {
    method: 'POST',
    headers: ownerAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ allowNetwork: false }),
  });
  return res.json();
}

export async function cancelFactoryBuild(
  id: string,
): Promise<{ ok: boolean; proposal?: import('../types/ayat.ts').FactoryProposal; error?: string }> {
  const res = await apiFetch(`/api/factory/proposals/${encodeURIComponent(id)}/build/cancel`, {
    method: 'POST',
    headers: ownerAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({}),
  });
  return res.json();
}

export async function approveFactoryRelease(
  id: string,
  note = '',
): Promise<{ ok: boolean; proposal?: import('../types/ayat.ts').FactoryProposal; error?: string }> {
  const res = await apiFetch(`/api/factory/proposals/${encodeURIComponent(id)}/release-approve`, {
    method: 'POST',
    headers: ownerAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ note }),
  });
  return res.json();
}

export async function exportFactoryProposal(
  id: string,
): Promise<{ ok: boolean; sourceFiles?: unknown[]; note?: string; error?: string }> {
  const res = await apiFetch(`/api/factory/proposals/${encodeURIComponent(id)}/export`);
  return res.json();
}

export async function fetchFactoryCapabilities(params?: {
  category?: string;
  status?: string;
  q?: string;
}): Promise<{
  ok: boolean;
  capabilities: import('../types/ayat.ts').FactoryCapabilityManifest[];
  count: number;
  error?: string;
}> {
  const qs = new URLSearchParams();
  if (params?.category) qs.set('category', params.category);
  if (params?.status) qs.set('status', params.status);
  if (params?.q) qs.set('q', params.q);
  const res = await apiFetch(`/api/factory/capabilities${qs.toString() ? `?${qs}` : ''}`);
  return res.json();
}

export async function registerFactoryCapability(payload: {
  name: string;
  description: string;
  category: string;
  protocol?: string;
  version?: string;
  license?: string;
  dependencies?: string[];
  requiredPermissions?: string[];
  supportedPlatforms?: string[];
}): Promise<{ ok: boolean; capability?: import('../types/ayat.ts').FactoryCapabilityManifest; error?: string }> {
  const res = await apiFetch('/api/factory/capabilities', {
    method: 'POST',
    headers: ownerAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function setFactoryCapabilityActivation(
  id: string,
  activate: boolean,
  note = '',
): Promise<{ ok: boolean; capability?: import('../types/ayat.ts').FactoryCapabilityManifest; note?: string; error?: string }> {
  const res = await apiFetch(`/api/factory/capabilities/${encodeURIComponent(id)}/activation`, {
    method: 'POST',
    headers: ownerAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ activate, note }),
  });
  return res.json();
}

export async function fetchFactoryApps(status?: string): Promise<{
  ok: boolean;
  apps: Record<string, unknown>[];
  count: number;
  error?: string;
}> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  const res = await apiFetch(`/api/factory/apps${qs}`);
  return res.json();
}

export async function fetchFactoryMissions(params?: {
  kind?: string;
  status?: string;
  limit?: number;
}): Promise<{
  ok: boolean;
  missions: import('../types/ayat.ts').FactoryMissionEvent[];
  count: number;
  error?: string;
}> {
  const qs = new URLSearchParams();
  if (params?.kind) qs.set('kind', params.kind);
  if (params?.status) qs.set('status', params.status);
  if (params?.limit) qs.set('limit', String(params.limit));
  const res = await apiFetch(`/api/factory/missions${qs.toString() ? `?${qs}` : ''}`);
  return res.json();
}

export async function fetchFactoryRecovery(): Promise<import('../types/ayat.ts').FactoryRecoveryPayload> {
  const res = await apiFetch('/api/factory/recovery');
  return res.json();
}

export async function compileFactoryActionContract(payload: {
  objective: string;
  preconditions?: string[];
  requiredCapabilities?: string[];
  executionSteps: string[];
  dependencies?: string[];
  permissionRequirements?: string[];
  verificationCriteria?: string[];
  expectedDeliverables?: string[];
  recoveryStrategy?: string;
  resourceBudget?: Record<string, unknown>;
}): Promise<{ ok: boolean; contract?: import('../types/ayat.ts').FactoryActionContract; error?: string }> {
  const res = await apiFetch('/api/factory/action-contracts', {
    method: 'POST',
    headers: ownerAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function fetchFactoryActionContracts(): Promise<{
  ok: boolean;
  contracts: import('../types/ayat.ts').FactoryActionContract[];
  count: number;
  error?: string;
}> {
  const res = await apiFetch('/api/factory/action-contracts');
  return res.json();
}

export async function prepareFactoryIsolatedBuild(
  id: string,
): Promise<{ ok: boolean; proposal?: import('../types/ayat.ts').FactoryProposal; error?: string; status?: string }> {
  const res = await apiFetch(`/api/factory/proposals/${encodeURIComponent(id)}/isolated-build`, {
    method: 'POST',
    headers: ownerAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({}),
  });
  return res.json();
}

export async function decideFactoryRelease(
  id: string,
  decision: 'approve_release' | 'reject_release',
  note = '',
): Promise<{ ok: boolean; proposal?: import('../types/ayat.ts').FactoryProposal; error?: string; status?: string }> {
  const res = await apiFetch(`/api/factory/proposals/${encodeURIComponent(id)}/release`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decision, note }),
  });
  return res.json();
}

export async function fetchAgentsSummary(): Promise<{
  ok: boolean;
  timestamp?: string;
  agents: import('../types/ayat.ts').AgentPanelSummary[];
  error?: string;
}> {
  const res = await apiFetch('/api/agents');
  return res.json();
}

export async function fetchAgentEvents(limit = 40): Promise<{
  ok: boolean;
  events: import('../types/ayat.ts').AgentTraceEvent[];
  error?: string;
}> {
  const res = await apiFetch(`/api/agents/events?limit=${encodeURIComponent(String(limit))}`);
  return res.json();
}

export async function fetchMemoryStats(): Promise<{
  ok: boolean;
  totalCount?: number;
  categories?: Record<string, number>;
  backend?: string;
  error?: string;
}> {
  const res = await apiFetch('/api/memory/stats');
  return res.json();
}

export async function fetchModelsOverview(): Promise<{
  ok: boolean;
  activeBrain?: string;
  providers?: unknown[];
  error?: string;
}> {
  const res = await apiFetch('/api/models');
  return res.json();
}

export async function fetchWorkflows(): Promise<{
  ok: boolean;
  workflows: import('../types/ayat.ts').WorkflowDefinition[];
  error?: string;
}> {
  const res = await apiFetch('/api/workflows');
  return res.json();
}

export async function saveWorkflow(
  workflow: Partial<import('../types/ayat.ts').WorkflowDefinition>,
): Promise<{
  ok: boolean;
  workflow?: import('../types/ayat.ts').WorkflowDefinition;
  workflows?: import('../types/ayat.ts').WorkflowDefinition[];
  error?: string;
}> {
  const res = await apiFetch('/api/workflows', {
    method: 'POST',
    headers: ownerAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(workflow),
  });
  return res.json();
}

export async function executeWorkflow(id: string): Promise<{
  ok: boolean;
  workflowId?: string;
  task?: Record<string, unknown>;
  error?: string;
}> {
  const res = await apiFetch(`/api/workflows/${encodeURIComponent(id)}/run`, {
    method: 'POST',
    headers: ownerAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({}),
  });
  return res.json();
}

export async function fetchNotifications(limit = 30): Promise<{
  ok: boolean;
  notifications: import('../types/ayat.ts').AyatNotificationItem[];
  error?: string;
}> {
  const res = await apiFetch(`/api/notifications?limit=${encodeURIComponent(String(limit))}`);
  return res.json();
}



export type WorldFeedId = 'earthquakes' | 'natural' | 'weather' | 'headlines';
export interface WorldItem {
  id: string;
  title: string;
  detail?: string;
  at: string;
  url: string;
  latitude?: number;
  longitude?: number;
}
export interface WorldSnapshot {
  ok: boolean;
  checkedAt: string;
  feeds: Record<WorldFeedId, {
    provider: string;
    status: 'updated' | 'cached' | 'unavailable';
    updatedAt: string | null;
    items: WorldItem[];
  }>;
}
export async function fetchWorldSnapshot(signal: AbortSignal): Promise<WorldSnapshot> {
  const res = await apiFetch('/api/world/snapshot', { signal });
  if (!res.ok) throw new Error('World data gateway unavailable.');
  const snapshot: WorldSnapshot = await res.json();
  if (!snapshot.ok || !snapshot.feeds) throw new Error('World feeds unavailable.');
  return snapshot;
}
