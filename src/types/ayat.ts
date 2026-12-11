export type ConnectionMode = 'local' | 'paired_remote' | 'preview';

export type ConnectionStatus = 'connected' | 'disconnected' | 'reconnecting' | 'error';

export type VoiceState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'interrupting'
  | 'executing'
  | 'completed'
  | 'recovering'
  | 'error'
  | 'offline'
  | 'reconnecting';

/**
 * AYAT mandatory spoken-language contract:
 * Only Hinglish (Hindi-English code-switching) and Urdu (Urdu script + Roman Urdu).
 */
export type SpokenLanguage = 'hinglish' | 'urdu';

/**
 * Written text display & input languages supported by AYAT Studio.
 * Adding Arabic writing support never alters the spoken Hinglish/Urdu policy.
 */
export type WrittenLanguage = 'hinglish' | 'urdu' | 'arabic';

export type ScreenId =
  | 'command-center'
  | 'conversation'
  | 'voice-lab'
  | 'provider-hub'
  | 'credentials'
  | 'tools-mcp'
  | 'task-center'
  | 'research-center'
  | 'desktop-control'
  | 'browser-automation'
  | 'notifications-scheduler'
  | 'multi-display'
  | 'companion-avatar'
  | 'appearance'
  | 'hardware-system'
  | 'media-display'
  | 'integrations'
  | 'phone-devices'
  | 'memory-center'
  | 'permissions-security'
  | 'audit-logs'
  | 'backup-recovery'
  | 'updates-reliability'
  | 'daily-intelligence'
  | 'developer-workforce'
  | 'phase-tracker';

export interface CanonicalEventEnvelope<T = Record<string, unknown>> {
  eventId: string;
  timestamp: string;
  sessionId: string;
  taskId: string | null;
  source:
    | 'ayat_runtime'
    | 'gateway'
    | 'voice_pipeline'
    | 'provider_router'
    | 'permission_engine'
    | 'studio_ui';
  type: string;
  schemaVersion: '1.0';
  correlationId: string;
  payload: T;
  isSample?: boolean;
}

export type ProviderCategory =
  | 'llm'
  | 'stt'
  | 'tts'
  | 'vad'
  | 'wake_word'
  | 'vision'
  | 'search'
  | 'embeddings'
  | 'developer_platform';

export type ProviderCostTier = 'local_free' | 'free_tier' | 'limited_free' | 'paid';

export type ProviderSelectionStatus = 'selected' | 'optional' | 'deferred';

export type ProviderHealthState =
  | 'healthy'
  | 'degraded'
  | 'unreachable'
  | 'not_configured'
  | 'local_runtime_only'
  | 'untested';

export interface ProviderRegistryItem {
  id: string;
  name: string;
  vendor: string;
  categories: ProviderCategory[];
  selectionStatus: ProviderSelectionStatus;
  selectionReason: string;
  costTier: ProviderCostTier;
  rateLimits: string;
  officialEndpoint: string;
  envVarName: string | null;
  secondaryEnvVarNames?: string[];
  localFirst: boolean;
  enabled: boolean;
  priority: number;
  models: string[];
  languages: string[];
  capabilities: string[];
  integrationLocation: string;
  permissions: string;
  health: ProviderHealthState;
  configuredInEnv: boolean;
  lastTestedAt: string | null;
  lastLatencyMs: number | null;
  lastTestMessage: string;
  circuitState?: 'closed' | 'open' | 'half_open';
  lastAuthResult?: 'authenticated' | 'failed' | 'not_configured' | 'local_only' | 'untested';
  requestsTotal?: number;
  requestsSucceeded?: number;
  requestsFailed?: number;
  estimatedTokens?: number;
  lastSuccessAt?: string | null;
  lastError?: string | null;
  discoveredModels?: string[];
  activeBaseUrl?: string;
  isSample?: boolean;
}

export interface ProviderHealthCheckResponse {
  providerId: string;
  ok: boolean;
  health: ProviderHealthState;
  latencyMs: number | null;
  statusCode: number | null;
  message: string;
  checkedAt: string;
  modelCount?: number;
  identity?: string;
}

export interface VadSettings {
  engine: 'silero_vad' | 'energy_fallback';
  threshold: number;
  minSpeechMs: number;
  minSilenceMs: number;
  maxSpeechS: number;
  bargeInEnabled: boolean;
  wakeWordEnabled: boolean;
  wakeWordPhrase: string;
  spokenLanguage: SpokenLanguage;
  ttsProvider: 'piper_urdu' | 'edge_tts' | 'vexyl' | 'sarvam_bulbul' | 'gemini_live';
  sttProvider: 'faster_whisper' | 'groq_whisper' | 'sarvam_saarika';
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  language?: WrittenLanguage;
  timestamp: string;
  providerUsed?: string;
  toolActivity?: { name: string; status: 'completed' | 'blocked' | 'sample'; summary: string }[];
  memoryRefs?: string[];
  isSample?: boolean;
}

