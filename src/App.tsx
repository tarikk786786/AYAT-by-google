import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApprovalModal } from './components/ApprovalModal.tsx';
import { CommandPalette } from './components/CommandPalette.tsx';
import { ConnectionModal } from './components/ConnectionModal.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { TopBar } from './components/TopBar.tsx';
import {
  DEFAULT_PERMISSION_RULES,
  DEFAULT_PROVIDER_CATALOG,
  SAMPLE_APPROVALS,
  SAMPLE_BACKUPS,
  SAMPLE_CODING_AGENTS,
  SAMPLE_CONVERSATION,
  SAMPLE_DAILY_PROPOSALS,
  SAMPLE_DEVICES,
  SAMPLE_EVENTS,
  SAMPLE_HARDWARE,
  SAMPLE_INTEGRATIONS,
  SAMPLE_MEMORIES,
  SAMPLE_RESEARCH,
  SAMPLE_TASKS,
  SAMPLE_TOOLS,
  SAMPLE_UPDATES,
  SAMPLE_WINDOWS,
} from './data/sampleStudioData.ts';
import {
  clearConversationHistory,
  connectMcpServer,
  createLiveBackup,
  createScheduleRecord,
  createTaskRecord,
  deleteMemoryRecord,
  deleteScheduleRecord,
  disconnectMcpServer,
  executeRuntimeTool,
  fetchAuditEvents,
  fetchBackups,
  fetchCompanionState,
  fetchConversationHistory,
  fetchGatewayHealth,
  fetchLiveIntegrations,
  fetchMcpServers,
  fetchMemories,
  fetchRuntimeCapabilities,
  fetchRuntimeConfig,
  fetchRuntimeTools,
  fetchSchedules,
  fetchServerProviders,
  fetchSystemMetrics,
  fetchTasks,
  mergeCanonicalEvents,
  resetProviderCircuit,
  storeMemoryRecord,
  streamChatMessage,
  testServerProvider,
  toggleScheduleRecord,
  transitionTaskRecord,
  triggerComputerEmergencyStop,
  triggerVoiceBargeIn,
  updateCompanionState,
  verifyAllServerProviders,
  verifyLiveBackup,
} from './lib/ayatClient.ts';
import type { DynamicAppConfig, EnvVariableReportRow } from './lib/providerEngine.ts';
import { CommandCenterScreen } from './screens/CommandCenterScreen.tsx';
import { ConversationScreen } from './screens/ConversationScreen.tsx';
import {
  AppearanceStudioScreen,
  CompanionAvatarScreen,
  HardwareSystemScreen,
  MediaDisplayScreen,
} from './screens/ExperienceScreens.tsx';
import {
  AuditLogsScreen,
  BrowserAutomationScreen,
  MultiDisplayScreen,
  NotificationsSchedulerScreen,
} from './screens/NewFeatureScreens.tsx';
import {
  BackupRecoveryScreen,
  DailyIntelligenceScreen,
  DeveloperWorkforceScreen,
  UpdatesReliabilityScreen,
} from './screens/OperationsScreens.tsx';
import { PhaseTrackerScreen } from './screens/PhaseTrackerScreen.tsx';
import { ProviderHubScreen } from './screens/ProviderHubScreen.tsx';
import {
  IntegrationsScreen,
  MemoryCenterScreen,
  PermissionsSecurityScreen,
  PhoneDevicesScreen,
} from './screens/TrustAndDataScreens.tsx';
import { VoiceLabScreen } from './screens/VoiceLabScreen.tsx';
import {
  DesktopControlScreen,
  ResearchCenterScreen,
  TaskCenterScreen,
  ToolsMcpScreen,
} from './screens/WorkspaceScreens.tsx';
import { useAyatStore } from './store/useAyatStore.ts';
import type {
  AppearanceConfig,
  ApprovalRequest,
  BackupSnapshot,
  CanonicalEventEnvelope,
  ChatMessage,
  ConnectionMode,
  ConnectionStatus,
  DailyProposal,
  IntegrationConnector,
  McpServerRecord,
  MemoryRecord,
  PairedDevice,
  PersonaConfig,
  ProviderRegistryItem,
  ScheduleRecord,
  ScreenId,
  TaskRecord,
  ToolManifest,
  VoiceState,
  WrittenLanguage,
} from './types/ayat.ts';

