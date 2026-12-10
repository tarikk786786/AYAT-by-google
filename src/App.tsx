import { useEffect, useMemo, useState } from 'react';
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
  fetchGatewayHealth,
  fetchServerProviders,
  mergeCanonicalEvents,
  testServerProvider,
} from './lib/ayatClient.ts';
import { CommandCenterScreen } from './screens/CommandCenterScreen.tsx';
import { ConversationScreen } from './screens/ConversationScreen.tsx';
import {
  AppearanceStudioScreen,
  CompanionAvatarScreen,
  HardwareSystemScreen,
  MediaDisplayScreen,
} from './screens/ExperienceScreens.tsx';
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
import type {
  AppearanceConfig,
  ApprovalRequest,
  CanonicalEventEnvelope,
  ChatMessage,
  ConnectionMode,
  ConnectionStatus,
  DailyProposal,
  MemoryRecord,
  PairedDevice,
  PersonaConfig,
  ProviderRegistryItem,
  ScreenId,
  SpokenLanguage,
  TaskRecord,
  ToolManifest,
  VoiceState,
} from './types/ayat.ts';

const APPEARANCE_STORAGE_KEY = 'ayat_studio_appearance_v1';

const DEFAULT_APPEARANCE: AppearanceConfig = {
  accent: 'cyan',
  orbLayout: 'command_hud',
  glowIntensity: 'balanced',
  particlesEnabled: true,
  audioReactive: true,
  density: 'comfortable',
  reducedMotion: false,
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

  // Honest connection defaults (Mode C Preview / Disconnected in cloud preview)
  const [connectionMode, setConnectionMode] = useState<ConnectionMode>('preview');
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');
  const [sampleDataEnabled, setSampleDataEnabled] = useState<boolean>(true);
  const [localUrl, setLocalUrl] = useState('http://127.0.0.1:8000');
  const [pairedUrl, setPairedUrl] = useState('');
  const [runtimeNotice, setRuntimeNotice] = useState(
    'Checking AYAT Integration Gateway status...',
  );
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);

  // Canonical Assistant & UI State
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [audioLevel, setAudioLevel] = useState(0);
  const [appearance, setAppearance] = useState<AppearanceConfig>(loadAppearance);
  const [persona, setPersona] = useState<PersonaConfig>(DEFAULT_PERSONA);

  // Authoritative Server Provider Registry
  const [providers, setProviders] = useState<ProviderRegistryItem[]>(DEFAULT_PROVIDER_CATALOG);
  const [testingIds, setTestingIds] = useState<Record<string, boolean>>({});

  // Interactive Domain State (explicitly gated by sampleDataEnabled when Disconnected)
  const [messages, setMessages] = useState<ChatMessage[]>(SAMPLE_CONVERSATION);
  const [tools, setTools] = useState<ToolManifest[]>(SAMPLE_TOOLS);
  const [tasks, setTasks] = useState<TaskRecord[]>(SAMPLE_TASKS);
  const [devices, setDevices] = useState<PairedDevice[]>(SAMPLE_DEVICES);
  const [memories, setMemories] = useState<MemoryRecord[]>(SAMPLE_MEMORIES);
  const [approvals, setApprovals] = useState<ApprovalRequest[]>(SAMPLE_APPROVALS);
  const [proposals, setProposals] = useState<DailyProposal[]>(SAMPLE_DAILY_PROPOSALS);
  const [events, setEvents] = useState<CanonicalEventEnvelope[]>(SAMPLE_EVENTS);
  const [activeApproval, setActiveApproval] = useState<ApprovalRequest | null>(null);

  // Persist lightweight UI appearance preferences only
  useEffect(() => {
    try {
      localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(appearance));
    } catch {
      // Ignore storage quota errors
    }
    document.documentElement.dataset.reducedMotion = String(appearance.reducedMotion);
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

  // Load real Gateway Health, Server Provider Env Status, and Live SSE Heartbeats
  useEffect(() => {
    let active = true;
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

    fetchServerProviders()
      .then((res) => {
        if (!active) return;
        setProviders(res.providers);
        setLastSyncAt(res.checkedAt);
      })
      .catch(() => {
        // Keep static registry catalog if server unreachable
      });

    const sse = new EventSource('/api/gateway/events');
    sse.onmessage = (evt) => {
      try {
        const envelope = JSON.parse(evt.data) as CanonicalEventEnvelope;
        setEvents((prev) => mergeCanonicalEvents(prev, [envelope]));
        setLastSyncAt(envelope.timestamp);
      } catch {
        // Ignore malformed frame
      }
    };

    return () => {
      active = false;
      sse.close();
    };
  }, []);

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
      isSample: connectionStatus !== 'connected' && sampleDataEnabled,
    };
    setEvents((prev) => mergeCanonicalEvents(prev, [env]));
  };

  const handleTestProvider = async (providerId: string) => {
    setTestingIds((prev) => ({ ...prev, [providerId]: true }));
    try {
      const result = await testServerProvider(providerId);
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

  const handleSendMessage = (content: string, language: SpokenLanguage) => {
    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      sessionId: 'primary',
      role: 'user',
      content,
      language,
      timestamp: new Date().toISOString(),
    };
    const replyMsg: ChatMessage = {
      id: `msg-${Date.now() + 1}`,
      sessionId: 'primary',
      role: 'system',
      language,
      timestamp: new Date().toISOString(),
      content:
        connectionStatus === 'connected'
          ? 'Dispatched to local AYAT Python runtime.'
          : language === 'urdu'
            ? 'DISCONNECTED: مقامی AYAT Python runtime ابھی منسلک نہیں ہے۔ Studio خود سے جعلی AI جواب تیار نہیں کرتا۔'
            : 'DISCONNECTED: Local AYAT Python runtime abhi connected nahi hai. AYAT Studio khud se fake AI response generate nahi karta — Mode A local host connect karein.',
    };
    setMessages((prev) => [...prev, userMsg, replyMsg]);
    pushAuditEvent('conversation.turn_submitted', { language, connected: connectionStatus === 'connected' });
  };

  const handleApproveAction = (id: string) => {
    const target = approvals.find((a) => a.id === id) ?? activeApproval;
    setApprovals((prev) => {
      const exists = prev.some((a) => a.id === id);
      const updated = prev.map((a) => (a.id === id ? { ...a, status: 'approved' as const } : a));
      return exists ? updated : target ? [{ ...target, status: 'approved' }, ...updated] : updated;
    });
    if (target?.actionType === 'delete_data') {
      setMemories((prev) => prev.filter((m) => m.id !== target.target));
    }
    if (target?.actionType === 'revoke_device') {
      setDevices((prev) => prev.filter((d) => d.id !== target.target));
    }
    if (target?.actionType === 'emergency_lock') {
      setVoiceState('offline');
      setTasks((prev) => prev.map((t) => (t.state === 'running' ? { ...t, state: 'paused' } : t)));
    }
    pushAuditEvent('approval.approved', {
      approvalId: id,
      actionType: target?.actionType ?? 'unknown',
      executedOnHost: connectionStatus === 'connected',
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
      isSample: connectionStatus !== 'connected',
    });
  };

  // Visibility filter: when Disconnected and Sample Data is OFF, hide sample fixtures cleanly
  const visibleMessages = useMemo(
    () => (connectionStatus === 'connected' || sampleDataEnabled ? messages : messages.filter((m) => !m.isSample)),
    [messages, connectionStatus, sampleDataEnabled],
  );
  const visibleTools = sampleDataEnabled ? tools : [];
  const visibleTasks = sampleDataEnabled ? tasks : [];
  const visibleResearch = sampleDataEnabled ? SAMPLE_RESEARCH : [];
  const visibleWindows = sampleDataEnabled ? SAMPLE_WINDOWS : [];
  const visibleHardware = sampleDataEnabled ? SAMPLE_HARDWARE : null;
  const visibleDevices = sampleDataEnabled ? devices : [];
  const visibleMemories = sampleDataEnabled ? memories : [];
  const visibleApprovals = sampleDataEnabled
    ? approvals
    : approvals.filter((a) => !a.isSample);
  const visibleBackups = sampleDataEnabled ? SAMPLE_BACKUPS : [];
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
              connectionMode={connectionMode}
              connectionStatus={connectionStatus}
              sampleDataEnabled={sampleDataEnabled}
              providers={providers}
              tasks={visibleTasks}
              messages={visibleMessages}
              hardware={visibleHardware}
              events={events}
              approvals={visibleApprovals}
              onNavigate={(id) => navigate(id)}
              onOpenConnectionModal={() => setConnectionModalOpen(true)}
              onReviewApproval={(req) => setActiveApproval(req)}
            />
          )}

          {activeScreen === 'conversation' && (
            <ConversationScreen
              messages={visibleMessages}
              connectionStatus={connectionStatus}
              voiceState={voiceState}
              sampleDataEnabled={sampleDataEnabled}
              onSendMessage={handleSendMessage}
              onClearSession={() => setMessages([])}
            />
          )}

          {activeScreen === 'voice-lab' && (
            <VoiceLabScreen
              voiceState={voiceState}
              onSetVoiceState={setVoiceState}
              onAudioLevelChange={setAudioLevel}
              sampleDataEnabled={sampleDataEnabled}
            />
          )}

          {(activeScreen === 'provider-hub' || activeScreen === 'credentials') && (
            <ProviderHubScreen
              mode={activeScreen === 'credentials' ? 'credentials' : 'hub'}
              providers={providers}
              onTestProvider={handleTestProvider}
              onToggleProviderEnabled={(id) =>
                setProviders((prev) =>
                  prev.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p)),
                )
              }
              testingIds={testingIds}
            />
          )}

          {activeScreen === 'tools-mcp' && (
            <ToolsMcpScreen
              tools={visibleTools}
              sampleDataEnabled={sampleDataEnabled}
              onToggleTool={(id) =>
                setTools((prev) =>
                  prev.map((t) => (t.id === id ? { ...t, enabled: !t.enabled } : t)),
                )
              }
            />
          )}

          {activeScreen === 'task-center' && (
            <TaskCenterScreen
              tasks={visibleTasks}
              onUpdateTaskState={(id, state) =>
                setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, state } : t)))
              }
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

          {activeScreen === 'companion-avatar' && (
            <CompanionAvatarScreen
              persona={persona}
              onChangePersona={setPersona}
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
            <HardwareSystemScreen hardware={visibleHardware} />
          )}

          {activeScreen === 'media-display' && <MediaDisplayScreen hardware={visibleHardware} />}

          {activeScreen === 'integrations' && (
            <IntegrationsScreen
              connectors={SAMPLE_INTEGRATIONS}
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

          {activeScreen === 'backup-recovery' && (
            <BackupRecoveryScreen snapshots={visibleBackups} />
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
        onApprove={handleApproveAction}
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
