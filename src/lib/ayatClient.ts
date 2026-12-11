import type {
  ApprovalRequest,
  CanonicalEventEnvelope,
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
  ttsProvider: 'piper_urdu',
  sttProvider: 'faster_whisper',
};

/**
 * Enforces the mandatory AYAT spoken-language contract:
 * Only Hinglish and Urdu are permitted for spoken output/input.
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
    error: `Spoken language "${candidate}" is blocked by AYAT policy. Only Hinglish and Urdu are permitted.`,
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

/**
 * Typed HTTP Client for AYAT Integration Gateway (/api/gateway/* and /api/providers/*)
 */
export interface GatewayHealthPayload {
  gatewayOk: boolean;
  runtimeEnvironment: 'cloud_preview' | 'local_host';
  localAyatUrl: string;
  localAyatReachable: boolean;
  configuredProviderCount: number;
  totalCloudProviders: number;
  lastCheckedAt: string;
  notice: string;
}

export async function fetchGatewayHealth(): Promise<GatewayHealthPayload> {
  const res = await fetch('/api/gateway/health');
  if (!res.ok) {
    throw new Error(`Gateway health check failed (${res.status})`);
  }
  return res.json();
}

export async function probeAyatRuntime(url: string, mode: 'local' | 'paired_remote'): Promise<{
  reachable: boolean;
  status: 'connected' | 'disconnected' | 'error';
  message: string;
  checkedAt: string;
}> {
  const res = await fetch('/api/gateway/probe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, mode }),
  });
  return res.json();
}

export async function fetchServerProviders(): Promise<{
  providers: ProviderRegistryItem[];
  checkedAt: string;
}> {
  const res = await fetch('/api/providers');
  if (!res.ok) {
    throw new Error(`Failed to fetch provider registry (${res.status})`);
  }
  return res.json();
}