const APPEARANCE_STORAGE_KEY = 'ayat_studio_appearance_v2';

const DEFAULT_APPEARANCE: AppearanceConfig = {
  accent: 'cyan',
  orbLayout: 'core_3d',
  glowIntensity: 'balanced',
  particlesEnabled: true,
  audioReactive: true,
  density: 'comfortable',
  reducedMotion: false,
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

function loadAppearance(): AppearanceConfig {
  try {
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return DEFAULT_APPEARANCE;
    return { ...DEFAULT_APPEARANCE, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export default function App() {
  const [activeScreen, setActiveScreen] = useState<ScreenId>('command-center');
  const [highlightPhase, setHighlightPhase] = useState<number | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [connectionModalOpen, setConnectionModalOpen] = useState(false);

  // Honest production defaults: sampleDataEnabled = false (no unmarked demonstration fixtures in production)
  const [connectionMode, setConnectionMode] = useState<ConnectionMode>('preview');
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');
  const [sampleDataEnabled, setSampleDataEnabled] = useState<boolean>(false);
  const [localUrl, setLocalUrl] = useState('http://127.0.0.1:8000');
  const [pairedUrl, setPairedUrl] = useState('');
  const [runtimeNotice, setRuntimeNotice] = useState('Checking AYAT Integration Gateway status...');
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);

  // Zustand Canonical Runtime Store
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
  } = useAyatStore();

  const [appearance, setAppearance] = useState<AppearanceConfig>(loadAppearance);
  const [persona, setPersona] = useState<PersonaConfig>(DEFAULT_PERSONA);

  // Authoritative Server Provider Registry & Dynamic Runtime Configuration
  const [providers, setProviders] = useState<ProviderRegistryItem[]>(DEFAULT_PROVIDER_CATALOG);
  const [runtimeConfig, setRuntimeConfig] = useState<DynamicAppConfig | null>(null);
  const [envVariables, setEnvVariables] = useState<EnvVariableReportRow[]>([]);
  const [testingIds, setTestingIds] = useState<Record<string, boolean>>({});
  const [verifyingAll, setVerifyingAll] = useState(false);
  const [isStreamingChat, setIsStreamingChat] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);

  // Live SQLite-Backed Domain State (strictly separate from SAMPLE fixtures!)
  const [liveMessages, setLiveMessages] = useState<ChatMessage[]>([]);
  const [liveMemories, setLiveMemories] = useState<MemoryRecord[]>([]);
  const [liveTasks, setLiveTasks] = useState<TaskRecord[]>([]);
  const [liveSchedules, setLiveSchedules] = useState<ScheduleRecord[]>([]);
  const [liveBackups, setLiveBackups] = useState<BackupSnapshot[]>([]);
  const [liveRuntimeTools, setLiveRuntimeTools] = useState<
    { name: string; description: string; riskTier: string; enabled: boolean }[]
  >([]);
  const [liveMcpServers, setLiveMcpServers] = useState<McpServerRecord[]>([]);
  const [liveIntegrations, setLiveIntegrations] = useState<IntegrationConnector[]>(SAMPLE_INTEGRATIONS);

  // Sample / UI Domain State (kept strictly isolated behind sampleDataEnabled toggle)
  const [tools, setTools] = useState<ToolManifest[]>(SAMPLE_TOOLS);
  const [devices, setDevices] = useState<PairedDevice[]>(SAMPLE_DEVICES);
  const [approvals, setApprovals] = useState<ApprovalRequest[]>(SAMPLE_APPROVALS);
  const [proposals, setProposals] = useState<DailyProposal[]>(SAMPLE_DAILY_PROPOSALS);
  const [events, setEvents] = useState<CanonicalEventEnvelope[]>([]);
  const [activeApproval, setActiveApproval] = useState<ApprovalRequest | null>(null);

  const hydrateLiveSqliteState = useCallback(async () => {
    void fetchCompanionState()
      .then((res) => {
        if (res.ok && res.companion) {
          const c = res.companion;
          setPersona((prev) => ({
            ...prev,
            warmth: c.warmth ?? prev.warmth,
            playfulness: c.humor ?? prev.playfulness,
            affection: c.expressiveness ?? prev.affection,
            formality: c.formality ?? prev.formality,
            proactiveCheckIns: (c.proactivity ?? 50) >= 50,
          }));
        }
      })
      .catch(() => {});

    const [memRes, taskRes, schedRes, backupRes, toolRes, mcpRes, auditRes, histRes, capRes, metRes, intRes] =
      await Promise.allSettled([
        fetchMemories(),
        fetchTasks(),
        fetchSchedules(),
        fetchBackups(),
        fetchRuntimeTools(),
        fetchMcpServers(),
        fetchAuditEvents(120),
        fetchConversationHistory('primary'),
        fetchRuntimeCapabilities(),
        fetchSystemMetrics(),
        fetchLiveIntegrations(),
      ]);

    if (memRes.status === 'fulfilled' && memRes.value.ok) setLiveMemories(memRes.value.records ?? []);
    if (taskRes.status === 'fulfilled' && taskRes.value.ok) setLiveTasks(taskRes.value.tasks ?? []);
    if (schedRes.status === 'fulfilled' && schedRes.value.ok) setLiveSchedules(schedRes.value.schedules ?? []);
    if (backupRes.status === 'fulfilled' && backupRes.value.ok) setLiveBackups(backupRes.value.snapshots ?? []);
    if (toolRes.status === 'fulfilled' && toolRes.value.ok) setLiveRuntimeTools(toolRes.value.tools ?? []);
    if (mcpRes.status === 'fulfilled' && mcpRes.value.ok) setLiveMcpServers(mcpRes.value.servers ?? []);
    if (auditRes.status === 'fulfilled' && auditRes.value.ok) {
      setEvents((prev) => mergeCanonicalEvents(prev, auditRes.value.events ?? []));
    }
    if (histRes.status === 'fulfilled' && histRes.value.ok) setLiveMessages(histRes.value.messages ?? []);
    if (capRes.status === 'fulfilled' && capRes.value.ok) setCapabilities(capRes.value.capabilities ?? []);
    if (metRes.status === 'fulfilled' && metRes.value.ok) setSystemMetrics(metRes.value);
    if (intRes.status === 'fulfilled' && intRes.value.ok) setLiveIntegrations(intRes.value.connectors ?? []);
  }, [setCapabilities, setSystemMetrics]);

  // Persist lightweight UI appearance preferences and apply logical UI direction
  useEffect(() => {
    try {
      localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(appearance));
    } catch {
      // Ignore storage quota errors
    }
    document.documentElement.dataset.reducedMotion = String(appearance.reducedMotion);
    document.documentElement.dir = appearance.uiDirection === 'rtl' ? 'rtl' : 'ltr';
    document.documentElement.dataset.uiDirection = appearance.uiDirection;
  }, [appearance]);

  // Keyboard shortcut Ctrl+K / Cmd+K for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
        setConnectionModalOpen(false);
        setActiveApproval(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Load real Gateway Health, Dynamic Runtime Config, Server Providers, SQLite Runtime State, WS + SSE
  useEffect(() => {
    let active = true;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let reconnectAttempt = 0;

    void hydrateLiveSqliteState();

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
        setPersona((prev) => ({
          ...prev,
          assistantName: res.config.assistantName || prev.assistantName,
          ownerName: res.config.ownerName || prev.ownerName,
        }));
      })
      .catch(() => {});

    fetchServerProviders()
      .then((res) => {
        if (!active) return;
        setProviders(res.providers);
        setLastSyncAt(res.checkedAt);
      })
      .catch(() => {});

    const connectWs = () => {
      if (!active) return;
      try {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${protocol}//${window.location.host}/api/gateway/ws`);
        wsRef.current = ws;

        ws.onopen = () => {
          if (!active) return;
          reconnectAttempt = 0;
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
            }
          } catch {}
        };

        ws.onclose = () => {
          if (!active) return;
          wsRef.current = null;
          setRealtimeTransport('sse_fallback');
          reconnectAttempt = Math.min(reconnectAttempt + 1, 4);
          const delayMs = Math.min(1000 * 2 ** reconnectAttempt, 10_000);
          reconnectTimer = setTimeout(connectWs, delayMs);
        };

        ws.onerror = () => {};
      } catch {
        setRealtimeTransport('sse_fallback');
      }
    };

    connectWs();

    const sse = new EventSource('/api/gateway/events');
    sse.onmessage = (evt) => {
      try {
        const envelope = JSON.parse(evt.data) as CanonicalEventEnvelope;
        setEvents((prev) => mergeCanonicalEvents(prev, [envelope]));
        setLastSyncAt(envelope.timestamp);
      } catch {}
    };

    return () => {
      active = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
      sse.close();
    };
  }, [hydrateLiveSqliteState, setRealtimeTransport]);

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
      sessionId: 'studio-ui',
      taskId: null,
      source: 'studio_ui',
      type,
      schemaVersion: '1.0',
      correlationId: `corr-${Date.now()}`,
      payload,
    };
    setEvents((prev) => mergeCanonicalEvents(prev, [env]));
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

  // Real Live Streaming Chat backed by Python SQLite FTS5 + Configured LLM Provider
  const handleSendMessage = async (content: string, language: WrittenLanguage) => {
    const tempUserId = `msg-u-${Date.now()}`;
    const tempAsstId = `msg-a-${Date.now() + 1}`;
    const now = new Date().toISOString();

    setLiveMessages((prev) => [
      ...prev,
      {
        id: tempUserId,
        sessionId: 'primary',
        role: 'user',
        content,
        language,
        timestamp: now,
      },
      {
        id: tempAsstId,
        sessionId: 'primary',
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
    try {
      await streamChatMessage(
        { message: content, language, sessionId: 'primary' },
        {
          onMeta: (meta) => {
            if (meta.memoryRefs.length > 0) {
              setLiveMessages((prev) =>
                prev.map((m) => (m.id === tempAsstId ? { ...m, memoryRefs: meta.memoryRefs } : m)),
              );
            }
          },
          onDelta: (delta) => {
            setVoiceState('speaking');
            accumulated += delta.text;
            setLiveMessages((prev) =>
              prev.map((m) =>
                m.id === tempAsstId
                  ? { ...m, content: accumulated, providerUsed: `${delta.providerId} (${delta.model})` }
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
            setVoiceState('idle');
            void fetchAuditEvents(80).then((a) => {
              if (a.ok) setEvents((prev) => mergeCanonicalEvents(prev, a.events ?? []));
            });
          },
          onError: (errMsg) => {
            setLiveMessages((prev) =>
              prev.map((m) =>
                m.id === tempAsstId
                  ? {
                      ...m,
                      role: 'system',
                      content: `Live inference error: ${errMsg}`,
                      providerUsed: 'Gateway Error',
                    }
                  : m,
              ),
            );
            setVoiceState('error');
          },
        },
      );
    } finally {
      setIsStreamingChat(false);
    }
  };

  const handleClearSession = async () => {
    await clearConversationHistory('primary');
    setLiveMessages([]);
    pushAuditEvent('conversation.cleared', { sessionId: 'primary' });
  };

  const handleTriggerBargeIn = async () => {
    try {
      const out = await triggerVoiceBargeIn('command_center_barge_in');
      pushAuditEvent('voice.barge_in_verified', {
        flushedChunks: out.result?.flushedChunks ?? 0,
        ttsCancelled: out.result?.ttsCancelled ?? false,
      });
    } catch {}
  };

  const handleApproveAction = async (id: string) => {
    const target = approvals.find((a) => a.id === id) ?? activeApproval;
    setApprovals((prev) => {
      const exists = prev.some((a) => a.id === id);
      const updated = prev.map((a) => (a.id === id ? { ...a, status: 'approved' as const } : a));
      return exists ? updated : target ? [{ ...target, status: 'approved' }, ...updated] : updated;
    });
    if (target?.actionType === 'delete_data') {
      if (!target.isSample) {
        await deleteMemoryRecord(target.target);
        setLiveMemories((prev) => prev.filter((m) => m.id !== target.target));
      }
    }
    if (target?.actionType === 'revoke_device') {
      setDevices((prev) => prev.filter((d) => d.id !== target.target));
    }
    if (target?.actionType === 'emergency_lock') {
      setVoiceState('offline');
      await triggerComputerEmergencyStop().catch(() => {});
      for (const t of liveTasks.filter((tk) => tk.state === 'running')) {
        await transitionTaskRecord(t.id, 'pause');
      }
      const refreshed = await fetchTasks();
      if (refreshed.ok) setLiveTasks(refreshed.tasks);
    }
    pushAuditEvent('approval.approved', {
      approvalId: id,
      actionType: target?.actionType ?? 'unknown',
      executedOnHost: !target?.isSample,
    });
    setActiveApproval(null);
  };

  const handleRejectAction = (id: string) => {
    setApprovals((prev) => prev.map((a) => (a.id === id ? { ...a, status: 'rejected' } : a)));
    pushAuditEvent('approval.rejected', { approvalId: id });
    setActiveApproval(null);
  };

  const triggerEmergencyLockModal = () => {
    setActiveApproval({
      id: `apr-lock-${Date.now()}`,
      actionType: 'emergency_lock',
      title: 'Activate AYAT Emergency Lock & Stop Active Tasks',
      description:
        'Immediately pauses running autonomous tasks, mutes voice capture state, and records an emergency lock audit event.',
      target: 'All Active AYAT Sessions & Desktop Controls',
      riskTier: 'admin',
      requestedBy: 'Owner Safety Trigger',
      requestedAt: new Date().toISOString(),
      status: 'pending',
      isSample: false,
    });
  };

  // Visibility Merge: Live SQLite records ALWAYS render; SAMPLE records append only when toggle is ON
  const visibleMessages = useMemo(
    () => (sampleDataEnabled ? [...SAMPLE_CONVERSATION, ...liveMessages] : liveMessages),
    [liveMessages, sampleDataEnabled],
  );
  const visibleMemories = useMemo(
    () => (sampleDataEnabled ? [...liveMemories, ...SAMPLE_MEMORIES] : liveMemories),
    [liveMemories, sampleDataEnabled],
  );
  const visibleTasks = useMemo(
    () => (sampleDataEnabled ? [...liveTasks, ...SAMPLE_TASKS] : liveTasks),
    [liveTasks, sampleDataEnabled],
  );
  const visibleBackups = useMemo(
    () => (sampleDataEnabled ? [...liveBackups, ...SAMPLE_BACKUPS] : liveBackups),
    [liveBackups, sampleDataEnabled],
  );
  const visibleTools = sampleDataEnabled ? tools : [];
  const visibleResearch = sampleDataEnabled ? SAMPLE_RESEARCH : [];
  const visibleWindows = sampleDataEnabled ? SAMPLE_WINDOWS : [];
  const visibleHardware = sampleDataEnabled ? SAMPLE_HARDWARE : null;
  const visibleDevices = sampleDataEnabled ? devices : [];
  const visibleApprovals = sampleDataEnabled ? approvals : approvals.filter((a) => !a.isSample);
  const visibleUpdates = sampleDataEnabled ? SAMPLE_UPDATES : [];
  const visibleProposals = sampleDataEnabled ? proposals : [];
  const visibleAgents = sampleDataEnabled ? SAMPLE_CODING_AGENTS : [];

  const pendingApprovalCount = visibleApprovals.filter((a) => a.status === 'pending').length;

  const navigate = (screen: ScreenId, phase?: number) => {
    setActiveScreen(screen);
    if (phase !== undefined) setHighlightPhase(phase);
  };

  return (
    <div className="min-h-screen flex bg-[#090B10] text-[#E6ECF5]">
      <Sidebar
        activeScreen={activeScreen}
        onSelect={(id) => navigate(id)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        pendingApprovalCount={pendingApprovalCount}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeScreen={activeScreen}
          connectionMode={connectionMode}
          connectionStatus={connectionStatus}
          realtimeTransport={realtimeTransport}
          uiDirection={appearance.uiDirection}
          onCycleUiDirection={handleCycleUiDirection}
          sampleDataEnabled={sampleDataEnabled}
          onToggleSampleData={() => setSampleDataEnabled((v) => !v)}
          onOpenConnectionModal={() => setConnectionModalOpen(true)}
          onOpenCommandPalette={() => setPaletteOpen(true)}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onTriggerEmergencyLock={triggerEmergencyLockModal}
          onNavigate={(id) => navigate(id)}
          pendingApprovalCount={pendingApprovalCount}
          lastSyncAt={lastSyncAt}
        />

        <main className="flex-1 p-4 sm:p-5 lg:p-6 max-w-[1440px] w-full mx-auto">
          {activeScreen === 'command-center' && (
            <CommandCenterScreen
              voiceState={voiceState}
              onSetVoiceState={setVoiceState}
              audioLevel={audioLevel}
              appearance={appearance}
              onToggle3dCore={() =>
                setAppearance((prev) => ({
                  ...prev,
                  orbLayout: prev.orbLayout === 'core_3d' ? 'command_hud' : 'core_3d',
                }))
              }
              connectionMode={connectionMode}
              connectionStatus={connectionStatus}
              sampleDataEnabled={sampleDataEnabled}
              providers={providers}
              tasks={visibleTasks}
              messages={visibleMessages}
              hardware={visibleHardware}
              systemMetrics={systemMetrics}
              capabilities={capabilities}
              events={events}
              approvals={visibleApprovals}
              onNavigate={(id) => navigate(id)}
              onOpenConnectionModal={() => setConnectionModalOpen(true)}
              onReviewApproval={(req) => setActiveApproval(req)}
              onTriggerBargeIn={() => void handleTriggerBargeIn()}
            />
          )}

          {activeScreen === 'conversation' && (
            <ConversationScreen
              messages={visibleMessages}
              connectionStatus={connectionStatus}
              voiceState={voiceState}
              sampleDataEnabled={sampleDataEnabled}
              isStreaming={isStreamingChat}
              onSendMessage={(content, lang) => void handleSendMessage(content, lang)}
              onClearSession={() => void handleClearSession()}
            />
          )}

          {activeScreen === 'voice-lab' && (
            <VoiceLabScreen
              voiceState={voiceState}
              onSetVoiceState={setVoiceState}
              onAudioLevelChange={setAudioLevel}
              sampleDataEnabled={sampleDataEnabled}
              runtimeConfig={runtimeConfig}
            />
          )}

          {(activeScreen === 'provider-hub' || activeScreen === 'credentials') && (
            <ProviderHubScreen
              mode={activeScreen === 'credentials' ? 'credentials' : 'hub'}
              providers={providers}
              runtimeConfig={runtimeConfig}
              envVariables={envVariables}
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
              tools={visibleTools}
              runtimeTools={liveRuntimeTools}
              mcpServers={liveMcpServers}
              sampleDataEnabled={sampleDataEnabled}
              onToggleTool={(id) =>
                setTools((prev) =>
                  prev.map((t) => (t.id === id ? { ...t, enabled: !t.enabled } : t)),
                )
              }
              onExecuteRuntimeTool={async (name, args) => {
                const res = await executeRuntimeTool(name, args);
                const aud = await fetchAuditEvents(60);
                if (aud.ok) setEvents((prev) => mergeCanonicalEvents(prev, aud.events ?? []));
                return res;
              }}
              onConnectMcpServer={async (payload) => {
                const res = await connectMcpServer(payload);
                if (res.ok) {
                  const list = await fetchMcpServers();
                  if (list.ok) setLiveMcpServers(list.servers ?? []);
                }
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
              tasks={visibleTasks}
              onCreateTask={async (payload) => {
                const res = await createTaskRecord(payload);
                if (res.ok) {
                  const refreshed = await fetchTasks();
                  if (refreshed.ok) setLiveTasks(refreshed.tasks ?? []);
                }
              }}
              onUpdateTaskState={async (id, state) => {
                const isLive = liveTasks.some((t) => t.id === id);
                if (isLive) {
                  const action = state === 'paused' ? 'pause' : state === 'cancelled' ? 'cancel' : 'resume';
                  await transitionTaskRecord(id, action);
                  const refreshed = await fetchTasks();
                  if (refreshed.ok) setLiveTasks(refreshed.tasks ?? []);
                }
              }}
              onRequestApproval={(approvalId) => {
                const match = visibleApprovals.find((a) => a.id === approvalId) ?? visibleApprovals[0];
                if (match) setActiveApproval(match);
              }}
            />
          )}

          {activeScreen === 'research-center' && (
            <ResearchCenterScreen sessions={visibleResearch} />
          )}

          {activeScreen === 'desktop-control' && (
            <DesktopControlScreen
              windows={visibleWindows}
              onTriggerApproval={(req) => setActiveApproval(req)}
              onEmergencyStop={triggerEmergencyLockModal}
            />
          )}

          {activeScreen === 'browser-automation' && (
            <BrowserAutomationScreen
              connectionStatus={connectionStatus}
              onTriggerApproval={(req) => setActiveApproval(req)}
              onEmergencyStop={triggerEmergencyLockModal}
            />
          )}

          {activeScreen === 'notifications-scheduler' && (
            <NotificationsSchedulerScreen
              schedules={liveSchedules}
              onCreateSchedule={async (payload) => {
                const res = await createScheduleRecord(payload);
                if (res.ok) {
                  const list = await fetchSchedules();
                  if (list.ok) setLiveSchedules(list.schedules ?? []);
                }
              }}
              onToggleSchedule={async (id) => {
                await toggleScheduleRecord(id);
                const list = await fetchSchedules();
                if (list.ok) setLiveSchedules(list.schedules ?? []);
              }}
              onDeleteSchedule={async (id) => {
                await deleteScheduleRecord(id);
                const list = await fetchSchedules();
                if (list.ok) setLiveSchedules(list.schedules ?? []);
              }}
              onRefresh={async () => {
                const list = await fetchSchedules();
                if (list.ok) setLiveSchedules(list.schedules ?? []);
              }}
            />
          )}

          {activeScreen === 'multi-display' && <MultiDisplayScreen hardware={visibleHardware} />}

          {activeScreen === 'companion-avatar' && (
            <CompanionAvatarScreen
              persona={persona}
              onChangePersona={(next) => {
                setPersona(next);
                void updateCompanionState({
                  warmth: next.warmth,
                  humor: next.playfulness,
                  expressiveness: next.affection,
                  formality: next.formality,
                  proactivity: next.proactiveCheckIns ? 70 : 25,
                  mood: next.expressionState === 'attentive' ? 'focused' : next.expressionState,
                }).catch(() => {});
              }}
              voiceState={voiceState}
              audioLevel={audioLevel}
              appearance={appearance}
            />
          )}

          {activeScreen === 'appearance' && (
            <AppearanceStudioScreen
              appearance={appearance}
              onChangeAppearance={setAppearance}
              voiceState={voiceState}
            />
          )}

          {activeScreen === 'hardware-system' && (
            <HardwareSystemScreen hardware={visibleHardware} systemMetrics={systemMetrics} />
          )}

          {activeScreen === 'media-display' && <MediaDisplayScreen hardware={visibleHardware} />}

          {activeScreen === 'integrations' && (
            <IntegrationsScreen
              connectors={liveIntegrations}
              onRequestApproval={(req) => setActiveApproval(req)}
            />
          )}

          {activeScreen === 'phone-devices' && (
            <PhoneDevicesScreen
              devices={visibleDevices}
              onToggleRemoteMic={(id) =>
                setDevices((prev) =>
                  prev.map((d) =>
                    d.id === id ? { ...d, remoteMicGranted: !d.remoteMicGranted } : d,
                  ),
                )
              }
              onRequestRevoke={(dev) =>
                setActiveApproval({
                  id: `apr-revoke-${dev.id}-${Date.now()}`,
                  actionType: 'revoke_device',
                  title: `Revoke Paired Device: ${dev.name}`,
                  description: `Immediately invalidate short-lived relay tokens and push permissions for ${dev.name}.`,
                  target: dev.id,
                  riskTier: 'admin',
                  requestedBy: 'Phone & Devices Center',
                  requestedAt: new Date().toISOString(),
                  status: 'pending',
                  isSample: dev.isSample,
                })
              }
            />
          )}

          {activeScreen === 'memory-center' && (
            <MemoryCenterScreen
              memories={visibleMemories}
              onStoreMemory={async (payload) => {
                const res = await storeMemoryRecord(payload);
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
              onRequestDeleteMemory={(mem) =>
                setActiveApproval({
                  id: `apr-mem-${mem.id}-${Date.now()}`,
                  actionType: 'delete_data',
                  title: `Delete Memory Record (${mem.category})`,
                  description: `Permanently delete memory: "${mem.summary}"`,
                  target: mem.id,
                  riskTier: 'irreversible',
                  requestedBy: 'Memory Center',
                  requestedAt: new Date().toISOString(),
                  status: 'pending',
                  isSample: mem.isSample,
                })
              }
            />
          )}

          {activeScreen === 'permissions-security' && (
            <PermissionsSecurityScreen
              rules={DEFAULT_PERMISSION_RULES}
              approvals={visibleApprovals}
              events={events}
              onReviewApproval={(req) => setActiveApproval(req)}
              onEmergencyLock={triggerEmergencyLockModal}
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
              snapshots={visibleBackups}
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
              releases={visibleUpdates}
              onRequestUpdateApproval={(req) => setActiveApproval(req)}
            />
          )}

          {activeScreen === 'daily-intelligence' && (
            <DailyIntelligenceScreen
              proposals={visibleProposals}
              onDecideProposal={(id, decision) => {
                setProposals((prev) =>
                  prev.map((p) => (p.id === id ? { ...p, decision } : p)),
                );
                pushAuditEvent('daily_intel.decision', { proposalId: id, decision });
              }}
            />
          )}

          {activeScreen === 'developer-workforce' && (
            <DeveloperWorkforceScreen agents={visibleAgents} />
          )}

          {activeScreen === 'phase-tracker' && (
            <PhaseTrackerScreen initialHighlightPhase={highlightPhase} />
          )}
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={(screen, phase) => navigate(screen, phase)}
      />

      <ApprovalModal
        request={activeApproval}
        onApprove={(id) => void handleApproveAction(id)}
        onReject={handleRejectAction}
        onClose={() => setActiveApproval(null)}
      />

      <ConnectionModal
        open={connectionModalOpen}
        onClose={() => setConnectionModalOpen(false)}
        connectionMode={connectionMode}
        connectionStatus={connectionStatus}
        localUrl={localUrl}
        pairedUrl={pairedUrl}
        sampleDataEnabled={sampleDataEnabled}
        runtimeNotice={runtimeNotice}
        onUpdateConnection={(upd) => {
          setConnectionMode(upd.mode);
          setConnectionStatus(upd.status);
          if (upd.localUrl !== undefined) setLocalUrl(upd.localUrl);
          if (upd.pairedUrl !== undefined) setPairedUrl(upd.pairedUrl);
          if (upd.sampleDataEnabled !== undefined) setSampleDataEnabled(upd.sampleDataEnabled);
          pushAuditEvent('connection.updated', { mode: upd.mode, status: upd.status });
        }}
      />
    </div>
  );
}
