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

export async function testServerProvider(providerId: string): Promise<ProviderHealthCheckResponse> {
  const res = await fetch(`/api/providers/${encodeURIComponent(providerId)}/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  return res.json();
}
