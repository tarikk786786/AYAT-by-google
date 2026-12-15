import type {
  ProviderCategory,
  ProviderRegistryItem,
  SpokenLanguage,
} from '../types/ayat.ts';
import { validateSpokenLanguage } from './ayatClient.ts';

export type RoutingTaskType =
  | 'fast_conversation'
  | 'complex_reasoning'
  | 'coding'
  | 'research'
  | 'structured_output'
  | 'stt'
  | 'tts';

export type CircuitState = 'closed' | 'open' | 'half_open';

export interface ProviderRuntimeMetrics {
  providerId: string;
  circuitState: CircuitState;
  consecutiveFailures: number;
  circuitOpenUntil: string | null;
  requestsTotal: number;
  requestsSucceeded: number;
  requestsFailed: number;
  estimatedTokens: number;
  lastAuthResult: 'authenticated' | 'failed' | 'not_configured' | 'local_only' | 'untested';
  lastSuccessAt: string | null;
  lastError: string | null;
  discoveredModels: string[];
}

export interface DynamicAppConfig {
  assistantName: string;
  ownerName: string;
  defaultLlmProvider: string;
  defaultLlmModel: string;
  defaultTtsProvider: string;
  defaultLanguageMode: SpokenLanguage;
  languageModeSourceNote: string;
  wakeWordEnabled: boolean;
  wakeWordPhrase: string;
  ayatLocalUrl: string;
  ayatPairedRelayUrl: string;
  providerBaseUrls: {
    openrouter: string;
    groq: string;
    deepseek: string;
    nvidia_nim: string;
    aimlapi: string;
    huggingface: string;
    sarvam: string;
  };
}

export interface EnvVariableReportRow {
  variable: string;
  provider: string;
  kind: 'secret' | 'url' | 'setting';
  configured: boolean;
  effectiveDisplayValue: string;
  integrationLocation: string;
  applicationUsage: string;
}

const OFFICIAL_PROVIDER_HOSTS: Record<string, readonly string[]> = {
  openrouter: ['openrouter.ai'],
  groq: ['api.groq.com'],
  deepseek: ['api.deepseek.com'],
  nvidia_nim: ['integrate.api.nvidia.com'],
  aimlapi: ['api.aimlapi.com'],
  huggingface: ['api-inference.huggingface.co', 'router.huggingface.co', 'huggingface.co'],
  sarvam: ['api.sarvam.ai'],
};

const DEFAULT_PROVIDER_URLS: Record<keyof DynamicAppConfig['providerBaseUrls'], string> = {
  openrouter: 'https://openrouter.ai/api/v1',
  groq: 'https://api.groq.com/openai/v1',
  deepseek: 'https://api.deepseek.com/v1',
  nvidia_nim: 'https://integrate.api.nvidia.com/v1',
  aimlapi: 'https://api.aimlapi.com/v1',
  huggingface: 'https://router.huggingface.co/v1',
  sarvam: 'https://api.sarvam.ai',
};

/**
 * Validates provider base URLs from environment variables to block non-HTTPS,
 * loopback/private/metadata SSRF targets, or unexpected untrusted hosts.
 */
export function resolveSafeProviderBaseUrl(
  providerKey: keyof DynamicAppConfig['providerBaseUrls'],
  rawValue?: string,
): { url: string; valid: boolean; warning?: string } {
  const fallback = DEFAULT_PROVIDER_URLS[providerKey];
  const candidate = rawValue?.trim();
  if (!candidate) {
    return { url: fallback, valid: true };
  }
  try {
    const parsed = new URL(candidate);
    const allowedHosts = OFFICIAL_PROVIDER_HOSTS[providerKey] ?? [];
    if (parsed.protocol !== 'https:') {
      return {
        url: fallback,
        valid: false,
        warning: `Rejected non-HTTPS base URL for ${providerKey}; reverted to official default.`,
      };
    }
    const host = parsed.hostname.toLowerCase();
    const hostAllowed = allowedHosts.some((h) => host === h || host.endsWith(`.${h}`));
    if (!hostAllowed) {
      return {
        url: fallback,
        valid: false,
        warning: `Rejected non-official host "${host}" for ${providerKey}; reverted to official default.`,
      };
    }
    return { url: parsed.toString().replace(/\/+$/, ''), valid: true };
  } catch {
    return {
      url: fallback,
      valid: false,
      warning: `Malformed base URL for ${providerKey}; reverted to official default.`,
    };
  }
}