export interface ToolManifest {
  id: string;
  name: string;
  category: 'Core' | 'Voice' | 'Research' | 'Desktop' | 'MCP' | 'Connector' | 'Developer';
  protocol: 'native_python' | 'mcp_stdio' | 'mcp_http' | 'official_rest';
  installState: 'installed' | 'available' | 'disabled' | 'requires_local_runtime';
  version: string;
  license: string;
  compatibility: 'Windows Local' | 'Cross-Platform' | 'Gateway Safe';
  permissionTier: 'read_only' | 'reversible' | 'external' | 'irreversible';
  enabled: boolean;
  description: string;
  lastLog?: string;
  isSample?: boolean;
}

export type TaskLifecycleState =
  | 'queued'
  | 'planning'
  | 'running'
  | 'waiting_permission'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface TaskRecord {
  id: string;
  title: string;
  objective: string;
  state: TaskLifecycleState;
  progress: number;
  checkpoint: string;
  updatedAt: string;
  assignedAgent: string;
  requiresApprovalAction?: string;
  logs: string[];
  artifacts: string[];
  isSample?: boolean;
}

export interface ResearchSession {
  id: string;
  objective: string;
  createdAt: string;
  status: 'complete' | 'in_progress' | 'contradictions_flagged';
  planSteps: string[];
  sources: {
    id: string;
    title: string;
    domain: string;
    publishedDate: string;
    credibility: 'high' | 'medium' | 'verify';
    quotation: string;
  }[];
  contradictions: string[];
  synthesis: string;
  isSample?: boolean;
}

export interface DesktopWindowItem {
  id: string;
  appName: string;
  title: string;
  displayId: string;
  state: 'focused' | 'open' | 'minimized';
  pid: number;
  isSample?: boolean;
}

export interface HardwareSnapshot {
  profile: 'Lite' | 'Standard' | 'High';
  cpuModel: string;
  cpuPercent: number;
  ramUsedGb: number;
  ramTotalGb: number;
  gpuName: string;
  vramUsedGb: number;
  vramTotalGb: number;
  diskFreeGb: number;
  batteryPercent: number | null;
  networkStatus: string;
  ollamaRequired: boolean;
  displays: { id: string; label: string; resolution: string; primary: boolean }[];
  audioInputs: string[];
  audioOutputs: string[];
  isSample?: boolean;
}

export interface IntegrationConnector {
  id: string;
  name: string;
  protocol: string;
  status: 'connected' | 'not_configured' | 'requires_approval' | 'disconnected' | 'configured_unverified';
  scopes: string[];
  policyNotice: string;
  writeRequiresConfirmation: boolean;
  envVarName?: string;
  lastSync: string | null;
  isSample?: boolean;
}

export interface PairedDevice {
  id: string;
  name: string;
  platform: 'Android' | 'iOS' | 'Windows Desktop' | 'Web Tablet';
  trustLevel: 'owner_verified' | 'read_only' | 'pending_challenge';
  lastSeen: string;
  remoteMicGranted: boolean;
  pushCategories: string[];
  activeSession: boolean;
  isSample?: boolean;
}

export interface MemoryRecord {
  id: string;
  category: 'preference' | 'fact' | 'project' | 'relationship' | 'routine';
  summary: string;
  provenance: string;
  timestamp: string;
  confidence: number;
  retentionDays: number | 'indefinite';
  secretsExcluded: boolean;
  isSample?: boolean;
}

export interface PermissionRule {
  id: string;
  capability: string;
  tier: 'read_only' | 'reversible' | 'external' | 'irreversible';
  policy: 'allow' | 'ask_every_time' | 'deny';
  scope: string;
}

export interface ApprovalRequest {
  id: string;
  actionType:
    | 'send_message'
    | 'send_email'
    | 'delete_data'
    | 'desktop_control'
    | 'apply_update'
    | 'revoke_device'
    | 'emergency_lock'
    | 'expand_scope';
  title: string;
  description: string;
  target: string;
  riskTier: 'external' | 'irreversible' | 'admin';
  requestedBy: string;
  requestedAt: string;
  status: 'pending' | 'approved' | 'rejected';
  isSample?: boolean;
}

