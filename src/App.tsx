import { AlertTriangle, X } from 'lucide-react';
import { motion } from 'motion/react';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { ApprovalModal } from './components/ApprovalModal.tsx';
import { CommandPalette } from './components/CommandPalette.tsx';
import { ToastCenter, type ToastItem } from './components/ToastCenter.tsx';
import { ConnectionModal } from './components/ConnectionModal.tsx';
import { CopilotDrawer } from './components/CopilotDrawer.tsx';
import { DEFAULT_DESKTOP_LAYOUT, readDesktopLayout, resolveDesktopStartScreen, saveDesktopLayout } from './components/hud/desktopLayout.ts';
import { ScreenErrorBoundary } from './components/hud/ScreenErrorBoundary.tsx';
import { HUDNav } from './components/hud/HUDNav.tsx';
import { CameraAwareness } from './components/CameraAwareness.tsx';
import { HUDTelemetry } from './components/hud/HUDTelemetry.tsx';

import { OwnerAuthModal } from './components/OwnerAuthModal.tsx';
import { NAV_ITEMS } from './components/Sidebar.tsx';
import {
  DEFAULT_PERMISSION_RULES,
  DEFAULT_PROVIDER_CATALOG,
} from './data/registryCatalog.ts';
import {
  clearConversationHistory,
  type CompanionProfilePreset,
  type CompanionStateData,
  connectMcpServer,
  createApprovalRequest,
  createLiveBackup,
  createScheduleRecord,
  createTaskRecord,
  decideApproval,
  deleteMemoryRecord,
  deleteScheduleRecord,
  disconnectMcpServer,
  executeComputerControlAction,
  executeRuntimeTool,
  exportMemoriesJson,
  fetchApprovals,
  fetchAuditEvents,
  fetchAuthStatus,
  fetchBackups,
  fetchCompanionProfiles,
  fetchCompanionState,
  fetchComputerControlDiagnostics,
  fetchComputerDiagnostics,
  fetchControlPlaneStatus,
  fetchConversationHistory,
  fetchGatewayHealth,
  fetchLiveIntegrations,
  listComputerControlWindows,
  fetchMcpServers,
  fetchMemories,
  fetchRuntimeCapabilities,
  fetchRuntimeConfig,
  fetchRuntimeTools,
  fetchSchedules,
  fetchServerProviders,
  fetchSystemHealth,
  fetchSystemMetrics,
  fetchTasks,
  fetchToolHistory,
  fetchVoiceStatus,
  fetchWorkerStatus,
  getAuthenticatedWsUrl,
  streamSseEvents,
  type FetchSseHandle,
  mergeCanonicalEvents,
  onOwnerAuthRequired,
  onOwnerTokenChange,
  probeMcpServerAuthed,
  resetControlUsage,
  resetProviderCircuit,
  resumeComputerControl,
  resumeControlPlane,
  selectPreferredProvider,
  setActiveConnectionContext,
  setAutonomyMode,
  setControlPolicy,
  storeMemoryRecord,
  streamChatMessage,
  testServerProvider,
  toggleScheduleRecord,
  transitionTaskRecord,
  triggerCompanionGreeting,
  triggerEmergencyStopAll,
  triggerVoiceBargeIn,
  updateCompanionStateAuthed,
  updateExecutionBudgets,
  updateMemoryRecord,
  verifyAllServerProviders,
  verifyLiveBackup,
} from './lib/ayatClient.ts';
import { formatMemoryMarkdown } from './lib/memoryMarkdown.ts';
import type { DynamicAppConfig, EnvVariableReportRow } from './lib/providerEngine.ts';
import { CommandCenterScreen } from './screens/CommandCenterScreen.tsx';
import { ConversationScreen } from './screens/ConversationScreen.tsx';
import { VoiceLabScreen } from './screens/VoiceLabScreen.tsx';
import { useShallow } from 'zustand/react/shallow';
import { useAyatStore } from './store/useAyatStore.ts';
import type {
  AppearanceConfig,
  ApprovalRequest,
  AutonomyMode,
  BackupSnapshot,
  CanonicalEventEnvelope,
  ChatMessage,
  ComputerDiagnosticsPayload,
  ConnectionMode,
  ConnectionStatus,
  ControlPlaneStatusPayload,
  IntegrationConnector,
  McpServerRecord,
  MemoryRecord,
  OwnerAuthStatusPayload,
  PersonaConfig,
  ProviderRegistryItem,
  ScheduleRecord,
  ScreenId,
  SystemHealthPayload,
  TaskRecord,
  ToolExecutionHistoryItem,
  VoiceStatusPayload,
  WorkerStatusPayload,
  WrittenLanguage,
} from './types/ayat.ts';

const HUDStage = lazy(() =>
  import('./components/hud/HUDStage.tsx').then((m) => ({ default: m.HUDStage })),
);
const AppearanceStudioScreen = lazy(() =>
  import('./screens/ExperienceScreens.tsx').then((m) => ({ default: m.AppearanceStudioScreen })),
);
const CompanionAvatarScreen = lazy(() =>
  import('./screens/ExperienceScreens.tsx').then((m) => ({ default: m.CompanionAvatarScreen })),
);
const HardwareSystemScreen = lazy(() =>
  import('./screens/ExperienceScreens.tsx').then((m) => ({ default: m.HardwareSystemScreen })),
);
const MediaDisplayScreen = lazy(() =>
  import('./screens/ExperienceScreens.tsx').then((m) => ({ default: m.MediaDisplayScreen })),
);
const AuditLogsScreen = lazy(() =>
  import('./screens/NewFeatureScreens.tsx').then((m) => ({ default: m.AuditLogsScreen })),
);
const BrowserAutomationScreen = lazy(() =>
  import('./screens/NewFeatureScreens.tsx').then((m) => ({ default: m.BrowserAutomationScreen })),
);
const MultiDisplayScreen = lazy(() =>
  import('./screens/NewFeatureScreens.tsx').then((m) => ({ default: m.MultiDisplayScreen })),
);
const NotificationsSchedulerScreen = lazy(() =>
  import('./screens/NewFeatureScreens.tsx').then((m) => ({ default: m.NotificationsSchedulerScreen })),
);
const BackupRecoveryScreen = lazy(() =>
  import('./screens/OperationsScreens.tsx').then((m) => ({ default: m.BackupRecoveryScreen })),
);
const DailyIntelligenceScreen = lazy(() =>
  import('./screens/OperationsScreens.tsx').then((m) => ({ default: m.DailyIntelligenceScreen })),
);
const DeveloperWorkforceScreen = lazy(() =>
  import('./screens/OperationsScreens.tsx').then((m) => ({ default: m.DeveloperWorkforceScreen })),
);
const UpdatesReliabilityScreen = lazy(() =>
  import('./screens/OperationsScreens.tsx').then((m) => ({ default: m.UpdatesReliabilityScreen })),
);
const FactoryScreens = lazy(() =>
  import('./screens/FactoryScreens.tsx').then((m) => ({ default: m.FactoryScreens })),
);
const PhaseTrackerScreen = lazy(() =>
  import('./screens/PhaseTrackerScreen.tsx').then((m) => ({ default: m.PhaseTrackerScreen })),
);
const AgentsObservabilityScreen = lazy(() =>
  import('./screens/AgentsObservabilityScreen.tsx').then((m) => ({ default: m.AgentsObservabilityScreen })),
);
const AutomationWorkflowScreen = lazy(() =>
  import('./screens/AutomationWorkflowScreen.tsx').then((m) => ({ default: m.AutomationWorkflowScreen })),
);
const ProviderHubScreen = lazy(() =>
  import('./screens/ProviderHubScreen.tsx').then((m) => ({ default: m.ProviderHubScreen })),
);
const IntegrationsScreen = lazy(() =>
  import('./screens/TrustAndDataScreens.tsx').then((m) => ({ default: m.IntegrationsScreen })),
);
const MemoryCenterScreen = lazy(() =>
  import('./screens/TrustAndDataScreens.tsx').then((m) => ({ default: m.MemoryCenterScreen })),
);
const PermissionsSecurityScreen = lazy(() =>
  import('./screens/TrustAndDataScreens.tsx').then((m) => ({ default: m.PermissionsSecurityScreen })),
);
const PhoneDevicesScreen = lazy(() =>
  import('./screens/TrustAndDataScreens.tsx').then((m) => ({ default: m.PhoneDevicesScreen })),
);
const DesktopControlScreen = lazy(() =>
  import('./screens/WorkspaceScreens.tsx').then((m) => ({ default: m.DesktopControlScreen })),
);
const ResearchCenterScreen = lazy(() =>
  import('./screens/WorkspaceScreens.tsx').then((m) => ({ default: m.ResearchCenterScreen })),
);
const TaskCenterScreen = lazy(() =>
  import('./screens/WorkspaceScreens.tsx').then((m) => ({ default: m.TaskCenterScreen })),
);
const ToolsMcpScreen = lazy(() =>
  import('./screens/WorkspaceScreens.tsx').then((m) => ({ default: m.ToolsMcpScreen })),
);

const APPEARANCE_STORAGE_KEY = 'ayat_studio_appearance_v2';

const POLL_INTERVAL_MS = 15_000;
const LOW_POWER_POLL_INTERVAL_MS = 60_000;

const DEFAULT_APPEARANCE: AppearanceConfig = {
  accent: 'gold', // Champagne Gold — AYAT brand default (was mislabeled 'cyan')
  orbLayout: 'avatar_core',
  glowIntensity: 'balanced',
  particlesEnabled: true,
  audioReactive: true,
  density: 'comfortable',
  reducedMotion: false,
  lowPowerMode: false,
  uiDirection: 'ltr',
};