/**
 * Loads all 8 dynamic application identity/default settings + connectivity & base URLs
 * from server env (with safe defaults and strict Hinglish/Urdu spoken language guard).
 */
export function resolveAssistantIdentity(raw?: string): string {
  const name = raw?.trim() || 'AYAT';
  return name.toLowerCase() === 'dazy' ? 'AYAT' : name;
}

export function resolveWakeWordPhrase(raw?: string): string {
  const phrase = raw?.trim() || 'Hey Ayat';
  return phrase.toLowerCase().includes('dazy') ? 'Hey Ayat' : phrase;
}

export function loadDynamicAppConfig(env: Record<string, string | undefined>): DynamicAppConfig {
  const rawLang = env.DEFAULT_LANGUAGE_MODE?.trim() || 'hinglish';
  const langCheck = validateSpokenLanguage(rawLang);
  const defaultLanguageMode: SpokenLanguage = langCheck.valid && langCheck.normalized
    ? langCheck.normalized
    : 'hinglish';

  const openrouter = resolveSafeProviderBaseUrl('openrouter', env.OPENROUTER_BASE_URL);
  const groq = resolveSafeProviderBaseUrl('groq', env.GROQ_BASE_URL);
  const deepseek = resolveSafeProviderBaseUrl('deepseek', env.DEEPSEEK_BASE_URL);
  const nvidia = resolveSafeProviderBaseUrl('nvidia_nim', env.NVIDIA_BASE_URL);
  const aimlapi = resolveSafeProviderBaseUrl('aimlapi', env.AIMLAPI_BASE_URL);
  const huggingface = resolveSafeProviderBaseUrl('huggingface', env.HUGGINGFACE_BASE_URL);
  const sarvam = resolveSafeProviderBaseUrl('sarvam', env.SARVAM_BASE_URL);

  return {
    assistantName: resolveAssistantIdentity(env.ASSISTANT_NAME),
    ownerName: env.OWNER_NAME?.trim() || 'Tarik',
    defaultLlmProvider: env.DEFAULT_LLM_PROVIDER?.trim().toLowerCase() || 'openrouter',
    defaultLlmModel: env.DEFAULT_LLM_MODEL?.trim() || 'openai/gpt-4o-mini',
    defaultTtsProvider: env.DEFAULT_TTS_PROVIDER?.trim().toLowerCase() || 'piper_local',
    defaultLanguageMode,
    languageModeSourceNote: langCheck.valid
      ? `Active spoken language mode: ${defaultLanguageMode}`
      : `Env value "${rawLang}" rejected by Hinglish/Urdu contract; defaulted to hinglish.`,
    wakeWordEnabled: env.WAKE_WORD_ENABLED?.trim().toLowerCase() === 'true',
    wakeWordPhrase: resolveWakeWordPhrase(env.WAKE_WORD_PHRASE),
    ayatLocalUrl: env.AYAT_LOCAL_URL?.trim() || 'http://127.0.0.1:8000',
    ayatPairedRelayUrl: env.AYAT_PAIRED_RELAY_URL?.trim() || '',
    providerBaseUrls: {
      openrouter: openrouter.url,
      groq: groq.url,
      deepseek: deepseek.url,
      nvidia_nim: nvidia.url,
      aimlapi: aimlapi.url,
      huggingface: huggingface.url,
      sarvam: sarvam.url,
    },
  };
}

/**
 * Circuit Breaker Manager:
 * - Trips to OPEN after 3 consecutive failures (cooldown 60s)
 * - Moves to HALF_OPEN after cooldown expires
 * - Resets to CLOSED on first successful call
 */
export class ProviderCircuitBreaker {
  private readonly metrics = new Map<string, ProviderRuntimeMetrics>();
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;

  constructor(failureThreshold = 3, cooldownMs = 60_000) {
    this.failureThreshold = failureThreshold;
    this.cooldownMs = cooldownMs;
  }