export interface BackupSnapshot {
  id: string;
  createdAt: string;
  encrypted: boolean;
  cipher: string;
  sizeMb: number;
  sha256: string;
  integrityVerified: boolean;
  restoreDrillPassed: boolean;
  includes: string[];
  excludes: string[];
  isSample?: boolean;
}

export interface UpdateRelease {
  version: string;
  channel: 'stable' | 'beta' | 'nightly';
  publishedAt: string;
  sha256: string;
  signatureStatus: 'verified' | 'unverified' | 'sample';
  rollbackAvailable: boolean;
  notes: string[];
  isSample?: boolean;
}

export interface DailyProposal {
  id: string;
  title: string;
  category: 'repository' | 'provider' | 'security_advisory' | 'license_change';
  sourceUrl: string;
  score: number;
  license: string;
  summary: string;
  benchmarkNote: string;
  decision: 'pending' | 'approved_for_review' | 'deferred' | 'rejected';
  isSample?: boolean;
}

export interface AyatSkillRecord {
  id: string;
  name: string;
  domain: string;
  ownerAgent: string;
  buildTimeOnly: boolean;
  summary: string;
}

export interface CodingAgentRecord {
  id: string;
  role: string;
  branch: string;
  ownedPaths: string[];
  state: 'idle' | 'queued' | 'review_required';
  lastReport: string;
  isSample?: boolean;
}

export type PhaseGroup =
  | 'Phases 1–5 · Core Foundation'
  | 'Phases 6–10 · Companion Experience'
  | 'Phases 11–15 · Intelligence & Planning'
  | 'Phases 16–20 · Autonomy & Trust'
  | 'Phases 21–33 · Expanded Architecture'
  | 'Phases 34–60 · Universal Capabilities'
  | 'Phases 61–75 · Integration & Launch'
  | 'Phases 76–92 · Cross-Cutting & Governance';

export type PhaseStatus =
  | 'Not started'
  | 'Existing / needs audit'
  | 'In progress'
  | 'Prototype only'
  | 'Implemented / unverified'
  | 'Tested'
  | 'Hardware verified'
  | 'Blocked'
  | 'Complete';

export interface PhaseRecord {
  phase: number;
  title: string;
  group: PhaseGroup;
  purpose: string;
  markLviiiRelevance: 'Direct adaptation' | 'Partial pattern' | 'AYAT unique' | 'Reference only';
  adaptationStrategy: string;
  status: PhaseStatus;
  studioCoverage: string;
  evidence: string;
  knownLimitations: string;
  optional?: boolean;
  buildTimeOnly?: boolean;
}

export interface AppearanceConfig {
  accent: 'cyan' | 'violet' | 'blue';
  orbLayout: 'core_3d' | 'command_hud' | 'compact_orb' | 'avatar_core' | 'minimal';
  glowIntensity: 'low' | 'balanced' | 'high';
  particlesEnabled: boolean;
  audioReactive: boolean;
  density: 'comfortable' | 'dense';
  reducedMotion: boolean;
  uiDirection: 'ltr' | 'rtl' | 'auto';
}

export interface PersonaConfig {
  assistantName: string;
  ownerName: string;
  warmth: number;
  playfulness: number;
  affection: number;
  formality: number;
  verbosity: number;
  proactiveCheckIns: boolean;
  transparentAiDisclosure: true;
  expressionState: 'calm' | 'attentive' | 'thinking' | 'warm' | 'focused';
}

export interface ScheduleRecord {
  id: string;
  name: string;
  cronExpr: string;
  action: string;
  channel: string;
  enabled: boolean;
  lastRunAt: string | null;
  nextRunAt: string | null;
  isSample?: boolean;
}

export interface McpServerRecord {
  id: string;
  name: string;
  transport: 'mcp_stdio' | 'mcp_http';
  endpoint: string;
  status: string;
  capabilities: string[];
  lastCheckedAt: string | null;
  lastMessage: string;
}

export interface RuntimeCapabilityItem {
  id: string;
  label: string;
  status: 'live_available' | 'blocked_by_external_credentials' | 'requires_windows_local_host';
  detail: string;
}

export interface SystemMetricsSnapshot {
  ok: boolean;
  source: 'gateway_cloud_container_live' | 'local_host_live';
  windowsDesktopConnected: boolean;
  platform: string;
  arch: string;
  hostname: string;
  cpuModel: string;
  cpuCores: number;
  cpuPercent: number;
  ramUsedGb: number;
  ramTotalGb: number;
  gatewayRssMb: number;
  uptimeSec: number;
  nodeVersion: string;
  ollamaRequired: boolean;
  checkedAt: string;
}