const DEFAULT_PERSONA: PersonaConfig = {
  assistantName: 'AYAT',
  ownerName: 'Tarik',
  warmth: 78,
  playfulness: 45,
  affection: 62,
  formality: 38,
  verbosity: 52,
  proactiveCheckIns: true,
  transparentAiDisclosure: true,
  expressionState: 'attentive',
};

export default function App() {
  const [desktopLayout, setDesktopLayout] = useState(readDesktopLayout);
  const [activeScreen, setActiveScreen] = useState<ScreenId>(() => resolveDesktopStartScreen(window.location.search, desktopLayout.startScreen));
  const [highlightPhase, setHighlightPhase] = useState<number | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [connectionModalOpen, setConnectionModalOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const reminderSessionStartedAt = useRef(Date.now());
  const announcedReminders = useRef(new Set<string>());

  const [connectionMode, setConnectionMode] = useState<ConnectionMode>('preview');
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');
  const [localUrl, setLocalUrl] = useState('http://127.0.0.1:8000');
  const [pairedUrl, setPairedUrl] = useState('');
  const [runtimeNotice, setRuntimeNotice] = useState('Checking AYAT Integration Gateway status...');
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);

  useEffect(() => {
    setActiveConnectionContext({
      mode: connectionMode,
      status: connectionStatus,
      localUrl,
      pairedUrl,
    });
  }, [connectionMode, connectionStatus, localUrl, pairedUrl]);

  const {
    voiceState,
    audioLevel,
    realtimeTransport,
    capabilities,
    systemMetrics,
    setVoiceState,
    setAudioLevel,
    setRealtimeTransport,
    setCapabilities,
    setSystemMetrics,
  } = useAyatStore(useShallow((state) => ({
    voiceState: state.voiceState,
    audioLevel: activeScreen === 'voice-lab' ? 0 : state.audioLevel,
    realtimeTransport: state.realtimeTransport,
    capabilities: state.capabilities,
    systemMetrics: state.systemMetrics,
    setVoiceState: state.setVoiceState,
    setAudioLevel: state.setAudioLevel,
    setRealtimeTransport: state.setRealtimeTransport,
    setCapabilities: state.setCapabilities,
    setSystemMetrics: state.setSystemMetrics,
  })));

  const [appearance, setAppearance] = useState<AppearanceConfig>(() => {
    try {
      const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
      if (!raw) return DEFAULT_APPEARANCE;
      const parsed = { ...DEFAULT_APPEARANCE, ...JSON.parse(raw) } as AppearanceConfig;
      // Migrate legacy mislabeled accents to honest brand equivalents:
      // old 'cyan' rendered gold, old 'violet' rendered emerald, old 'blue' rendered mint.
      const legacyAccentMap: Record<string, AppearanceConfig['accent']> = {
        cyan: 'gold',
        violet: 'emerald',
        blue: 'cyan',
      };
      if (legacyAccentMap[parsed.accent]) parsed.accent = legacyAccentMap[parsed.accent];
      return parsed;
    } catch {
      return DEFAULT_APPEARANCE;
    }
  });
  const [persona, setPersona] = useState<PersonaConfig>(DEFAULT_PERSONA);
  const [companionMeta, setCompanionMeta] = useState<Partial<CompanionStateData> | null>(null);
  const [companionProfiles, setCompanionProfiles] = useState<CompanionProfilePreset[]>([]);
  const [emotions20, setEmotions20] = useState<string[]>([]);
  const [greetingResult, setGreetingResult] = useState<{
    ok: boolean;
    suppressed?: boolean;
    reason?: string;
    slot?: string;
    language?: string;
    greeting?: string;
  } | null>(null);
  const [companionSyncStatus, setCompanionSyncStatus] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  // Authoritative Server Provider Registry & Dynamic Runtime Configuration
  const [providers, setProviders] = useState<ProviderRegistryItem[]>(DEFAULT_PROVIDER_CATALOG);
  const [selectedProviderId, setSelectedProviderId] = useState<string>('');
  const [runtimeConfig, setRuntimeConfig] = useState<DynamicAppConfig | null>(null);
  const [envVariables, setEnvVariables] = useState<EnvVariableReportRow[]>([]);
  const [testingIds, setTestingIds] = useState<Record<string, boolean>>({});
  const [verifyingAll, setVerifyingAll] = useState(false);
  const [isStreamingChat, setIsStreamingChat] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  // Mirrors of appearance for the long-lived bootstrap effect (poll cadence
  // + hidden-tab skip without restarting the whole effect on toggle).
  const appearanceRef = useRef(appearance);
  appearanceRef.current = appearance;
  const lowPowerRef = useRef(Boolean(appearance.lowPowerMode));
  lowPowerRef.current = Boolean(appearance.lowPowerMode);

  // Multi-session conversations
  const [sessionIds, setSessionIds] = useState<string[]>(['primary', 'research', 'coding']);
  const [activeSessionId, setActiveSessionId] = useState<string>('primary');
  const activeSessionRef = useRef<string>('primary');
  activeSessionRef.current = activeSessionId;

  // Live SQLite & Python Daemon Domain State
  const [liveMessages, setLiveMessages] = useState<ChatMessage[]>([]);
  const [liveMemories, setLiveMemories] = useState<MemoryRecord[]>([]);
  const [liveTasks, setLiveTasks] = useState<TaskRecord[]>([]);
  const [liveSchedules, setLiveSchedules] = useState<ScheduleRecord[]>([]);
  const [liveBackups, setLiveBackups] = useState<BackupSnapshot[]>([]);
  const [liveRuntimeTools, setLiveRuntimeTools] = useState<
    { name: string; description: string; riskTier: string; enabled: boolean }[]
  >([]);
  const [toolHistory, setToolHistory] = useState<ToolExecutionHistoryItem[]>([]);
  const [liveMcpServers, setLiveMcpServers] = useState<McpServerRecord[]>([]);
  const [liveIntegrations, setLiveIntegrations] = useState<IntegrationConnector[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [events, setEvents] = useState<CanonicalEventEnvelope[]>([]);
  const [activeApproval, setActiveApproval] = useState<ApprovalRequest | null>(null);

  // Live System Telemetry, Control Plane & Auth
  const [systemHealth, setSystemHealth] = useState<SystemHealthPayload | null>(null);
  const [workerStatus, setWorkerStatus] = useState<WorkerStatusPayload | null>(null);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatusPayload | null>(null);
  const [computerDiag, setComputerDiag] = useState<ComputerDiagnosticsPayload | null>(null);
  const [computerControlDiagnostics, setComputerControlDiagnostics] = useState<{
    ok?: boolean;
    computerControl?: {
      platform: string;
      windowsHost: boolean;
      emergencyStopped: boolean;
      libraries?: { pywinauto: boolean; playwright: boolean; pyautogui: boolean };
      status: string;
      historyCount: number;
    } | null;
  } | null>(null);
  const [computerControlWindows, setComputerControlWindows] = useState<{
    ok?: boolean;
    windows?: { id: string; appName: string; title: string; displayId: string; state: string; pid: number }[];
    count?: number;
    error?: string;
  } | null>(null);
  const [authStatus, setAuthStatus] = useState<OwnerAuthStatusPayload | null>(null);
  const [controlPlane, setControlPlane] = useState<ControlPlaneStatusPayload | null>(null);
  const [cameraStopVersion, setCameraStopVersion] = useState(0);
  const [statusBanner, setStatusBanner] = useState<{
    tone: 'info' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const auth = await fetchAuthStatus();
      if (auth.ok) setAuthStatus(auth);
    } catch (err) {
      setStatusBanner({
        tone: 'warning',
        text: `Auth status check unavailable: ${err instanceof Error ? err.message : 'gateway unreachable'}`,
      });
    }
  }, []);

  const updateEmbeddedConnection = useCallback((healthy: boolean) => {
    setConnectionMode(healthy ? 'local' : 'preview');
    setConnectionStatus(healthy ? 'connected' : 'disconnected');
  }, []);

  const hydrateLiveRuntime = useCallback(
    async (targetSessionId?: string) => {
      const sessId = targetSessionId ?? activeSessionRef.current;

      const [
        taskRes,
        auditRes,
        histRes,
        capRes,
        metRes,
        healthRes,
        workerRes,
        voiceRes,
        aprRes,
        companionRes,
        authRes,
        cpRes,
      ] = await Promise.allSettled([
        fetchTasks(),
        fetchAuditEvents(120),
        fetchConversationHistory(sessId),
        fetchRuntimeCapabilities(),
        fetchSystemMetrics(),
        fetchSystemHealth(),
        fetchWorkerStatus(),
        fetchVoiceStatus(),
        fetchApprovals(),
        fetchCompanionState(),
        fetchAuthStatus(),
        fetchControlPlaneStatus(),
      ]);

      if (taskRes.status === 'fulfilled' && taskRes.value.ok)
        setLiveTasks(taskRes.value.tasks ?? []);
      if (auditRes.status === 'fulfilled' && auditRes.value.ok) {
        setEvents((prev) => mergeCanonicalEvents(prev, auditRes.value.events ?? []));
      }
      if (histRes.status === 'fulfilled' && histRes.value.ok && activeSessionRef.current === sessId)
        setLiveMessages(histRes.value.messages ?? []);
      if (capRes.status === 'fulfilled' && capRes.value.ok)
        setCapabilities(capRes.value.capabilities ?? []);
      if (metRes.status === 'fulfilled' && metRes.value.ok)
        setSystemMetrics(metRes.value);
      if (healthRes.status === 'fulfilled' && healthRes.value.ok) {
        setSystemHealth(healthRes.value);
        updateEmbeddedConnection(
          healthRes.value.runtimeEnvironment === 'local_host' && healthRes.value.pythonRuntimeOk,
        );
      } else {
        updateEmbeddedConnection(false);
      }
      if (workerRes.status === 'fulfilled' && workerRes.value.ok)
        setWorkerStatus(workerRes.value);
      if (voiceRes.status === 'fulfilled' && voiceRes.value.ok)
        setVoiceStatus(voiceRes.value);
      if (aprRes.status === 'fulfilled' && aprRes.value.ok)
        setApprovals(aprRes.value.approvals ?? []);
      if (companionRes.status === 'fulfilled' && companionRes.value.ok && companionRes.value.companion) {
        const c = companionRes.value.companion;
        setCompanionMeta(c);
        setPersona((prev) => ({
          ...prev,
          warmth: c.warmth ?? prev.warmth,
          playfulness: c.humor ?? prev.playfulness,
          affection: c.affection ?? c.expressiveness ?? prev.affection,
          formality: c.formality ?? prev.formality,
          proactiveCheckIns: (c.proactivity ?? 50) >= 50,
        }));
      }
      if (authRes.status === 'fulfilled' && authRes.value.ok)
        setAuthStatus(authRes.value);
      if (cpRes.status === 'fulfilled' && cpRes.value.ok)
        setControlPlane(cpRes.value);
    },
    [setCapabilities, setSystemMetrics, updateEmbeddedConnection],
  );

  const loadScreenRuntime = useCallback(async (screen: ScreenId, isCurrent: () => boolean) => {
    const requests: Promise<unknown>[] = [];
    if (screen === 'memory-center') {
      requests.push(fetchMemories().then((r) => { if (isCurrent() && r.ok) setLiveMemories(r.records ?? []); }));
    }
    if (screen === 'notifications-scheduler') {
      requests.push(fetchSchedules().then((r) => { if (isCurrent() && r.ok) setLiveSchedules(r.schedules ?? []); }));
    }
    if (screen === 'backup-recovery') {
      requests.push(fetchBackups().then((r) => { if (isCurrent() && r.ok) setLiveBackups(r.snapshots ?? []); }));
    }
    if (screen === 'tools-mcp') {
      requests.push(
        fetchRuntimeTools().then((r) => { if (isCurrent() && r.ok) setLiveRuntimeTools(r.tools ?? []); }),
        fetchToolHistory(30).then((r) => { if (isCurrent() && r.ok) setToolHistory(r.history ?? []); }),
      );
    }
    if (screen === 'tools-mcp' || screen === 'browser-automation') {
      requests.push(fetchMcpServers().then((r) => { if (isCurrent() && r.ok) setLiveMcpServers(r.servers ?? []); }));
    }
    if (screen === 'integrations') {
      requests.push(fetchLiveIntegrations().then((r) => { if (isCurrent() && r.ok) setLiveIntegrations(r.connectors ?? []); }));
    }
    if (screen === 'desktop-control' || screen === 'browser-automation' || screen === 'multi-display' || screen === 'media-display') {
      requests.push(fetchComputerDiagnostics().then((r) => { if (isCurrent() && r.ok) setComputerDiag(r); }));
    }
    if (screen === 'desktop-control') {
      requests.push(
        fetchComputerControlDiagnostics().then((r) => { if (isCurrent()) setComputerControlDiagnostics(r ?? null); }),
        listComputerControlWindows().then((r) => { if (isCurrent()) setComputerControlWindows(r ?? null); }),
      );
    }
    if (screen === 'companion-avatar') {
      requests.push(fetchCompanionProfiles().then((r) => {
        if (isCurrent() && r.ok) {
          setCompanionProfiles(r.profiles ?? []);
          setEmotions20(r.emotions ?? []);
        }
      }));
    }
    await Promise.allSettled(requests);
  }, []);

  useEffect(() => {
    let active = true;
    let revision = 0;
    const refresh = () => {
      const current = ++revision;
      void loadScreenRuntime(activeScreen, () => active && current === revision);
    };
    const unsubscribe = onOwnerTokenChange(refresh);
    refresh();
    return () => {
      active = false;
      unsubscribe();
    };
  }, [activeScreen, loadScreenRuntime]);

  const scheduleRunCount = workerStatus?.worker?.processedSchedules;
  const scheduleWorkerId = workerStatus?.worker?.workerId;
  useEffect(() => {
    if (scheduleRunCount === undefined) return;
    let current = true;
    void fetchSchedules().then((result) => {
      if (!current || !result.ok) return;
      const schedules = result.schedules ?? [];
      setLiveSchedules(schedules);
      const due: ToastItem[] = [];
      for (const schedule of schedules) {
        if (
          schedule.lastStatus !== 'reminder_due' ||
          !schedule.lastRunAt ||
          Date.parse(schedule.lastRunAt) < reminderSessionStartedAt.current ||
          announcedReminders.current.has(schedule.id)
        ) continue;
        announcedReminders.current.add(schedule.id);
        due.push({ id: schedule.id, kind: 'info', title: schedule.name, message: schedule.action });
      }
      if (due.length) setToasts((previous) => [...due, ...previous]);
    }).catch(() => {
      // A disconnected gateway will be refreshed after the next worker update.
    });
    return () => { current = false; };
  }, [scheduleRunCount, scheduleWorkerId]);

  // Persist lightweight UI appearance preferences and apply logical UI direction
  useEffect(() => {
    try {
      localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(appearance));
    } catch {
      // Ignore storage quota errors
    }
    document.documentElement.dataset.reducedMotion = String(appearance.reducedMotion);
    document.documentElement.dataset.lowPowerMode = String(Boolean(appearance.lowPowerMode));
    document.documentElement.dir = appearance.uiDirection === 'rtl' ? 'rtl' : 'ltr';
    document.documentElement.dataset.uiDirection = appearance.uiDirection;
  }, [appearance]);

  useEffect(() => {
    if (greetingResult) return;
    void triggerCompanionGreeting({ language: 'hinglish' })
      .then((res) => {
        if (res.ok && res.greeting) setGreetingResult(res);
      })
      .catch(() => {
        // Greeting stays unavailable until the companion runtime answers.
      });
  }, [greetingResult]);

  // Keyboard shortcuts: Ctrl+K / Cmd+K for Command Palette, Escape closes modals/drawers
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
        setConnectionModalOpen(false);
        setAuthModalOpen(false);
        setCopilotOpen(false);
        setActiveApproval(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Bootstrap gateway health, runtime config, server providers, live telemetry + WS/SSE
  useEffect(() => {
    let active = true;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let reconnectAttempt = 0;

    void hydrateLiveRuntime();

    fetchGatewayHealth()
      .then((h) => {
        if (!active) return;
        setRuntimeNotice(h.notice);
        setLocalUrl(h.localAyatUrl);
        setLastSyncAt(h.lastCheckedAt);
      })
      .catch(() => {
        if (!active) return;
        setRuntimeNotice('Gateway health endpoint unreachable.');
      });

    fetchRuntimeConfig()
      .then((res) => {
        if (!active) return;
        setRuntimeConfig(res.config);
        setEnvVariables(res.variables);
        setLocalUrl(res.config.ayatLocalUrl);
        if (res.config.ayatPairedRelayUrl) setPairedUrl(res.config.ayatPairedRelayUrl);
        if (res.config.defaultLlmProvider) {
          setSelectedProviderId((prev) => prev || res.config.defaultLlmProvider);
        }
        setPersona((prev) => ({
          ...prev,
          assistantName: res.config.assistantName || prev.assistantName,
          ownerName: res.config.ownerName || prev.ownerName,
        }));
      })
      .catch((err) => {
        if (!active) return;
        setStatusBanner({
          tone: 'warning',
          text: `Runtime configuration load failed: ${err instanceof Error ? err.message : 'gateway unreachable'}`,
        });
      });

    fetchServerProviders()
      .then((res) => {
        if (!active) return;
        setProviders(res.providers);
        setLastSyncAt(res.checkedAt);
      })
      .catch((err) => {
        if (!active) return;
        setStatusBanner({
          tone: 'warning',
          text: `Provider registry load failed: ${err instanceof Error ? err.message : 'gateway unreachable'}`,
        });
      });

    const pollInterval = setInterval(() => {
      if (!active) return;
      // Low-power: skip polling entirely while the tab is hidden.
      if (lowPowerRef.current && document.visibilityState !== 'visible') return;
      void Promise.allSettled([
        fetchSystemHealth().then((h) => {
          if (!active) return;
          if (h.ok) setSystemHealth(h);
          updateEmbeddedConnection(h.ok && h.runtimeEnvironment === 'local_host' && h.pythonRuntimeOk);
        }),
        fetchWorkerStatus().then((w) => w.ok && setWorkerStatus(w)),
        fetchSystemMetrics().then((m) => m.ok && setSystemMetrics(m)),
        fetchControlPlaneStatus().then((cp) => cp.ok && setControlPlane(cp)),
      ]).then((results) => {
        // Honest pill: if the health probe itself failed this tick, the
        // host is no longer reachable — clear the latched "connected".
        if (!active) return;
        const health = results[0];
        if (health.status === 'rejected') {
          updateEmbeddedConnection(false);
          setRealtimeTransport('disconnected');
        }
      });
    }, appearanceRef.current.lowPowerMode ? LOW_POWER_POLL_INTERVAL_MS : POLL_INTERVAL_MS);

    let sse: FetchSseHandle | null = null;

    const stopSseFallback = () => {
      if (sse) {
        sse.abort();
        sse = null;
      }
    };

    const startSseFallback = () => {
      if (!active || sse) return;
      // Fetch-based SSE so the owner Bearer token travels as a header,
      // never in the URL (server rejects query tokens).
      sse = streamSseEvents(
        '/api/gateway/events',
        (data) => {
          if (!active) return;
          setConnectionStatus('connected');
          try {
            const envelope = JSON.parse(data) as CanonicalEventEnvelope;
            if (envelope?.eventId) {
              setRealtimeTransport('sse_connected');
              setEvents((prev) => mergeCanonicalEvents(prev, [envelope]));
              setLastSyncAt(envelope.timestamp);
            }
          } catch {
            // Ignore malformed SSE frame
          }
        },
        () => {
          if (!active) return;
          sse = null;
          setRealtimeTransport('disconnected');
          setConnectionStatus('disconnected');
          // Retry after a beat (WS reconnect loop is also running).
          reconnectTimer = setTimeout(() => {
            if (active) startSseFallback();
          }, 5_000);
        },
      );
    };

    const connectRealtime = () => {
      if (!active) return;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
      stopSseFallback();

      const connectWs = () => {
        if (!active) return;
        try {
          const ws = new WebSocket(getAuthenticatedWsUrl('/api/gateway/ws'));
          wsRef.current = ws;

          ws.onopen = () => {
            if (!active) return;
            reconnectAttempt = 0;
            stopSseFallback();
            setConnectionStatus('connected');
            setRealtimeTransport('ws_connected');
            ws.send(JSON.stringify({ type: 'ping' }));
          };

          ws.onmessage = (evt) => {
            if (!active) return;
            try {
              const envelope = JSON.parse(String(evt.data)) as CanonicalEventEnvelope;
              if (envelope?.eventId) {
                setEvents((prev) => mergeCanonicalEvents(prev, [envelope]));
                setLastSyncAt(envelope.timestamp);
                if (
                  envelope.type === 'companion.updated' &&
                  envelope.payload &&
                  typeof envelope.payload === 'object' &&
                  'companion' in envelope.payload
                ) {
                  setCompanionMeta(envelope.payload.companion as Partial<CompanionStateData>);
                }
                if (envelope.type.startsWith('control_plane.')) {
                  void fetchControlPlaneStatus().then((cp) => {
                    if (cp.ok) setControlPlane(cp);
                  });
                }
              }
            } catch {
              // Ignore malformed WS message
            }
          };

          ws.onclose = () => {
            if (!active) return;
            wsRef.current = null;
            // Socket is gone: the pill must not keep claiming "connected"
            // while only the SSE fallback (if it opens) proves liveness.
            setConnectionStatus('reconnecting');
            setRealtimeTransport('reconnecting');
            startSseFallback();
            reconnectAttempt = Math.min(reconnectAttempt + 1, 4);
            const delayMs = Math.min(1000 * 2 ** reconnectAttempt, 10_000);
            reconnectTimer = setTimeout(connectWs, delayMs);
          };

          ws.onerror = () => {
            if (!active) return;
            setConnectionStatus('reconnecting');
            setRealtimeTransport('reconnecting');
            startSseFallback();
          };
        } catch {
          setRealtimeTransport('reconnecting');
          startSseFallback();
        }
      };

      connectWs();
    };

    connectRealtime();

    const unsubAuthReq = onOwnerAuthRequired(() => {
      setAuthModalOpen(true);
    });
    const unsubToken = onOwnerTokenChange(() => {
      reconnectAttempt = 0;
      void hydrateLiveRuntime();
      connectRealtime();
    });

    return () => {
      active = false;
      unsubAuthReq();
      unsubToken();
      clearInterval(pollInterval);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
      stopSseFallback();
    };
  }, [hydrateLiveRuntime, setRealtimeTransport, setSystemMetrics, updateEmbeddedConnection]);

  // Forward voice state updates over live WebSocket when connected
  useEffect(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'voice.state_change', payload: { state: voiceState } }));
    }
  }, [voiceState]);

  const pushAuditEvent = (type: string, payload: Record<string, unknown>) => {
    const env: CanonicalEventEnvelope = {
      eventId: `ui-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      sessionId: activeSessionId,
      taskId: null,
      source: 'studio_ui',
      type,
      schemaVersion: '1.0',
      correlationId: `corr-${Date.now()}`,
      payload,
    };
    setEvents((prev) => mergeCanonicalEvents(prev, [env]));
  };

  const handleSelectSession = async (sessionId: string) => {
    setActiveSessionId(sessionId);
    try {
      const hist = await fetchConversationHistory(sessionId);
      if (hist.ok) {
        setLiveMessages(hist.messages ?? []);
      } else {
        setStatusBanner({ tone: 'warning', text: `Unable to load history for session "${sessionId}".` });
      }
    } catch (err) {
      setLiveMessages([]);
      setStatusBanner({
        tone: 'error',
        text: `Failed to fetch session "${sessionId}": ${err instanceof Error ? err.message : 'gateway unreachable'}`,
      });
    }
  };

  const handleCreateSession = (sessionId: string) => {
    const normalized = sessionId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-');
    if (!normalized) return;
    setSessionIds((prev) => (prev.includes(normalized) ? prev : [...prev, normalized]));
    void handleSelectSession(normalized);
  };

  const handleSelectPreferredProvider = async (providerId: string) => {
    setSelectedProviderId(providerId);
    try {
      const res = await selectPreferredProvider(providerId);
      if (!res.ok) {
        setStatusBanner({ tone: 'warning', text: `Provider preference "${providerId}" applied locally; backend sync rejected.` });
      }
      pushAuditEvent('provider.preferred_selected', { providerId });
    } catch (err) {
      setStatusBanner({
        tone: 'warning',
        text: `Failed to persist provider selection "${providerId}": ${err instanceof Error ? err.message : 'network error'}`,
      });
    }
  };

  const handleTestProvider = async (providerId: string, force = false) => {
    setTestingIds((prev) => ({ ...prev, [providerId]: true }));
    try {
      const result = await testServerProvider(providerId, force);
      setProviders((prev) =>
        prev.map((p) =>
          p.id === providerId
            ? {
                ...p,
                health: result.health,
                lastTestedAt: result.checkedAt,
                lastLatencyMs: result.latencyMs,
                lastTestMessage: result.message,
              }
            : p,
        ),
      );
      pushAuditEvent('provider.tested', {
        providerId,
        ok: result.ok,
        health: result.health,
        latencyMs: result.latencyMs,
      });
    } finally {
      setTestingIds((prev) => ({ ...prev, [providerId]: false }));
    }
  };

  const handleVerifyAllProviders = async () => {
    setVerifyingAll(true);
    try {
      const res = await verifyAllServerProviders();
      setProviders(res.providers);
      setLastSyncAt(res.verifiedAt);
      pushAuditEvent('providers.verify_all', {
        checked: res.results.length,
        healthy: res.results.filter((r) => r.ok).length,
      });
    } finally {
      setVerifyingAll(false);
    }
  };

  const handleResetCircuit = async (providerId: string) => {
    await resetProviderCircuit(providerId);
    const refreshed = await fetchServerProviders();
    setProviders(refreshed.providers);
    pushAuditEvent('provider.circuit_reset', { providerId });
  };

  const handleCycleUiDirection = () => {
    const order: AppearanceConfig['uiDirection'][] = ['ltr', 'rtl', 'auto'];
    const idx = order.indexOf(appearance.uiDirection);
    const next = order[(idx + 1) % order.length];
    setAppearance((prev) => ({ ...prev, uiDirection: next }));
  };

  const handleCancelChatStream = () => {
    if (chatAbortRef.current) {
      chatAbortRef.current.abort();
      chatAbortRef.current = null;
    }
    setIsStreamingChat(false);
    setVoiceState('idle');
  };

  const handleSendMessage = async (content: string, language: WrittenLanguage) => {
    if (chatAbortRef.current) {
      chatAbortRef.current.abort();
    }
    const controller = new AbortController();
    chatAbortRef.current = controller;

    const targetSession = activeSessionId;
    const isCurrentRequest = () => chatAbortRef.current === controller;
    const tempUserId = `msg-u-${Date.now()}`;
    const tempAsstId = `msg-a-${Date.now() + 1}`;
    const now = new Date().toISOString();

    setLiveMessages((prev) => [
      ...prev,
      {
        id: tempUserId,
        sessionId: targetSession,
        role: 'user',
        content,
        language,
        timestamp: now,
      },
      {
        id: tempAsstId,
        sessionId: targetSession,
        role: 'assistant',
        content: '',
        language,
        timestamp: now,
        providerUsed: 'Streaming...',
      },
    ]);
    setIsStreamingChat(true);
    setVoiceState('thinking');

    let accumulated = '';
    let completedReply: ChatMessage | null = null;
    const reportChatError = (errMsg: string) => {
      setLiveMessages((prev) =>
        prev.map((m) =>
          m.id === tempAsstId
            ? {
                ...m,
                role: 'system',
                content: accumulated
                  ? `${accumulated}\n\n[${errMsg}]`
                  : `Live inference error: ${errMsg}`,
                providerUsed: 'Gateway Error',
              }
            : m,
        ),
      );
      if (isCurrentRequest()) setVoiceState('error');
    };
    try {
      await streamChatMessage(
        {
          message: content,
          language,
          sessionId: targetSession,
          manualProviderId: selectedProviderId || null,
        },
        {
          onMeta: (meta) => {
            if (meta.memoryRefs.length > 0) {
              setLiveMessages((prev) =>
                prev.map((m) => (m.id === tempAsstId ? { ...m, memoryRefs: meta.memoryRefs } : m)),
              );
            }
          },
          onDelta: (delta) => {
            if (!isCurrentRequest()) return;
            setVoiceState('speaking');
            accumulated += delta.text;
            const providerLabel = delta.providerId
              ? `${delta.providerId}${delta.model ? ` (${delta.model})` : ''}`
              : 'Python AI Brain';
            setLiveMessages((prev) =>
              prev.map((m) =>
                m.id === tempAsstId
                  ? { ...m, content: accumulated, providerUsed: providerLabel }
                  : m,
              ),
            );
          },
          onDone: (done) => {
            setLiveMessages((prev) =>
              prev.map((m) =>
                m.id === tempAsstId
                  ? {
                      ...done.assistantMessage,
                      memoryRefs: done.memoryRefs,
                    }
                  : m,
              ),
            );
            if (!isCurrentRequest()) return;
            completedReply = done.assistantMessage;
            if (done.languagePolicy?.ok === false) {
              setStatusBanner({
                tone: 'warning',
                text: `AYAT kept the model reply, but it still sits outside the Hinglish/Urdu language rule (${done.languagePolicy.reason ?? 'language policy'}).`,
              });
            } else if (done.languagePolicy?.corrected) {
              setStatusBanner({
                tone: 'info',
                text: 'AYAT rewrote the reply so it stays in the selected Hinglish or Urdu language.',
              });
            }
            setVoiceState('idle');
            void fetchAuditEvents(80).then((a) => {
              if (a.ok) setEvents((prev) => mergeCanonicalEvents(prev, a.events ?? []));
            });
            void fetchControlPlaneStatus().then((cp) => {
              if (cp.ok) setControlPlane(cp);
            });
          },
          onError: reportChatError,
          onCancelled: () => {
            setLiveMessages((prev) =>
              prev.map((m) =>
                m.id === tempAsstId
                  ? {
                      ...m,
                      content: accumulated
                        ? `${accumulated}\n\n[Generation cancelled by owner]`
                        : '[Generation cancelled by owner]',
                      providerUsed: 'Cancelled',
                    }
                  : m,
              ),
            );
            if (isCurrentRequest()) setVoiceState('idle');
          },
          onInterrupted: (reason) => {
            setLiveMessages((prev) =>
              prev.map((m) =>
                m.id === tempAsstId
                  ? {
                      ...m,
                      content: accumulated
                        ? `${accumulated}\n\n[Response interrupted: ${reason}]`
                        : `[Response interrupted: ${reason}]`,
                      providerUsed: 'Interrupted',
                    }
                  : m,
              ),
            );
            if (isCurrentRequest()) {
              setStatusBanner({
                tone: 'warning',
                text: `Chat stream interrupted before completion (${reason}). Partial text preserved.`,
              });
              setVoiceState('idle');
            }
          },
        },
        controller.signal,
      );
    } catch {
      reportChatError('Chat connection failed. Please try again.');
    } finally {
      if (chatAbortRef.current === controller) {
        chatAbortRef.current = null;
        setIsStreamingChat(false);
      }
    }
    return completedReply;
  };

  const handleClearSession = async () => {
    await clearConversationHistory(activeSessionId);
    setLiveMessages([]);
    pushAuditEvent('conversation.cleared', { sessionId: activeSessionId });
  };

  const handleTriggerBargeIn = async () => {
    try {
      const out = await triggerVoiceBargeIn('studio_barge_in');
      const v = await fetchVoiceStatus();
      if (v.ok) setVoiceStatus(v);
      pushAuditEvent('voice.barge_in_requested', {
        interrupted: out.result?.interrupted ?? false,
        status: out.result?.status ?? 'unknown',
        flushedChunks: out.result?.flushedChunks ?? 0,
        ttsCancelled: out.result?.ttsCancelled ?? false,
        simulated: false,
      });
    } catch (err) {
      setStatusBanner({
        tone: 'warning',
        text: `Barge-in request failed: ${err instanceof Error ? err.message : 'voice runtime unreachable'}`,
      });
    }
  };

  const handleOpenApprovalRequest = async (req: ApprovalRequest) => {
    try {
      const res = await createApprovalRequest({
        id: req.id,
        actionType: req.actionType,
        title: req.title,
        description: req.description,
        target: req.target,
        riskTier: req.riskTier,
        requestedBy: req.requestedBy,
      });
      if (res.ok && res.approval) {
        const refreshed = await fetchApprovals().catch(() => null);
        if (refreshed?.ok) setApprovals(refreshed.approvals ?? []);
        setActiveApproval(res.approval);
      } else {
        setStatusBanner({
          tone: 'error',
          text: res.error ?? 'Failed to persist approval request in SQLite.',
        });
      }
    } catch (err) {
      setStatusBanner({
        tone: 'error',
        text: `Unable to create persistent approval: ${err instanceof Error ? err.message : 'gateway error'}`,
      });
    }
  };

  const handleApproveAction = async (id: string) => {
    const target = approvals.find((a) => a.id === id) ?? activeApproval;
    try {
      const decisionRes = await decideApproval(id, 'approved');
      if (!decisionRes.ok) {
        setStatusBanner({
          tone: 'error',
          text: decisionRes.error ?? `Approval "${id}" could not be recorded.`,
        });
        return;
      }
    } catch (err) {
      setStatusBanner({
        tone: 'error',
        text: `Approval decision request failed: ${err instanceof Error ? err.message : 'gateway error'}`,
      });
      return;
    }

    const refreshedApprovals = await fetchApprovals().catch(() => null);
    if (refreshedApprovals?.ok) {
      setApprovals(refreshedApprovals.approvals ?? []);
    } else {
      setApprovals((prev) =>
        prev.map((a) => (a.id === id ? { ...a, status: 'approved' as const } : a)),
      );
    }

    if (target?.actionType === 'delete_data') {
      const delRes = await deleteMemoryRecord(target.target);
      if (delRes.ok) {
        setLiveMemories((prev) => prev.filter((m) => m.id !== target.target));
      } else {
        setStatusBanner({ tone: 'warning', text: 'Approval granted, but memory record deletion failed or was already removed.' });
      }
    }
    if (target?.actionType === 'emergency_lock') {
      setVoiceState('offline');
      setCameraStopVersion((value) => value + 1);
      await triggerEmergencyStopAll('Emergency lock approved via owner modal').catch((err) => {
        setStatusBanner({
          tone: 'error',
          text: `Emergency stop call failed: ${err instanceof Error ? err.message : 'error'}`,
        });
      });
      const [comp, cp, refreshed] = await Promise.all([
        fetchComputerDiagnostics().catch(() => null),
        fetchControlPlaneStatus().catch(() => null),
        fetchTasks().catch(() => null),
      ]);
      if (comp?.ok) setComputerDiag(comp);
      if (cp?.ok) setControlPlane(cp);
      if (refreshed?.ok) setLiveTasks(refreshed.tasks);
    } else {
      const [refreshed, cp] = await Promise.all([
        fetchTasks().catch(() => null),
        fetchControlPlaneStatus().catch(() => null),
      ]);
      if (refreshed?.ok) setLiveTasks(refreshed.tasks);
      if (cp?.ok) setControlPlane(cp);
    }
    pushAuditEvent('approval.approved', {
      approvalId: id,
      actionType: target?.actionType ?? 'unknown',
    });
    setActiveApproval(null);
  };

  const handleRejectAction = async (id: string) => {
    try {
      const decisionRes = await decideApproval(id, 'rejected');
      if (!decisionRes.ok) {
        setStatusBanner({
          tone: 'error',
          text: decisionRes.error ?? `Rejection for "${id}" could not be recorded.`,
        });
        return;
      }
    } catch (err) {
      setStatusBanner({
        tone: 'error',
        text: `Rejection request failed: ${err instanceof Error ? err.message : 'gateway error'}`,
      });
      return;
    }
    const refreshedApprovals = await fetchApprovals().catch(() => null);
    if (refreshedApprovals?.ok) {
      setApprovals(refreshedApprovals.approvals ?? []);
    } else {
      setApprovals((prev) => prev.map((a) => (a.id === id ? { ...a, status: 'rejected' } : a)));
    }
    pushAuditEvent('approval.rejected', { approvalId: id });
    setActiveApproval(null);
  };

  const triggerEmergencyLockModal = () => {
    void handleOpenApprovalRequest({
      id: `apr-lock-${Date.now()}`,
      actionType: 'emergency_lock',
      title: 'Activate AYAT Emergency Lock & Stop Active Tasks',
      description:
        'Immediately pauses running autonomous tasks, sets Control Plane & computer control emergency stop, and records an emergency lock audit event.',
      target: 'All Active AYAT Sessions & Desktop Controls',
      riskTier: 'admin',
      requestedBy: 'Owner Safety Trigger',
      requestedAt: new Date().toISOString(),
      status: 'pending',
    });
  };

  const handleExportMemories = async (format: 'json' | 'md' = 'json') => {
    try {
      const res = await exportMemoriesJson();
      if (!res.ok || !Array.isArray(res.export?.records)) {
        throw new Error('The runtime did not return a complete memory export.');
      }
      const contents = format === 'md' ? formatMemoryMarkdown(res.export.records) : JSON.stringify(res.export, null, 2);
      const blob = new Blob([contents], { type: format === 'md' ? 'text/markdown;charset=utf-8' : 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `ayat-memory-export-${Date.now()}.${format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setStatusBanner({ tone: 'error', text: err instanceof Error ? err.message : 'Memory export failed.' });
    }
  };

  useEffect(() => saveDesktopLayout(desktopLayout), [desktopLayout]);

  const pendingApprovals = approvals.filter((a) => a.status === 'pending');
  const pendingApprovalCount = pendingApprovals.length;
  const activeScreenLabel = NAV_ITEMS.find((n) => n.id === activeScreen)?.label ?? 'AYAT Studio';

  const navigate = (screen: ScreenId, phase?: number) => {
    setActiveScreen(screen);
    if (phase !== undefined) setHighlightPhase(phase);
  };

  return (
    <div className="ayat-shell min-h-screen flex text-[#F7F2E7]" data-ayat-nav-side={desktopLayout.navigationSide} data-ayat-density={appearance.density}>
      <a className="ayat-skip" href="#main-content">Skip to content</a>

      <div className="relative flex-1 min-w-0 flex flex-col">
        <Suspense fallback={null}>
          <HUDStage reducedMotion={appearance.reducedMotion} lowPower={appearance.lowPowerMode} />
        </Suspense>
        <HUDNav
          side={desktopLayout.navigationSide}
          activeScreen={activeScreen}
          onSelect={(id) => navigate(id)}
          pendingApprovalCount={pendingApprovalCount}
          onEmergencyStop={() => {
            handleCancelChatStream();
            void handleTriggerBargeIn();
            setCameraStopVersion((value) => value + 1);
            void triggerEmergencyStopAll('HUD Emergency Stop');
          }}
        />

        <main id="main-content" className="ayat-main relative flex-1 min-w-0 p-3 sm:p-5 z-10 overflow-x-hidden">
          <CameraAwareness ready={controlPlane?.ok === true} locked={controlPlane?.emergencyLocked === true} stopVersion={cameraStopVersion} />
          <ScreenErrorBoundary key={activeScreen} onHome={() => navigate('command-center')}>
          <Suspense fallback={<div className="p-6 text-xs font-mono text-slate-400">Loading module...</div>}>
          {statusBanner && (
            <div
              role="status"
              className={`mb-4 rounded-lg px-4 py-2.5 text-xs font-mono border flex items-center justify-between gap-3 ${
                statusBanner.tone === 'error'
                  ? 'bg-rose-500/15 border-rose-400/35 text-rose-200'
                  : statusBanner.tone === 'warning'
                    ? 'bg-amber-500/15 border-amber-400/35 text-amber-200'
                    : 'bg-[#103B36]/45 border-[#C5A46D]/40 text-[#F7F2E7]'
              }`}
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span className="break-words">{statusBanner.text}</span>
              </span>
              <button
                type="button"
                aria-label="Dismiss notice"
                onClick={() => setStatusBanner(null)}
                className="text-slate-400 hover:text-white cursor-pointer shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <motion.div
            key={activeScreen}
            className="min-w-0 w-full"
            initial={appearance.reducedMotion ? false : { opacity: 0.96, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: appearance.reducedMotion ? 0 : 0.12 }}
          >
              {activeScreen === 'command-center' && (
                <CommandCenterScreen
                  voiceState={voiceState}
                  onSetVoiceState={setVoiceState}
                  audioLevel={audioLevel}
                  appearance={appearance}
                  companionMood={companionMeta?.mood}
                  welcomeGreeting={greetingResult?.greeting ?? null}
                  onToggle3dCore={() =>
                    setAppearance((prev) => ({
                      ...prev,
                      orbLayout: prev.orbLayout === 'core_3d' ? 'command_hud' : 'core_3d',
                    }))
                  }
                  connectionMode={connectionMode}
                  connectionStatus={connectionStatus}
                  providers={providers}
                  tasks={liveTasks}
                  messages={liveMessages}
                  systemHealth={systemHealth}
                  workerStatus={workerStatus}
                  voiceStatus={voiceStatus}
                  systemMetrics={systemMetrics}
                  capabilities={capabilities}
                  events={events}
                  approvals={approvals}
                  onNavigate={(id) => navigate(id)}
                  onOpenConnectionModal={() => setConnectionModalOpen(true)}
                  onReviewApproval={(req) => setActiveApproval(req)}
                  onTriggerBargeIn={() => void handleTriggerBargeIn()}
                  onSendMessage={handleSendMessage}
                  isStreaming={isStreamingChat}
                  onCancelChatStream={handleCancelChatStream}
                />
              )}

              {activeScreen === 'conversation' && (
                <ConversationScreen
                  messages={liveMessages}
                  activeSessionId={activeSessionId}
                  sessionIds={sessionIds}
                  onSelectSession={(id) => void handleSelectSession(id)}
                  onCreateSession={handleCreateSession}
                  providers={providers}
                  selectedProviderId={selectedProviderId}
                  onSelectProvider={handleSelectPreferredProvider}
                  connectionStatus={connectionStatus}
                  voiceState={voiceState}
                  isStreaming={isStreamingChat}
                  onSendMessage={(content, lang) => void handleSendMessage(content, lang)}
                  onCancelStream={handleCancelChatStream}
                  onClearSession={() => void handleClearSession()}
                  onPolicyNotice={(msg) => setStatusBanner({ tone: 'warning', text: msg })}
                />
              )}

              {activeScreen === 'voice-lab' && (
                <VoiceLabScreen
                  voiceState={voiceState}
                  onSetVoiceState={setVoiceState}
                  onAudioLevelChange={setAudioLevel}
                  appearance={appearance}
                  voiceStatus={voiceStatus}
                  activeSessionId={activeSessionId}
                  runtimeConfig={runtimeConfig}
                  onTriggerBargeIn={handleTriggerBargeIn}
                  onRefreshVoiceStatus={async () => {
                    const v = await fetchVoiceStatus();
                    if (v.ok) setVoiceStatus(v);
                  }}
                />
              )}

              {(activeScreen === 'provider-hub' || activeScreen === 'credentials') && (
                <ProviderHubScreen
                  mode={activeScreen === 'credentials' ? 'credentials' : 'hub'}
                  providers={providers}
                  runtimeConfig={runtimeConfig}
                  envVariables={envVariables}
                  selectedProviderId={selectedProviderId}
                  onSelectPreferredProvider={handleSelectPreferredProvider}
                  onTestProvider={handleTestProvider}
                  onVerifyAllProviders={handleVerifyAllProviders}
                  onResetCircuit={handleResetCircuit}
                  onToggleProviderEnabled={(id) =>
                    setProviders((prev) =>
                      prev.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p)),
                    )
                  }
                  testingIds={testingIds}
                  verifyingAll={verifyingAll}
                />
              )}

              {activeScreen === 'tools-mcp' && (
                <ToolsMcpScreen
                  runtimeTools={liveRuntimeTools}
                  toolHistory={toolHistory}
                  mcpServers={liveMcpServers}
                  onExecuteRuntimeTool={async (name, args) => {
                    const res = await executeRuntimeTool(name, args);
                    const [aud, hist] = await Promise.all([
                      fetchAuditEvents(60),
                      fetchToolHistory(30),
                    ]);
                    if (aud.ok) setEvents((prev) => mergeCanonicalEvents(prev, aud.events ?? []));
                    if (hist.ok) setToolHistory(hist.history ?? []);
                    return res;
                  }}
                  onRefreshToolHistory={async () => {
                    const hist = await fetchToolHistory(30);
                    if (hist.ok) setToolHistory(hist.history ?? []);
                  }}
                  onConnectMcpServer={async (payload) => {
                    const res = await connectMcpServer(payload);
                    if (res.ok) {
                      const list = await fetchMcpServers();
                      if (list.ok) setLiveMcpServers(list.servers ?? []);
                    }
                  }}
                  onProbeMcpServer={async (id) => {
                    const res = await probeMcpServerAuthed(id);
                    const list = await fetchMcpServers();
                    if (list.ok) setLiveMcpServers(list.servers ?? []);
                    return res;
                  }}
                  onDisconnectMcpServer={async (id) => {
                    await disconnectMcpServer(id);
                    const list = await fetchMcpServers();
                    if (list.ok) setLiveMcpServers(list.servers ?? []);
                  }}
                />
              )}

              {activeScreen === 'task-center' && (
                <TaskCenterScreen
                  tasks={liveTasks}
                  workerStatus={workerStatus}
                  events={events}
                  onCreateTask={async (payload) => {
                    const res = await createTaskRecord(payload);
                    if (res.ok) {
                      const [refreshed, w] = await Promise.all([
                        fetchTasks(),
                        fetchWorkerStatus(),
                      ]);
                      if (refreshed.ok) setLiveTasks(refreshed.tasks ?? []);
                      if (w.ok) setWorkerStatus(w);
                    }
                  }}
                  onUpdateTaskState={async (id, state) => {
                    const action =
                      state === 'paused' ? 'pause' : state === 'cancelled' ? 'cancel' : 'resume';
                    await transitionTaskRecord(id, action);
                    const refreshed = await fetchTasks();
                    if (refreshed.ok) setLiveTasks(refreshed.tasks ?? []);
                  }}
                  onRequestApproval={(approvalId) => {
                    const match =
                      approvals.find((a) => a.id === approvalId) ?? pendingApprovals[0];
                    if (match) setActiveApproval(match);
                  }}
                />
              )}

              {activeScreen === 'research-center' && (
                <ResearchCenterScreen
                  selectedProviderId={selectedProviderId}
                  onAuditEvent={pushAuditEvent}
                />
              )}

              {activeScreen === 'desktop-control' && (
                <DesktopControlScreen
                  computerDiag={computerDiag}
                  computerControlDiagnostics={computerControlDiagnostics}
                  computerControlWindows={computerControlWindows}
                  onTriggerApproval={(req) => void handleOpenApprovalRequest(req)}
                  onEmergencyStop={triggerEmergencyLockModal}
                  onExecuteAction={async (payload) => {
                    try {
                      const res = await executeComputerControlAction(payload);
                      pushAuditEvent('computer_control.execute', {
                        actionId: payload.actionId,
                        operation: payload.operation,
                        ok: res.ok,
                        status: res.status,
                      });
                      void listComputerControlWindows().then((w) => {
                        if (w.ok) setComputerControlWindows(w ?? null);
                      });
                      const diag = await fetchComputerControlDiagnostics();
                      if (diag.ok) setComputerControlDiagnostics(diag);
                      return res;
                    } catch (err) {
                      const msg = err instanceof Error ? err.message : 'Execute action failed';
                      setStatusBanner({ tone: 'error', text: msg });
                      return { ok: false, error: msg };
                    }
                  }}
                  onResumeControl={async () => {
                    try {
                      const res = await resumeComputerControl();
                      const [diag, cp] = await Promise.all([
                        fetchComputerDiagnostics().catch(() => null),
                        fetchControlPlaneStatus().catch(() => null),
                      ]);
                      if (diag?.ok) setComputerDiag(diag);
                      if (cp?.ok) setControlPlane(cp);
                      return res;
                    } catch (err) {
                      const msg = err instanceof Error ? err.message : 'Resume request failed';
                      setStatusBanner({ tone: 'error', text: msg });
                      return { ok: false, error: msg };
                    }
                  }}
                  onRefreshDiagnostics={async () => {
                    const diag = await fetchComputerDiagnostics();
                    if (diag.ok) setComputerDiag(diag);
                  }}
                />
              )}

              {activeScreen === 'browser-automation' && (
                <BrowserAutomationScreen
                  connectionStatus={connectionStatus}
                  computerDiag={computerDiag}
                  mcpServers={liveMcpServers}
                  browserTasks={liveTasks.filter(
                    (t) => t.assignedAgent === 'Browser Automation Agent' || t.title.startsWith('Browser ('),
                  )}
                  onCreateTask={async (payload) => {
                    const res = await createTaskRecord(payload);
                    if (res.ok) {
                      const [refreshed, w] = await Promise.all([
                        fetchTasks(),
                        fetchWorkerStatus(),
                      ]);
                      if (refreshed.ok) setLiveTasks(refreshed.tasks ?? []);
                      if (w.ok) setWorkerStatus(w);
                    }
                  }}
                  onTriggerApproval={(req) => void handleOpenApprovalRequest(req)}
                  onEmergencyStop={triggerEmergencyLockModal}
                />
              )}

              {activeScreen === 'notifications-scheduler' && (
                <NotificationsSchedulerScreen
                  schedules={liveSchedules}
                  onCreateSchedule={async (payload) => {
                    const res = await createScheduleRecord(payload);
                    if (!res.ok) throw new Error(res.error || 'Could not create the schedule.');
                    const created = res.schedule;
                    if (created) setLiveSchedules((previous) => [
                      created, ...previous.filter((schedule) => schedule.id !== created.id),
                    ]);
                  }}
                  onToggleSchedule={async (id) => {
                    const result = await toggleScheduleRecord(id);
                    if (!result.ok) throw new Error(result.error || 'Could not update the schedule.');
                    const list = await fetchSchedules();
                    if (list.ok) setLiveSchedules(list.schedules ?? []);
                  }}
                  onDeleteSchedule={async (id) => {
                    const result = await deleteScheduleRecord(id);
                    if (!result.ok) throw new Error('Could not delete the schedule.');
                    const list = await fetchSchedules();
                    if (list.ok) setLiveSchedules(list.schedules ?? []);
                  }}
                  onRefresh={async () => {
                    const list = await fetchSchedules();
                    if (list.ok) setLiveSchedules(list.schedules ?? []);
                  }}
                />
              )}

              {activeScreen === 'multi-display' && (
                <MultiDisplayScreen systemMetrics={systemMetrics} computerDiag={computerDiag} />
              )}

              {activeScreen === 'companion-avatar' && (
                <CompanionAvatarScreen
                  persona={persona}
                  companionMeta={companionMeta}
                  companionProfiles={companionProfiles}
                  emotions={emotions20}
                  greetingResult={greetingResult}
                  syncStatus={companionSyncStatus}
                  onSelectProfile={(profileId) => {
                    void updateCompanionStateAuthed({ profileId }).then((res) => {
                      if (res.ok && res.companion) {
                        const c = res.companion;
                        setCompanionMeta(c);
                        setPersona((prev) => ({
                          ...prev,
                          warmth: c.warmth,
                          playfulness: c.humor,
                          affection: c.affection,
                          formality: c.formality,
                        }));
                        setCompanionSyncStatus({
                          ok: true,
                          text: `Applied companion preset "${profileId.replace(/_/g, ' ')}" in SQLite.`,
                        });
                      } else {
                        setCompanionSyncStatus({
                          ok: false,
                          text: res.error ?? 'Failed to apply companion profile.',
                        });
                      }
                    });
                  }}
                  onSelectMood={(mood) => {
                    void updateCompanionStateAuthed({ mood }).then((res) => {
                      if (res.ok && res.companion) {
                        setCompanionMeta(res.companion);
                        setCompanionSyncStatus({
                          ok: true,
                          text: `Mood "${mood}" persisted to SQLite.`,
                        });
                      } else {
                        setCompanionSyncStatus({
                          ok: false,
                          text: res.error ?? 'Failed to update companion mood.',
                        });
                      }
                    });
                  }}
                  onUpdateTraits={(patch) => {
                    void updateCompanionStateAuthed(patch).then((res) => {
                      if (res.ok && res.companion) {
                        setCompanionMeta(res.companion);
                        setCompanionSyncStatus({
                          ok: true,
                          text: 'Companion traits & quiet hours synced to SQLite.',
                        });
                      } else {
                        setCompanionSyncStatus({
                          ok: false,
                          text: res.error ?? 'Failed to sync companion traits.',
                        });
                      }
                    });
                  }}
                  onTriggerGreeting={async (language, force) => {
                    const res = await triggerCompanionGreeting({ language, force });
                    setGreetingResult(res);
                    if (res.companion) setCompanionMeta(res.companion);
                  }}
                  onChangePersona={(next) => {
                    setPersona(next);
                    void updateCompanionStateAuthed({
                      warmth: next.warmth,
                      humor: next.playfulness,
                      affection: next.affection,
                      expressiveness: next.affection,
                      formality: next.formality,
                      proactivity: next.proactiveCheckIns ? 70 : 25,
                      mood: next.expressionState === 'attentive' ? 'focused' : next.expressionState,
                    })
                      .then((res) => {
                        if (res.ok) {
                          if (res.companion) setCompanionMeta(res.companion);
                          setCompanionSyncStatus({
                            ok: true,
                            text: 'Companion profile synced to SQLite.',
                          });
                        } else {
                          setCompanionSyncStatus({
                            ok: false,
                            text:
                              res.error ??
                              'Owner Vault unlock required to persist companion edits.',
                          });
                        }
                      })
                      .catch(() => {
                        setCompanionSyncStatus({
                          ok: false,
                          text: 'Failed to sync companion profile.',
                        });
                      });
                  }}
                  voiceState={voiceState}
                  audioLevel={audioLevel}
                  appearance={appearance}
                />
              )}

              {activeScreen === 'appearance' && (
                <div className="space-y-5">
                  <section aria-label="Desktop layout" className="rounded-xl border border-white/10 bg-[#0e181a] p-4">
                    <h1 className="text-lg font-semibold">Customize desktop</h1>
                    <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
                      <label className="grid gap-1">
                        Start screen
                        <select className="w-full rounded bg-[#172529] px-2 py-1.5" value={desktopLayout.startScreen}
                          onChange={(event) => {
                            const screen = NAV_ITEMS.find(({ id }) => id === event.target.value);
                            if (screen) setDesktopLayout((prev) => ({ ...prev, startScreen: screen.id }));
                          }}>
                          {NAV_ITEMS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                        </select>
                      </label>
                      <label className="grid gap-1">
                        Navigation side
                        <select className="w-full rounded bg-[#172529] px-2 py-1.5" value={desktopLayout.navigationSide}
                          onChange={(event) => setDesktopLayout((prev) => ({ ...prev, navigationSide: event.target.value === 'left' ? 'left' : 'right' }))}>
                          <option value="right">Right</option><option value="left">Left</option>
                        </select>
                      </label>
                      <label className="grid gap-1">
                        Page spacing
                        <select className="w-full rounded bg-[#172529] px-2 py-1.5" value={appearance.density}
                          onChange={(event) => setAppearance((prev) => ({ ...prev, density: event.target.value === 'dense' ? 'dense' : 'comfortable' }))}>
                          <option value="comfortable">Comfortable</option><option value="dense">Compact</option>
                        </select>
                      </label>
                      <label className="flex items-center gap-2 self-end pb-1.5">
                        <input type="checkbox" checked={desktopLayout.showEngineStatus}
                          onChange={(event) => setDesktopLayout((prev) => ({ ...prev, showEngineStatus: event.target.checked }))} />
                        Show engine status
                      </label>
                    </div>
                    <button type="button" className="mt-4 rounded-lg border border-white/15 px-3 py-2 text-sm"
                      onClick={() => { setDesktopLayout(DEFAULT_DESKTOP_LAYOUT); setAppearance(DEFAULT_APPEARANCE); }}>
                      Reset appearance and layout
                    </button>
                  </section>
                  <AppearanceStudioScreen
                  appearance={appearance}
                  onChangeAppearance={setAppearance}
                  voiceState={voiceState}
                  audioLevel={audioLevel}
                    companionMood={companionMeta?.mood}
                  />
                </div>
              )}

              {activeScreen === 'hardware-system' && (
                <HardwareSystemScreen systemMetrics={systemMetrics} systemHealth={systemHealth} />
              )}

              {activeScreen === 'media-display' && (
                <MediaDisplayScreen systemMetrics={systemMetrics} computerDiag={computerDiag} />
              )}

              {activeScreen === 'integrations' && (
                <IntegrationsScreen
                  connectors={liveIntegrations}
                  onRequestApproval={(req) => void handleOpenApprovalRequest(req)}
                  onRefreshIntegrations={async () => {
                    const res = await fetchLiveIntegrations();
                    if (res.ok) setLiveIntegrations(res.connectors ?? []);
                  }}
                />
              )}

              {activeScreen === 'phone-devices' && (
                <PhoneDevicesScreen runtimeConfig={runtimeConfig} />
              )}

              {activeScreen === 'memory-center' && (
                <MemoryCenterScreen
                  memories={liveMemories}
                  onStoreMemory={async (payload) => {
                    const res = await storeMemoryRecord(payload);
                    if (res.ok) {
                      const list = await fetchMemories();
                      if (list.ok) setLiveMemories(list.records ?? []);
                    }
                    return res;
                  }}
                  onUpdateMemory={async (id, summary) => {
                    const res = await updateMemoryRecord(id, summary);
                    if (res.ok) {
                      const list = await fetchMemories();
                      if (list.ok) setLiveMemories(list.records ?? []);
                    }
                    return res;
                  }}
                  onSearchMemory={async (q) => {
                    const list = await fetchMemories(q);
                    if (list.ok) setLiveMemories(list.records ?? []);
                  }}
                  onExportMemories={handleExportMemories}
                  onRequestDeleteMemory={(mem) =>
                    void handleOpenApprovalRequest({
                      id: `apr-mem-${mem.id}-${Date.now()}`,
                      actionType: 'delete_data',
                      title: `Delete Memory Record (${mem.category})`,
                      description: `Permanently delete memory: "${mem.summary}"`,
                      target: mem.id,
                      riskTier: 'irreversible',
                      requestedBy: 'Memory Center',
                      requestedAt: new Date().toISOString(),
                      status: 'pending',
                    })
                  }
                />
              )}

              {activeScreen === 'permissions-security' && (
                <PermissionsSecurityScreen
                  rules={DEFAULT_PERMISSION_RULES}
                  approvals={approvals}
                  events={events}
                  authStatus={authStatus}
                  controlPlane={controlPlane}
                  onOpenAuthModal={() => setAuthModalOpen(true)}
                  onReviewApproval={(req) => setActiveApproval(req)}
                  onDecideApproval={async (id, decision) => {
                    if (decision === 'approved') await handleApproveAction(id);
                    else await handleRejectAction(id);
                  }}
                  onEmergencyLock={triggerEmergencyLockModal}
                  onRefreshControlPlane={async () => {
                    const cp = await fetchControlPlaneStatus();
                    if (cp.ok) setControlPlane(cp);
                  }}
                  onSetAutonomyMode={async (mode: AutonomyMode) => {
                    const res = await setAutonomyMode(mode);
                    if (res.ok && res.status) setControlPlane(res.status);
                    return res;
                  }}
                  onSetPolicy={async (payload) => {
                    const res = await setControlPolicy(payload);
                    if (res.ok && res.status) setControlPlane(res.status);
                    return res;
                  }}
                  onUpdateBudgets={async (payload) => {
                    const res = await updateExecutionBudgets(payload);
                    const cp = await fetchControlPlaneStatus().catch(() => null);
                    if (cp?.ok) setControlPlane(cp);
                    return res;
                  }}
                  onResetUsage={async () => {
                    const res = await resetControlUsage();
                    const cp = await fetchControlPlaneStatus().catch(() => null);
                    if (cp?.ok) setControlPlane(cp);
                    return res;
                  }}
                  onTriggerEmergencyStop={async (reason) => {
                    setCameraStopVersion((value) => value + 1);
                    const res = await triggerEmergencyStopAll(reason);
                    setVoiceState('offline');
                    const [cp, comp, tks] = await Promise.all([
                      fetchControlPlaneStatus().catch(() => null),
                      fetchComputerDiagnostics().catch(() => null),
                      fetchTasks().catch(() => null),
                    ]);
                    if (cp?.ok) setControlPlane(cp);
                    if (comp?.ok) setComputerDiag(comp);
                    if (tks?.ok) setLiveTasks(tks.tasks ?? []);
                    return res;
                  }}
                  onResumeControlPlane={async (reason) => {
                    const res = await resumeControlPlane(reason);
                    if (res.ok) setVoiceState('idle');
                    const [cp, comp] = await Promise.all([
                      fetchControlPlaneStatus().catch(() => null),
                      fetchComputerDiagnostics().catch(() => null),
                    ]);
                    if (cp?.ok) setControlPlane(cp);
                    if (comp?.ok) setComputerDiag(comp);
                    return res;
                  }}
                />
              )}

              {activeScreen === 'audit-logs' && (
                <AuditLogsScreen
                  events={events}
                  onRefreshAudit={async () => {
                    const aud = await fetchAuditEvents(150);
                    if (aud.ok) setEvents((prev) => mergeCanonicalEvents(prev, aud.events ?? []));
                  }}
                />
              )}

              {activeScreen === 'backup-recovery' && (
                <BackupRecoveryScreen
                  snapshots={liveBackups}
                  onCreateBackup={async () => {
                    await createLiveBackup();
                    const list = await fetchBackups();
                    if (list.ok) setLiveBackups(list.snapshots ?? []);
                  }}
                  onVerifyBackup={async (id) => {
                    const res = await verifyLiveBackup(id);
                    const list = await fetchBackups();
                    if (list.ok) setLiveBackups(list.snapshots ?? []);
                    return res;
                  }}
                />
              )}

              {activeScreen === 'updates-reliability' && (
                <UpdatesReliabilityScreen
                  systemHealth={systemHealth}
                  onRefreshHealth={async () => {
                    const h = await fetchSystemHealth();
                    if (h.ok) setSystemHealth(h);
                  }}
                />
              )}

              {activeScreen === 'daily-intelligence' && (
                <DailyIntelligenceScreen
                  selectedProviderId={selectedProviderId}
                  onAuditEvent={pushAuditEvent}
                />
              )}

              {activeScreen === 'developer-workforce' && (
                <DeveloperWorkforceScreen
                  runtimeConfig={runtimeConfig}
                  systemHealth={systemHealth}
                  events={events}
                />
              )}

              {(
                activeScreen === 'application-factory' ||
                activeScreen === 'capability-foundry' ||
                activeScreen === 'app-library' ||
                activeScreen === 'build-workspace' ||
                activeScreen === 'mission-recorder' ||
                activeScreen === 'verification-centre' ||
                activeScreen === 'recovery-centre'
              ) && (
                <FactoryScreens
                  mode={activeScreen}
                  connectionStatus={connectionStatus}
                  onNavigate={(screen) => navigate(screen)}
                />
              )}

              {activeScreen === 'phase-tracker' && (
                <PhaseTrackerScreen initialHighlightPhase={highlightPhase} />
              )}

              {activeScreen === 'agents-observability' && <AgentsObservabilityScreen />}

              {activeScreen === 'automation-workflows' && <AutomationWorkflowScreen />}
          </motion.div>
          </Suspense>
          </ScreenErrorBoundary>
        </main>

        {desktopLayout.showEngineStatus && <HUDTelemetry
          systemHealth={systemHealth}
          workerStatus={workerStatus}
          controlPlane={controlPlane}
          connectionStatus={connectionStatus}
        />}
      </div>

      <CopilotDrawer
        open={copilotOpen}
        onClose={() => setCopilotOpen(false)}
        reducedMotion={appearance.reducedMotion}
        activeScreenLabel={activeScreenLabel}
        systemHealth={systemHealth}
        workerStatus={workerStatus}
        pendingApprovals={pendingApprovals}
        onRefreshRuntime={() => void hydrateLiveRuntime()}
        onReviewApproval={(req) => {
          setCopilotOpen(false);
          setActiveApproval(req);
        }}
        onSyncConversation={() => void hydrateLiveRuntime()}
      />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={(screen, phase) => navigate(screen, phase)}
      />

      <ApprovalModal
        request={activeApproval}
        onApprove={(id) => void handleApproveAction(id)}
        onReject={(id) => void handleRejectAction(id)}
        onClose={() => setActiveApproval(null)}
      />

      <OwnerAuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        authStatus={authStatus}
        onRefreshAuthStatus={refreshAuthStatus}
      />

      <ConnectionModal
        open={connectionModalOpen}
        onClose={() => setConnectionModalOpen(false)}
        connectionMode={connectionMode}
        connectionStatus={connectionStatus}
        localUrl={localUrl}
        pairedUrl={pairedUrl}
        runtimeNotice={runtimeNotice}
        onRefreshGateway={() => void hydrateLiveRuntime()}
      />

      <ToastCenter
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