  get(providerId: string): ProviderRuntimeMetrics {
    const existing = this.metrics.get(providerId);
    if (existing) {
      if (
        existing.circuitState === 'open' &&
        existing.circuitOpenUntil &&
        Date.now() >= new Date(existing.circuitOpenUntil).getTime()
      ) {
        existing.circuitState = 'half_open';
      }
      return existing;
    }
    const fresh: ProviderRuntimeMetrics = {
      providerId,
      circuitState: 'closed',
      consecutiveFailures: 0,
      circuitOpenUntil: null,
      requestsTotal: 0,
      requestsSucceeded: 0,
      requestsFailed: 0,
      estimatedTokens: 0,
      lastAuthResult: 'untested',
      lastSuccessAt: null,
      lastError: null,
      discoveredModels: [],
    };
    this.metrics.set(providerId, fresh);
    return fresh;
  }

  isAvailable(providerId: string): boolean {
    const state = this.get(providerId).circuitState;
    return state === 'closed' || state === 'half_open';
  }

  recordSuccess(
    providerId: string,
    info?: { tokens?: number; models?: string[]; auth?: ProviderRuntimeMetrics['lastAuthResult'] },
  ): ProviderRuntimeMetrics {
    const m = this.get(providerId);
    m.requestsTotal += 1;
    m.requestsSucceeded += 1;
    m.consecutiveFailures = 0;
    m.circuitState = 'closed';
    m.circuitOpenUntil = null;
    m.lastSuccessAt = new Date().toISOString();
    m.lastError = null;
    if (info?.tokens) m.estimatedTokens += info.tokens;
    if (info?.models && info.models.length > 0) m.discoveredModels = info.models.slice(0, 25);
    if (info?.auth) m.lastAuthResult = info.auth;
    return m;
  }

  recordFailure(
    providerId: string,
    errorMessage: string,
    authResult: ProviderRuntimeMetrics['lastAuthResult'] = 'failed',
  ): ProviderRuntimeMetrics {
    const m = this.get(providerId);
    m.requestsTotal += 1;
    m.requestsFailed += 1;
    m.consecutiveFailures += 1;
    m.lastError = errorMessage;
    m.lastAuthResult = authResult;
    if (m.consecutiveFailures >= this.failureThreshold) {
      m.circuitState = 'open';
      m.circuitOpenUntil = new Date(Date.now() + this.cooldownMs).toISOString();
    }
    return m;
  }

  reset(providerId: string): ProviderRuntimeMetrics {
    const m = this.get(providerId);
    m.circuitState = 'closed';
    m.consecutiveFailures = 0;
    m.circuitOpenUntil = null;
    m.lastError = null;
    return m;
  }
}

const TASK_PROVIDER_ORDER: Record<RoutingTaskType, readonly string[]> = {
  fast_conversation: ['groq', 'gemini', 'openrouter', 'aimlapi', 'nvidia_nim', 'deepseek', 'huggingface'],
  complex_reasoning: ['deepseek', 'gemini', 'openrouter', 'nvidia_nim', 'aimlapi', 'groq', 'huggingface'],
  coding: ['deepseek', 'openrouter', 'gemini', 'nvidia_nim', 'groq', 'aimlapi', 'huggingface'],
  research: ['gemini', 'openrouter', 'deepseek', 'nvidia_nim', 'aimlapi', 'groq'],
  structured_output: ['gemini', 'openrouter', 'groq', 'deepseek', 'aimlapi', 'nvidia_nim'],
  stt: ['local_faster_whisper', 'groq', 'sarvam', 'huggingface'],
  tts: ['local_piper_edge_tts', 'sarvam'],
};

const TASK_CATEGORY_MAP: Record<RoutingTaskType, ProviderCategory> = {
  fast_conversation: 'llm',
  complex_reasoning: 'llm',
  coding: 'llm',
  research: 'llm',
  structured_output: 'llm',
  stt: 'stt',
  tts: 'tts',
};

/**
 * Task-Specific Intelligent Provider Router:
 * - Supports explicit manual override when chosen by user
 * - Preserves configured DEFAULT_LLM_PROVIDER if preserveDefault is enabled and provider is healthy/configured
 * - Otherwise routes by validated task profile priority, skipping disabled or open-circuit providers
 * - Includes ALL configured providers (Gemini, Groq, OpenRouter, DeepSeek, NVIDIA, AIMLAPI, HF, Sarvam) in fallback chains
 */