export async function testServerProvider(
  providerId: string,
  force = false,
): Promise<ProviderHealthCheckResponse> {
  const res = await fetch(`/api/providers/${encodeURIComponent(providerId)}/test`, {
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
  const res = await fetch('/api/providers/verify-all', { method: 'POST' });
  if (!res.ok) throw new Error(`Verify-all failed (${res.status})`);
  return res.json();
}

export async function resetProviderCircuit(providerId: string): Promise<{ ok: boolean }> {
  const res = await fetch(`/api/providers/${encodeURIComponent(providerId)}/reset-circuit`, {
    method: 'POST',
  });
  return res.json();
}

export async function fetchRuntimeConfig(): Promise<{
  config: import('./providerEngine.ts').DynamicAppConfig;
  variables: import('./providerEngine.ts').EnvVariableReportRow[];
  checkedAt: string;
}> {
  const res = await fetch('/api/config/runtime');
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
  const res = await fetch('/api/providers/infer', {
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
  const res = await fetch(`/api/integrations/github/summary?repo=${encodeURIComponent(repo)}`);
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
  const res = await fetch('/api/integrations/vercel/summary');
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
  const res = await fetch('/api/runtime/capabilities');
  if (!res.ok) throw new Error(`Capabilities check failed (${res.status})`);
  return res.json();
}

export async function fetchSystemMetrics(): Promise<import('../types/ayat.ts').SystemMetricsSnapshot> {
  const res = await fetch('/api/system/metrics');
  if (!res.ok) throw new Error(`System metrics failed (${res.status})`);
  return res.json();
}

export async function fetchConversationHistory(sessionId = 'primary'): Promise<{
  ok: boolean;
  messages: import('../types/ayat.ts').ChatMessage[];
}> {
  const res = await fetch(`/api/conversation/history?sessionId=${encodeURIComponent(sessionId)}`);
  return res.json();
}

export async function clearConversationHistory(sessionId = 'primary'): Promise<{ ok: boolean }> {
  const res = await fetch('/api/conversation/clear', {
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
    }) => void;
    onError?: (error: string) => void;
  },
): Promise<void> {
  const res = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => `HTTP ${res.status}`);
    callbacks.onError?.(errText || `Stream failed (${res.status})`);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split('\n\n');
    buffer = blocks.pop() ?? '';

    for (const block of blocks) {
      const lines = block.split('\n');
      let evtName = 'message';
      let dataStr = '';
      for (const line of lines) {
        if (line.startsWith('event:')) evtName = line.slice(6).trim();
        if (line.startsWith('data:')) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;
      try {
        const parsed = JSON.parse(dataStr);
        if (evtName === 'meta') callbacks.onMeta?.(parsed);
        else if (evtName === 'delta') callbacks.onDelta?.(parsed);
        else if (evtName === 'done') callbacks.onDone?.(parsed);
        else if (evtName === 'error') callbacks.onError?.(parsed.error || 'Stream error');
      } catch {
        // Ignore malformed SSE block
      }
    }
  }
}

export async function fetchMemories(query = ''): Promise<{
  ok: boolean;
  records: import('../types/ayat.ts').MemoryRecord[];
}> {
  const url = query.trim() ? `/api/memory?q=${encodeURIComponent(query.trim())}` : '/api/memory';
  const res = await fetch(url);
  return res.json();
}

export async function storeMemoryRecord(payload: {
  category: import('../types/ayat.ts').MemoryRecord['category'];
  summary: string;
  provenance?: string;
}): Promise<{ ok: boolean; record?: import('../types/ayat.ts').MemoryRecord; error?: string }> {
  const res = await fetch('/api/memory/store', {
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
  const res = await fetch(`/api/memory/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ summary }),
  });
  return res.json();
}

export async function deleteMemoryRecord(id: string): Promise<{ ok: boolean; deleted?: boolean }> {
  const res = await fetch(`/api/memory/${encodeURIComponent(id)}`, { method: 'DELETE' });
  return res.json();
}

export async function exportMemoriesJson(): Promise<{ ok: boolean; export?: Record<string, unknown> }> {
  const res = await fetch('/api/memory/export');
  return res.json();
}

export async function fetchTasks(): Promise<{ ok: boolean; tasks: import('../types/ayat.ts').TaskRecord[] }> {
  const res = await fetch('/api/tasks');
  return res.json();
}

export async function createTaskRecord(payload: {
  title: string;
  objective: string;
  assignedAgent?: string;
}): Promise<{ ok: boolean; task?: import('../types/ayat.ts').TaskRecord; error?: string }> {
  const res = await fetch('/api/tasks', {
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
  const res = await fetch(`/api/tasks/${encodeURIComponent(id)}/${action}`, { method: 'POST' });
  return res.json();
}

export async function fetchSchedules(): Promise<{
  ok: boolean;
  schedules: import('../types/ayat.ts').ScheduleRecord[];
}> {
  const res = await fetch('/api/schedules');
  return res.json();
}

export async function createScheduleRecord(payload: {
  name: string;
  cronExpr: string;
  action: string;
  channel: string;
}): Promise<{ ok: boolean; schedule?: import('../types/ayat.ts').ScheduleRecord; error?: string }> {
  const res = await fetch('/api/schedules', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function toggleScheduleRecord(id: string): Promise<{ ok: boolean; enabled?: boolean }> {
  const res = await fetch(`/api/schedules/${encodeURIComponent(id)}/toggle`, { method: 'POST' });
  return res.json();
}

export async function deleteScheduleRecord(id: string): Promise<{ ok: boolean }> {
  const res = await fetch(`/api/schedules/${encodeURIComponent(id)}`, { method: 'DELETE' });
  return res.json();
}

export async function fetchRuntimeTools(): Promise<{
  ok: boolean;
  tools: { name: string; description: string; riskTier: string; enabled: boolean }[];
}> {
  const res = await fetch('/api/tools');
  return res.json();
}

export async function executeRuntimeTool(
  name: string,
  args: Record<string, unknown> = {},
): Promise<{ ok: boolean; status?: string; result?: unknown; error?: string }> {
  const res = await fetch(`/api/tools/${encodeURIComponent(name)}/execute`, {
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
  const res = await fetch('/api/mcp/servers');
  return res.json();
}

export async function connectMcpServer(payload: {
  name: string;
  transport: 'mcp_stdio' | 'mcp_http';
  endpoint: string;
  capabilities?: string[];
}): Promise<{ ok: boolean; server?: import('../types/ayat.ts').McpServerRecord; error?: string }> {
  const res = await fetch('/api/mcp/servers/connect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function disconnectMcpServer(id: string): Promise<{ ok: boolean }> {
  const res = await fetch('/api/mcp/servers/disconnect', {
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
  const res = await fetch('/api/backups');
  return res.json();
}

export async function createLiveBackup(): Promise<{
  ok: boolean;
  snapshot?: import('../types/ayat.ts').BackupSnapshot;
  error?: string;
}> {
  const res = await fetch('/api/backups/create', { method: 'POST' });
  return res.json();
}

export async function verifyLiveBackup(id: string): Promise<{
  ok: boolean;
  integrityCheck?: string;
  sha256Match?: boolean;
  error?: string;
}> {
  const res = await fetch(`/api/backups/${encodeURIComponent(id)}/verify`, { method: 'POST' });
  return res.json();
}

export async function fetchAuditEvents(limit = 120): Promise<{
  ok: boolean;
  events: CanonicalEventEnvelope[];
}> {
  const res = await fetch(`/api/audit?limit=${limit}`);
  return res.json();
}

export async function triggerVoiceBargeIn(reason = 'studio_barge_in_trigger'): Promise<{
  ok: boolean;
  result?: { flushedChunks: number; ttsCancelled: boolean; state: string };
}> {
  const res = await fetch('/api/voice/interrupt', {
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
  const res = await fetch('/api/integrations');
  return res.json();
}

export async function selectPreferredProvider(providerId: string): Promise<{ ok: boolean; providerId?: string }> {
  const res = await fetch(`/api/providers/${encodeURIComponent(providerId)}/select`, { method: 'POST' });
  return res.json();
}

export async function fetchCompanionState(): Promise<{
  ok: boolean;
  companion?: {
    mood: string;
    warmth: number;
    confidence: number;
    humor: number;
    formality: number;
    expressiveness: number;
    proactivity: number;
    responseLength: string;
    voiceStyle: string;
    speakingSpeed: number;
    initiative: string;
    activeActivity: string;
    interruptionState: string;
    lastInteractionAt: string | null;
  };
}> {
  const res = await fetch('/api/companion');
  return res.json();
}

export async function updateCompanionState(patch: Record<string, unknown>): Promise<{ ok: boolean; companion?: Record<string, unknown> }> {
  const res = await fetch('/api/companion', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  return res.json();
}

export async function probeMcpServer(id: string): Promise<{
  ok: boolean;
  status?: string;
  discoveredTools?: string[];
  error?: string;
}> {
  const res = await fetch(`/api/mcp/servers/${encodeURIComponent(id)}/probe`, { method: 'POST' });
  return res.json();
}

export async function triggerComputerEmergencyStop(): Promise<{ ok: boolean; emergencyStopped?: boolean }> {
  const res = await fetch('/api/computer/emergency-stop', { method: 'POST' });
  return res.json();
}
