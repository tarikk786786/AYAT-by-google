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
 * AYAT spoken-language contract:
 * Hinglish and Urdu (Urdu script + Roman Urdu) only.
 */
export type SpokenLanguage = 'hinglish' | 'urdu';

/**
 * Written text display & input languages supported by AYAT Studio.
 * Arabic writing support does not by itself enable Arabic speech.
 */
export type WrittenLanguage = 'hinglish' | 'hindi' | 'english' | 'urdu' | 'arabic';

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
  | 'application-factory'
  | 'capability-foundry'
  | 'app-library'
  | 'build-workspace'
  | 'mission-recorder'
  | 'verification-centre'
  | 'recovery-centre'
  | 'phase-tracker'
  | 'agents-observability'
  | 'automation-workflows';

export interface AgentPanelSummary {
  id: 'NOVA' | 'ORIN' | 'VESK' | 'LUMA' | 'KIRA' | 'DASH' | 'LOOP' | string;
  role: string;
  status: string;
  currentOperation: string;
  activeTask: string | null;
  assignedTools: string[];
  executionCount: number;
  lastDurationMs: number;
  lastError: string | null;
  events: Array<{ id: string; summary: string; status: string; timestamp: string }>;
}

export interface AgentTraceEvent {
  event_id: string;
  event_type: string;
  timestamp: string;
  source: string;
  status: string;
  task_id: string | null;
  payload: Record<string, unknown>;
  correlation_id: string;
}

export interface WorkflowNodeSpec {
  id: string;
  type: 'trigger' | 'condition' | 'agent' | 'tool' | 'approval' | 'delay';
  label: string;
  x: number;
  y: number;
}

export interface WorkflowEdgeSpec {
  id: string;
  source: string;
  target: string;
}

export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  status: string;
  updatedAt: string;
  nodes: WorkflowNodeSpec[];
  edges: WorkflowEdgeSpec[];
}

export interface AyatNotificationItem {
  id: string;
  kind: 'approval' | 'error' | 'info' | string;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
}

interface SampleMetadata {
  /** True only for seeded preview/demo fixtures, never for live runtime records. */
  isSample?: boolean;
}

export interface CanonicalEventEnvelope<T = Record<string, unknown>> extends SampleMetadata {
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
    | 'evolve_engine'
    | 'phase_engine'
    | 'studio_ui';
  type: string;
  schemaVersion: '1.0';
  correlationId: string;
  payload: T;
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
  ttsProvider: 'piper_local' | 'piper_urdu' | 'edge_tts' | 'vexyl' | 'sarvam_bulbul' | 'gemini_live';
  sttProvider: 'faster_whisper' | 'groq_whisper' | 'sarvam_saarika';
}

export interface ChatMessage extends SampleMetadata {
  id: string;
  sessionId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  language?: WrittenLanguage;
  timestamp: string;
  providerUsed?: string;
  toolActivity?: { name: string; status: 'completed' | 'blocked' | 'sample'; summary: string }[];
  memoryRefs?: string[];
}