export function selectProviderForTask(
  providers: ProviderRegistryItem[],
  task: RoutingTaskType,
  options: {
    manualProviderId?: string | null;
    defaultLlmProvider?: string;
    preserveDefault?: boolean;
    requireConfiguredCloud?: boolean;
    circuitStates?: Record<string, CircuitState>;
  } = {},
): {
  task: RoutingTaskType;
  primary: ProviderRegistryItem | null;
  fallbacks: ProviderRegistryItem[];
  rationale: string;
} {
  const {
    manualProviderId = null,
    defaultLlmProvider = 'openrouter',
    preserveDefault = false,
    requireConfiguredCloud = false,
    circuitStates = {},
  } = options;

  const requiredCategory = TASK_CATEGORY_MAP[task];
  const order = TASK_PROVIDER_ORDER[task];

  const isEligible = (p: ProviderRegistryItem) => {
    if (!p.enabled) return false;
    if (!p.categories.includes(requiredCategory)) return false;
    if (circuitStates[p.id] === 'open') return false;
    if (requireConfiguredCloud && !p.localFirst && !p.configuredInEnv) return false;
    return true;
  };

  const eligible = providers.filter(isEligible);
  if (eligible.length === 0) {
    return {
      task,
      primary: null,
      fallbacks: [],
      rationale: `No eligible provider is enabled and configured for task "${task}".`,
    };
  }

  // Order all eligible providers according to task priority
  const ranked = [...eligible].sort((a, b) => {
    const idxA = order.indexOf(a.id);
    const idxB = order.indexOf(b.id);
    const rankA = idxA === -1 ? 999 : idxA;
    const rankB = idxB === -1 ? 999 : idxB;
    if (rankA !== rankB) return rankA - rankB;
    return a.priority - b.priority;
  });

  // Manual override if explicitly requested and eligible
  if (manualProviderId) {
    const manual = ranked.find((p) => p.id === manualProviderId);
    if (manual) {
      const rest = ranked.filter((p) => p.id !== manual.id);
      return {
        task,
        primary: manual,
        fallbacks: rest,
        rationale: `Manual override selected ${manual.name} with ${rest.length} fallback provider(s).`,
      };
    }
  }

  // Preserve configured default LLM provider if requested and eligible
  if (preserveDefault && requiredCategory === 'llm' && defaultLlmProvider) {
    const def = ranked.find((p) => p.id === defaultLlmProvider);
    if (def) {
      const rest = ranked.filter((p) => p.id !== def.id);
      return {
        task,
        primary: def,
        fallbacks: rest,
        rationale: `Preserved configured DEFAULT_LLM_PROVIDER (${def.name}) with ${rest.length} automatic fallback(s).`,
      };
    }
  }

  const [primary, ...fallbacks] = ranked;
  return {
    task,
    primary,
    fallbacks,
    rationale: `Automatic "${task.replace('_', ' ')}" route selected ${primary.name} with ${fallbacks.length} fallback provider(s).`,
  };
}

/**
 * Generates the complete 23-variable accountability matrix (zero secret values exposed).
 */
export function buildEnvVariableReport(
  env: Record<string, string | undefined>,
  config: DynamicAppConfig,
): EnvVariableReportRow[] {
  const isSet = (k: string) => Boolean(env[k] && env[k]!.trim().length > 0);
  const secretDisp = (k: string) => (isSet(k) ? 'Configured (server-only secret)' : 'Not set in Secrets');

  return [
    { variable: 'AYAT_LOCAL_URL', provider: 'Local AYAT Runtime (Mode A)', kind: 'url', configured: isSet('AYAT_LOCAL_URL'), effectiveDisplayValue: config.ayatLocalUrl, integrationLocation: 'server.ts -> /api/gateway/probe & /api/gateway/health', applicationUsage: 'Loopback local Python AYAT runtime bridge' },
    { variable: 'AYAT_PAIRED_RELAY_URL', provider: 'Paired Remote Relay (Mode B)', kind: 'url', configured: isSet('AYAT_PAIRED_RELAY_URL'), effectiveDisplayValue: config.ayatPairedRelayUrl || '(unset — Mode B standby)', integrationLocation: 'server.ts -> /api/gateway/probe (HTTPS allowlist)', applicationUsage: 'Authenticated outbound HTTPS/WSS remote relay' },
    { variable: 'GEMINI_API_KEY', provider: 'Google Gemini API', kind: 'secret', configured: isSet('GEMINI_API_KEY'), effectiveDisplayValue: secretDisp('GEMINI_API_KEY'), integrationLocation: 'server.ts -> @google/genai test & /api/providers/infer', applicationUsage: 'Primary multimodal LLM, research, structured output & failover' },
    { variable: 'OPENROUTER_API_KEY', provider: 'OpenRouter Gateway', kind: 'secret', configured: isSet('OPENROUTER_API_KEY'), effectiveDisplayValue: secretDisp('OPENROUTER_API_KEY'), integrationLocation: 'server.ts -> /api/providers/openrouter/test & /api/providers/infer', applicationUsage: 'Multi-model LLM gateway & default routing fallback' },
    { variable: 'OPENROUTER_BASE_URL', provider: 'OpenRouter Gateway', kind: 'url', configured: isSet('OPENROUTER_BASE_URL'), effectiveDisplayValue: config.providerBaseUrls.openrouter, integrationLocation: 'src/lib/providerEngine.ts -> resolveSafeProviderBaseUrl', applicationUsage: 'Official OpenRouter API endpoint base URL' },
    { variable: 'GROQ_API_KEY', provider: 'Groq Inference & Whisper', kind: 'secret', configured: isSet('GROQ_API_KEY'), effectiveDisplayValue: secretDisp('GROQ_API_KEY'), integrationLocation: 'server.ts -> /api/providers/groq/test, /infer & /api/speech/stt', applicationUsage: 'Fast conversation LLM + cloud Whisper STT fallback' },
    { variable: 'GROQ_BASE_URL', provider: 'Groq Inference & Whisper', kind: 'url', configured: isSet('GROQ_BASE_URL'), effectiveDisplayValue: config.providerBaseUrls.groq, integrationLocation: 'src/lib/providerEngine.ts -> resolveSafeProviderBaseUrl', applicationUsage: 'Official Groq OpenAI-compatible base URL' },
    { variable: 'DEEPSEEK_API_KEY', provider: 'DeepSeek API', kind: 'secret', configured: isSet('DEEPSEEK_API_KEY'), effectiveDisplayValue: secretDisp('DEEPSEEK_API_KEY'), integrationLocation: 'server.ts -> /api/providers/deepseek/test & /api/providers/infer', applicationUsage: 'Complex reasoning & coding specialist router' },
    { variable: 'DEEPSEEK_BASE_URL', provider: 'DeepSeek API', kind: 'url', configured: isSet('DEEPSEEK_BASE_URL'), effectiveDisplayValue: config.providerBaseUrls.deepseek, integrationLocation: 'src/lib/providerEngine.ts -> resolveSafeProviderBaseUrl', applicationUsage: 'Official DeepSeek API base URL' },
    { variable: 'NVIDIA_API_KEY', provider: 'NVIDIA NIM API', kind: 'secret', configured: isSet('NVIDIA_API_KEY'), effectiveDisplayValue: secretDisp('NVIDIA_API_KEY'), integrationLocation: 'server.ts -> /api/providers/nvidia_nim/test & /api/providers/infer', applicationUsage: 'High-throughput open-weight LLM & embeddings' },
    { variable: 'NVIDIA_BASE_URL', provider: 'NVIDIA NIM API', kind: 'url', configured: isSet('NVIDIA_BASE_URL'), effectiveDisplayValue: config.providerBaseUrls.nvidia_nim, integrationLocation: 'src/lib/providerEngine.ts -> resolveSafeProviderBaseUrl', applicationUsage: 'Official NVIDIA NIM API base URL' },
    { variable: 'AIMLAPI_API_KEY', provider: 'AI/ML API', kind: 'secret', configured: isSet('AIMLAPI_API_KEY'), effectiveDisplayValue: secretDisp('AIMLAPI_API_KEY'), integrationLocation: 'server.ts -> /api/providers/aimlapi/test & /api/providers/infer', applicationUsage: 'Additional multi-model LLM & failover pool' },
    { variable: 'HUGGINGFACE_TOKEN', provider: 'Hugging Face Hub & Inference', kind: 'secret', configured: isSet('HUGGINGFACE_TOKEN'), effectiveDisplayValue: secretDisp('HUGGINGFACE_TOKEN'), integrationLocation: 'server.ts -> /api/providers/huggingface/test & /api/providers/infer', applicationUsage: 'Model discovery (Piper Urdu weights) & open-weight inference' },
    { variable: 'SARVAM_API_KEY', provider: 'Sarvam AI (Hinglish Speech)', kind: 'secret', configured: isSet('SARVAM_API_KEY'), effectiveDisplayValue: secretDisp('SARVAM_API_KEY'), integrationLocation: 'server.ts -> /api/providers/sarvam/test, /api/speech/stt & /tts', applicationUsage: 'Hinglish/Indian-language STT (Saarika) & TTS (Bulbul)' },
    { variable: 'GITHUB_TOKEN', provider: 'GitHub Official REST API', kind: 'secret', configured: isSet('GITHUB_TOKEN') || isSet('GITHUB_FINE_GRAINED_PAT'), effectiveDisplayValue: isSet('GITHUB_TOKEN') || isSet('GITHUB_FINE_GRAINED_PAT') ? 'Configured (server-only PAT)' : 'Not set in Secrets', integrationLocation: 'server.ts -> /api/integrations/github/summary & /providers/github/test', applicationUsage: 'Authorized repo, branch, commit & PR inspection' },
    { variable: 'VERCEL_TOKEN', provider: 'Vercel Platform API', kind: 'secret', configured: isSet('VERCEL_TOKEN'), effectiveDisplayValue: secretDisp('VERCEL_TOKEN'), integrationLocation: 'server.ts -> /api/integrations/vercel/summary & /providers/vercel/test', applicationUsage: 'Authorized project & deployment status inspection (read-only)' },
    { variable: 'ASSISTANT_NAME', provider: 'AYAT Companion Identity', kind: 'setting', configured: isSet('ASSISTANT_NAME'), effectiveDisplayValue: config.assistantName, integrationLocation: 'server.ts -> /api/config/runtime -> App.tsx Persona', applicationUsage: 'Dynamic companion display name across Studio UI' },
    { variable: 'OWNER_NAME', provider: 'AYAT Companion Identity', kind: 'setting', configured: isSet('OWNER_NAME'), effectiveDisplayValue: config.ownerName, integrationLocation: 'server.ts -> /api/config/runtime -> App.tsx Persona', applicationUsage: 'Dynamic owner call-name across Companion & Prompts' },
    { variable: 'DEFAULT_LLM_PROVIDER', provider: 'Provider Capability Router', kind: 'setting', configured: isSet('DEFAULT_LLM_PROVIDER'), effectiveDisplayValue: config.defaultLlmProvider, integrationLocation: 'server.ts -> /api/config/runtime -> selectProviderForTask', applicationUsage: 'Preferred default LLM provider when preserve-default is active' },
    { variable: 'DEFAULT_LLM_MODEL', provider: 'Provider Capability Router', kind: 'setting', configured: isSet('DEFAULT_LLM_MODEL'), effectiveDisplayValue: config.defaultLlmModel, integrationLocation: 'server.ts -> /api/config/runtime -> /api/providers/infer', applicationUsage: 'Preferred default LLM model identifier' },
    { variable: 'DEFAULT_TTS_PROVIDER', provider: 'Voice Laboratory & Speech', kind: 'setting', configured: isSet('DEFAULT_TTS_PROVIDER'), effectiveDisplayValue: config.defaultTtsProvider, integrationLocation: 'server.ts -> /api/config/runtime -> VoiceLabScreen', applicationUsage: 'Default Hinglish/Urdu speech synthesis engine' },
    { variable: 'DEFAULT_LANGUAGE_MODE', provider: 'Voice & Conversation Policy', kind: 'setting', configured: isSet('DEFAULT_LANGUAGE_MODE'), effectiveDisplayValue: config.defaultLanguageMode, integrationLocation: 'server.ts -> /api/config/runtime -> Hinglish/Urdu Guard', applicationUsage: 'Default spoken language (strictly Hinglish or Urdu)' },
    { variable: 'WAKE_WORD_ENABLED', provider: 'Wake-Word Subsystem', kind: 'setting', configured: isSet('WAKE_WORD_ENABLED'), effectiveDisplayValue: String(config.wakeWordEnabled), integrationLocation: 'server.ts -> /api/config/runtime -> VoiceLabScreen', applicationUsage: 'Controls default local openWakeWord activation state' },
    { variable: 'WAKE_WORD_PHRASE', provider: 'Wake-Word Subsystem', kind: 'setting', configured: isSet('WAKE_WORD_PHRASE'), effectiveDisplayValue: config.wakeWordPhrase, integrationLocation: 'server.ts -> /api/config/runtime -> VoiceLabScreen', applicationUsage: 'Active local wake-word trigger phrase' },
  ];
}