export interface ToolManifest extends SampleMetadata {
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

export interface TaskRecord extends SampleMetadata {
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
}

export interface ResearchSession extends SampleMetadata {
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
}

export interface DesktopWindowItem extends SampleMetadata {
  id: string;
  appName: string;
  title: string;
  displayId: string;
  state: 'focused' | 'open' | 'minimized';
  pid: number;
}

export interface HardwareSnapshot extends SampleMetadata {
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
}

export interface IntegrationConnector extends SampleMetadata {
  id: string;
  name: string;
  protocol: string;
  status: 'connected' | 'not_configured' | 'requires_approval' | 'disconnected' | 'configured_unverified';
  scopes: string[];
  policyNotice: string;
  writeRequiresConfirmation: boolean;
  envVarName?: string;
  lastSync: string | null;
}

export interface PairedDevice extends SampleMetadata {
  id: string;
  name: string;
  platform: 'Android' | 'iOS' | 'Windows Desktop' | 'Web Tablet';
  trustLevel: 'owner_verified' | 'read_only' | 'pending_challenge' | 'revoked';
  lastSeen: string;
  remoteMicGranted: boolean;
  pushCategories: string[];
  activeSession: boolean;
  revokedAt?: string | null;
  createdAt?: string;
}

export interface MemoryRecord extends SampleMetadata {
  id: string;
  category: 'preference' | 'fact' | 'project' | 'relationship' | 'routine';
  summary: string;
  provenance: string;
  timestamp: string;
  confidence: number;
  retentionDays: number | 'indefinite';
  secretsExcluded: boolean;
}

export interface PermissionRule {
  id: string;
  capability: string;
  tier: 'read_only' | 'reversible' | 'external' | 'irreversible';
  policy: 'allow' | 'ask_every_time' | 'deny';
  scope: string;
}

export interface ApprovalRequest extends SampleMetadata {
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
}

export interface BackupSnapshot extends SampleMetadata {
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
}

export interface UpdateRelease extends SampleMetadata {
  version: string;
  channel: 'stable' | 'beta' | 'nightly';
  publishedAt: string;
  sha256: string;
  signatureStatus: 'verified' | 'unverified' | 'sample';
  rollbackAvailable: boolean;
  notes: string[];
}

export interface DailyProposal extends SampleMetadata {
  id: string;
  title: string;
  category: 'repository' | 'provider' | 'security_advisory' | 'license_change';
  sourceUrl: string;
  score: number;
  license: string;
  summary: string;
  benchmarkNote: string;
  decision: 'pending' | 'approved_for_review' | 'deferred' | 'rejected';
}

export interface AyatSkillRecord {
  id: string;
  name: string;
  domain: string;
  ownerAgent: string;
  buildTimeOnly: boolean;
  summary: string;
}

export interface CodingAgentRecord extends SampleMetadata {
  id: string;
  role: string;
  branch: string;
  ownedPaths: string[];
  state: 'idle' | 'queued' | 'review_required';
  lastReport: string;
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

export interface PhaseLastRunRecord {
  runId: string;
  status: string;
  verified: boolean;
  latencyMs: number;
  executedAt: string;
  output?: Record<string, unknown>;
}

export interface PhaseBackendMetadata {
  capabilityKey: string;
  module: string;
  tools: string[];
  endpoints: string[];
  dbTables: string[];
  requiresWindowsHost: boolean;
  requiresExternalCredentials: boolean;
  handlerRegistered: boolean;
  lastRun?: PhaseLastRunRecord | null;
}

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
  backend?: PhaseBackendMetadata;
}

export interface PhaseMatrixStats {
  tested: number;
  implemented: number;
  prototype: number;
  notStarted: number;
  blocked: number;
}

export interface UnifiedSearchHit {
  domain: 'memory' | 'document' | 'task' | 'skill' | 'audit' | 'tool' | 'phase';
  id: string;
  phase?: number;
  title: string;
  subtitle: string;
  screen: ScreenId;
}

export interface SupervisorErrorItem {
  id: string;
  source: string;
  severity: string;
  tier: number;
  summary: string;
  resolutionAction: string;
  status: 'open' | 'resolved';
  createdAt: string;
  resolvedAt: string | null;
}

export interface SupervisorDiagnosticsPayload {
  ok: boolean;
  dbIntegrity: string;
  backupDirWritable: boolean;
  openDefects: number;
  openErrorsCount: number;
  repairTiersPolicy: Record<string, string>;
  errorInbox: SupervisorErrorItem[];
}

export interface AppearanceConfig {
  // Brand-first accents. 'gold' is the AYAT default (Champagne Gold #C5A46D);
  // the rest are Appearance presets. NOTE: legacy values 'cyan'|'violet'|'blue'
  // existed with mismatched colors (cyan rendered gold) — migrated in App.tsx.
  accent: 'gold' | 'emerald' | 'ivory' | 'cyan' | 'violet' | 'blue';
  orbLayout: 'core_3d' | 'command_hud' | 'compact_orb' | 'avatar_core' | 'minimal';
  glowIntensity: 'low' | 'balanced' | 'high';
  particlesEnabled: boolean;
  audioReactive: boolean;
  density: 'comfortable' | 'dense';
  reducedMotion: boolean;
  uiDirection: 'ltr' | 'rtl' | 'auto';
  // Low-power mode: slower telemetry polls, hidden-tab polling paused.
  // Persisted with the rest of appearance; defaults off (full fidelity).
  lowPowerMode?: boolean;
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

export interface ScheduleDraft {
  name: string;
  action: string;
  channel: string;
  cronExpr?: string;
  remindAt?: string;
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
  lastStatus?: string | null;
  lastError?: string | null;
}

export interface ScheduleRunReport {
  at: string;
  status: string | null;
  error: string | null;
  tools: {
    executionId: string;
    tool: string;
    status: string;
    verified: boolean;
    output: Record<string, unknown>;
    error: string | null;
  }[];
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
  status: 'live_available' | 'configured_unverified' | 'blocked_by_external_credentials' | 'requires_windows_local_host';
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

export interface SystemHealthPayload {
  ok: boolean;
  gatewayOk: boolean;
  pythonRuntimeOk: boolean;
  executionMode: string;
  schemaVersion: number | null;
  dbIntegrity: string;
  counts: Record<string, number>;
  runtimeEnvironment: 'cloud_preview' | 'local_host';
  configuredCloudProviders: string[];
  components: {
    gateway: { status: string; uptimeSec: number };
    pythonRuntime: {
      status: string;
      pid: number | null;
      executable: string;
      version: string;
      venvActive: boolean;
      restartCount: number;
      uptimeMs: number;
    };
    database: { status: string; schemaVersion: number | null; integrity: string };
    aiBrain: { status: string; authority: string; configuredProviders: string[] };
    voiceEngine: { status: string; hardwareAudio: string };
    toolRegistry: { status: string };
    mcpConnectivity: { status: string; registeredServers: number; connectedServers: number };
    taskWorker: { running?: boolean; ticks?: number; processed?: number; lastTickAt?: string | null };
    windowsAutomation: { status?: string; emergencyStopped?: boolean };
  };
  timestamp: string;
}

export interface WorkerStatusPayload {
  ok: boolean;
  worker?: {
    running: boolean;
    ticks?: number;
    processed?: number;
    processedSchedules?: number;
    workerId?: string;
    lastTickAt?: string | null;
    pendingOrRunning?: number;
  };
}

export interface ToolExecutionHistoryItem {
  executionId: string;
  toolName: string;
  arguments: Record<string, unknown>;
  status: string;
  verified: boolean;
  output?: Record<string, unknown>;
  latencyMs: number;
  error?: string | null;
  createdAt: string;
}

export interface VoiceDiagnosticsDetails {
  state: VoiceState;
  spokenLanguage?: SpokenLanguage;
  vadEngine?: string;
  threshold?: number;
  minSpeechMs?: number;
  minSilenceMs?: number;
  maxSpeechS?: number;
  echoRejectionFloor?: number;
  wakeWordEnabled?: boolean;
  wakeWordPhrase?: string;
  bargeInEnabled?: boolean;
  bargeInCount?: number;
  queuedAudioChunks?: number;
  platform?: string;
  windowsHardwareVerified?: boolean;
  note?: string;
  audioHardware?: {
    status: string;
    sounddeviceInstalled?: boolean;
    fasterWhisperInstalled?: boolean;
    openwakewordInstalled?: boolean;
    inputDevices?: string[];
    outputDevices?: string[];
  };
}

export interface LocalSpeechStatus {
  sttReady?: boolean;
  whisperInstalled?: boolean;
  whisperModelExists?: boolean;
  piperExecutableAvailable?: boolean;
  tts?: {
    ready?: boolean;
    hinglishReady?: boolean;
    hindiReady?: boolean;
    englishReady?: boolean;
    urduReady?: boolean;
    configured?: boolean;
  };
}

export interface VoiceStatusPayload {
  ok: boolean;
  voice?: VoiceDiagnosticsDetails;
  speech?: LocalSpeechStatus;
  error?: string;
}

export type AutonomyMode = 'manual' | 'assisted' | 'supervised' | 'autonomous';

export interface ControlPolicyRule {
  targetId: string;
  targetType: string;
  decision: 'allow' | 'ask_every_time' | 'deny';
  scope: string;
  updatedAt: string;
}

export interface ExecutionBudgets {
  autonomyMode: AutonomyMode;
  maxLlmCallsSession: number;
  maxTokensDay: number;
  maxExecutionTimeoutSeconds: number;
  maxConcurrentTasks: number;
  sessionLlmCalls: number;
  dailyTokensUsed: number;
  emergencyLocked: boolean;
  lockedReason: string;
  updatedAt: string;
}

export interface ControlCheckpoint {
  id: string;
  label: string;
  state: Record<string, unknown>;
  createdAt: string;
}

export interface ControlPlaneStatusPayload {
  ok: boolean;
  autonomyMode: AutonomyMode;
  budgets: ExecutionBudgets;
  policies: ControlPolicyRule[];
  domainAllowlist: string[];
  workspaceRoot: string;
  highImpactActions: string[];
  emergencyLocked: boolean;
  lockedReason: string;
  checkpoints: ControlCheckpoint[];
  error?: string;
}

export interface ComputerControlDetails {
  platform: string;
  windowsHost: boolean;
  emergencyStopped: boolean;
  libraries?: {
    pywinauto: boolean;
    playwright: boolean;
    pyautogui: boolean;
  };
  status: string;
  historyCount: number;
}

export interface ComputerDiagnosticsPayload {
  ok: boolean;
  computerControl?: ComputerControlDetails;
}

export interface OwnerAuthStatusPayload {
  ok: boolean;
  protectionActive: boolean;
  envPasscodeConfigured: boolean;
  claimedInDb: boolean;
  authenticated: boolean;
}

export interface EngineeringSkillItem {
  id: string;
  name: string;
  version: number;
  versions: string[];
  domain: string;
  path: string;
  activationKeywords: string[];
  validationCmd: string;
  passRate: number;
  runCount: number;
  status: string;
  updatedAt: string;
}

export interface EngineeringAgentItem {
  id: string;
  role: string;
  name: string;
  specialty: string;
  responsibilities: string[];
  fileGlobs: string[];
  skills: string[];
  activeTaskId: string | null;
  runsCount: number;
  successCount: number;
  status: string;
  lockedFiles: string[];
  updatedAt: string;
}

export interface EngineeringDefectItem {
  id: string;
  category: string;
  severity: string;
  filePath: string;
  lineNum: number;
  summary: string;
  status: string;
  runId: string | null;
  detectedAt: string;
  resolvedAt: string | null;
}

export interface EngineeringRunItem {
  id: string;
  title: string;
  objective: string;
  phase: string;
  autonomyLevel: number;
  branchOrWorktree: string;
  assignedAgents: string[];
  selectedSkills: string[];
  handoffs: { from: string; to: string; contract: string }[];
  status: string;
  preMetrics: Record<string, unknown>;
  postMetrics: Record<string, unknown>;
  patchSummary: string;
  rollbackSnapshotPath: string;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EngineeringLessonItem {
  id: string;
  runId: string;
  initialProblem: string;
  agentRole: string;
  skillsUsed: string[];
  failedApproaches: string[];
  successfulApproach: string;
  metricsDelta: Record<string, unknown>;
  lessonText: string;
  verified: boolean;
  createdAt: string;
}

export interface ReleaseCandidateItem {
  id: string;
  runId: string;
  versionTag: string;
  branchOrWorktree: string;
  testPassRate: number;
  buildOk: boolean;
  rollbackAvailable: boolean;
  status: string;
  notes: string;
  createdAt: string;
}

export interface EvolutionOverviewPayload {
  ok: boolean;
  autonomyLevel: number;
  autonomyLevels: Record<string, { label: string; mutatesWorkspace: boolean; requiresApproval: boolean }>;
  architecture: {
    workspaceRoot: string;
    gitPresent: boolean;
    schemaVersion: number;
    sqliteTables: string[];
    frontend: { screens: string[]; components: string[]; libs: string[] };
    gateway: { entry: string | null; routeCount: number; routes: { method: string; path: string }[] };
    pythonRuntime: { moduleCount: number; modules: string[]; tests: string[] };
    dependencies: { dependencies: number; devDependencies: number };
    installedDiskSkills: string[];
    scannedAt: string;
  };
  defects: EngineeringDefectItem[];
  skills: EngineeringSkillItem[];
  agents: EngineeringAgentItem[];
  runs: EngineeringRunItem[];
  lessons: EngineeringLessonItem[];
  releaseCandidates: ReleaseCandidateItem[];
  pipeline?: {
    paused: boolean;
    weeklyEnabled: boolean;
    intervalHours: number;
    lastRunAt: string | null;
    nextRunAt: string | null;
    activeRunId: string | null;
    installedVersion: string;
    lastOutcome: string | null;
  };
  lastBackgroundScanAt: string | null;
}

/** Live Application / Capability Factory records from the Python runtime (never sample fixtures). */
export interface FactorySandboxStatus {
  ok: boolean;
  available: boolean;
  engine: string | null;
  dockerPath?: string | null;
  podmanPath?: string | null;
  networkDefault: string;
  hostSecretsExposed: boolean;
  status: string;
  message: string;
}

export interface FactoryVerificationStep {
  id: string;
  status: string;
  detail: unknown;
}

export interface FactoryVerificationReport {
  reportId: string;
  createdAt: string;
  overall: string;
  releaseApproved: boolean;
  releaseApprovedAt?: string;
  releaseNote?: string;
  steps: FactoryVerificationStep[];
  sandbox?: FactorySandboxStatus;
}

export interface FactoryBuildRecord {
  buildId: string;
  workspaceId: string;
  status: string;
  startedAt: string;
  finishedAt?: string;
  network: string;
  hostSecretsExposed: boolean;
  nonRoot: boolean;
  limits: Record<string, unknown>;
  logs: { at: string; level: string; message: string }[];
  artifacts: unknown[];
  sourceFiles: unknown[];
  cancellable?: boolean;
  cancelled?: boolean;
}

export interface FactoryProposal {
  id: string;
  kind: 'application' | 'capability' | string;
  title: string;
  objective: string;
  summary?: string;
  category: string;
  requirements: string[];
  dependencies: string[];
  requestedPermissions: string[];
  status: string;
  lifecycle?: string;
  executionStatus: string;
  executionAllowed: boolean;
  version?: number;
  versions?: Record<string, unknown>[];
  build?: FactoryBuildRecord | null;
  verification?: FactoryVerificationReport | null;
  preview?: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
  decision?: Record<string, unknown> | null;
  history?: Record<string, unknown>[];
}

export interface FactoryCapabilityManifest {
  id: string;
  name: string;
  description: string;
  category: string;
  protocol: string;
  version: string;
  source: string;
  provenance: string;
  license: string;
  licenseClass: string;
  dependencies: string[];
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  requiredPermissions: string[];
  supportedPlatforms: string[];
  testResults: Record<string, unknown>;
  securityStatus: string;
  installationStatus: string;
  activationStatus: string;
  live: boolean;
  toolRegistryLinked: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FactoryMissionEvent {
  id: string;
  kind: string;
  summary: string;
  correlationId: string;
  taskId?: string | null;
  status: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface FactoryActionContract {
  id: string;
  objective: string;
  preconditions: string[];
  requiredCapabilities: string[];
  executionSteps: string[];
  dependencies: string[];
  permissionRequirements: string[];
  resourceBudget: Record<string, unknown>;
  deadline?: string | null;
  timeoutSec: number;
  verificationCriteria: string[];
  recoveryStrategy: string;
  expectedDeliverables: string[];
  validated: boolean;
  dispatchAllowed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FactoryOverviewPayload {
  ok: boolean;
  sandbox: FactorySandboxStatus;
  counts: {
    proposals: number;
    capabilities: number;
    missions: number;
    contracts: number;
    byStatus: Record<string, number>;
  };
  watermark: string;
  authority: string;
  executionPolicy: string;
}

export interface FactoryRecoveryPayload {
  ok: boolean;
  generatedAt: string;
  classifications: Record<string, number>;
  failureCount: number;
  blockedProposalCount: number;
  recoveryProposals: { id: string; proposal: string; severity: string; autoApply: boolean }[];
  escalation: string;
}

