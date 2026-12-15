import {
  Activity,
  AlertOctagon,
  Check,
  Cpu,
  Database,
  Download,
  Edit3,
  Globe,
  KeyRound,
  Lock,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  Button,
  EmptyState,
  Panel,
  PanelHeader,
  SelectInput,
  StatusToneText,
  TextInput,
} from '../components/ui/Primitives.tsx';
import {
  createDevicePairingChallenge,
  fetchPairedDevices,
  revokePairedDevice,
  verifyDevicePairingCode,
} from '../lib/ayatClient.ts';
import {
  AUTONOMY_MODE_DETAILS,
  computeBudgetUsagePercent,
  getAutonomyModeMeta,
  summarizePolicyDecision,
} from '../lib/controlPlanePolicy.ts';
import type { DynamicAppConfig } from '../lib/providerEngine.ts';
import type {
  ApprovalRequest,
  AutonomyMode,
  CanonicalEventEnvelope,
  ControlPlaneStatusPayload,
  IntegrationConnector,
  MemoryRecord,
  OwnerAuthStatusPayload,
  PairedDevice,
  PermissionRule,
} from '../types/ayat.ts';

export function IntegrationsScreen({
  connectors,
  onRequestApproval,
  onRefreshIntegrations,
}: {
  connectors: IntegrationConnector[];
  onRequestApproval: (req: ApprovalRequest) => void;
  onRefreshIntegrations: () => Promise<void>;
}) {
  return (
    <div className="space-y-4">
      <Panel>
        <PanelHeader
          title="Official Connector Policy (Phase 86)"
          subtitle="Every external connector uses official OAuth/REST APIs with least-privilege scopes. Outbound emails, messages, and repository writes require explicit approval."
          action={
            <Button size="sm" variant="secondary" onClick={() => void onRefreshIntegrations()}>
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Refresh Connectors</span>
            </Button>
          }
        />
      </Panel>

      {connectors.length === 0 ? (
        <EmptyState
          title="No integration connectors loaded"
          description="Verify gateway /api/integrations readiness or refresh connectors above."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {connectors.map((c) => (
            <Panel key={c.id} className="p-4 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Globe className="h-4 w-4 text-gold-champagne" />
                    <h3 className="text-sm font-semibold text-slate-100">{c.name}</h3>
                  </div>
                  <StatusToneText tone={c.status === 'connected' ? 'healthy' : 'warning'}>
                    {c.status.replace('_', ' ')}
                  </StatusToneText>
                </div>

                <div className="text-[11px] font-mono text-slate-500">
                  {c.protocol} · Scopes: {c.scopes.join(', ')}
                </div>

                <p className="text-xs text-slate-400 leading-relaxed">{c.policyNotice}</p>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
                <span className="text-[11px] text-slate-500">
                  {c.writeRequiresConfirmation ? 'Draft & confirm required' : 'Read-only'}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    onRequestApproval({
                      id: `apr-conn-${c.id}-${Date.now()}`,
                      actionType: c.id === 'gmail' ? 'send_email' : 'send_message',
                      title: `Preview Draft / Test Write Gate (${c.name})`,
                      description: `Verify explicit user approval workflow before ${c.name} performs any external write action.`,
                      target: c.name,
                      riskTier: 'external',
                      requestedBy: 'Integration Center',
                      requestedAt: new Date().toISOString(),
                      status: 'pending',
                    })
                  }
                >
                  Test Approval Gate
                </Button>
              </div>
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}

export function PhoneDevicesScreen({
  runtimeConfig,
}: {
  runtimeConfig: DynamicAppConfig | null;
}) {
  const relayConfigured = Boolean(runtimeConfig?.ayatPairedRelayUrl);
  const [devices, setDevices] = useState<PairedDevice[]>([]);
  const [loading, setLoading] = useState(true);
  const [deviceName, setDeviceName] = useState('Owner Android Phone');
  const [platform, setPlatform] = useState<PairedDevice['platform']>('Android');
  const [remoteMicGranted, setRemoteMicGranted] = useState(false);
  const [creating, setCreating] = useState(false);
  const [latestChallenge, setLatestChallenge] = useState<{
    deviceId: string;
    code: string;
    name: string;
  } | null>(null);
  const [verifyCodes, setVerifyCodes] = useState<Record<string, string>>({});
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const loadDevices = async () => {
    setLoading(true);
    try {
      const res = await fetchPairedDevices();
      if (res.ok) {
        setDevices(res.devices ?? []);
      } else {
        setStatusMsg({ ok: false, text: res.error ?? 'Unable to load paired devices.' });
      }
    } catch (err) {
      setStatusMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to fetch /api/devices/pairing.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDevices();
  }, []);

  const handleCreateChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deviceName.trim() || creating) return;
    setCreating(true);
    setStatusMsg(null);
    try {
      const res = await createDevicePairingChallenge({
        name: deviceName.trim(),
        platform,
        remoteMicGranted,
        pushCategories: ['approvals', 'alerts'],
      });
      if (res.ok && res.device && res.challengeCode) {
        setLatestChallenge({
          deviceId: res.device.id,
          code: res.challengeCode,
          name: res.device.name,
        });
        setVerifyCodes((prev) => ({ ...prev, [res.device!.id]: res.challengeCode! }));
        setStatusMsg({
          ok: true,
          text: `Issued 6-digit pairing challenge for "${res.device.name}" (${res.device.id}).`,
        });
        await loadDevices();
      } else {
        setStatusMsg({ ok: false, text: res.error ?? 'Failed to issue pairing challenge.' });
      }
    } catch (err) {
      setStatusMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Pairing challenge request failed.',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleVerifyDevice = async (deviceId: string) => {
    const code = (verifyCodes[deviceId] ?? '').trim();
    if (!code) {
      setStatusMsg({ ok: false, text: 'Enter the 6-digit challenge code to verify.' });
      return;
    }
    setStatusMsg(null);
    try {
      const res = await verifyDevicePairingCode(deviceId, code, 'owner_verified');
      if (res.ok) {
        setStatusMsg({ ok: true, text: `Device ${deviceId} verified (owner_verified).` });
        if (latestChallenge?.deviceId === deviceId) setLatestChallenge(null);
        await loadDevices();
      } else {
        setStatusMsg({ ok: false, text: res.error ?? 'Verification failed.' });
      }
    } catch (err) {
      setStatusMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Device verification request failed.',
      });
    }
  };

  const handleRevokeDevice = async (deviceId: string) => {
    setStatusMsg(null);
    try {
      const res = await revokePairedDevice(deviceId);
      if (res.ok) {
        setStatusMsg({ ok: true, text: `Device ${deviceId} revoked and session terminated.` });
        await loadDevices();
      } else {
        setStatusMsg({ ok: false, text: res.error ?? 'Failed to revoke device.' });
      }
    } catch (err) {
      setStatusMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Revocation request failed.',
      });
    }
  };

  return (
    <div className="space-y-5">
      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <QrCode className="h-4 w-4 text-gold-champagne" />
              <span>Paired Mobile Companion &amp; Mode B Outbound Relay</span>
            </span>
          }
          subtitle="Short-lived 6-digit pairing challenges persisted to SQLite, explicit remote microphone grant, and one-click revocation."
          action={
            <div className="flex items-center gap-2">
              <StatusToneText tone={relayConfigured ? 'healthy' : 'warning'}>
                {relayConfigured ? 'RELAY CONFIGURED' : 'LOCAL PAIRING READY (NO RELAY URL)'}
              </StatusToneText>
              <Button size="sm" variant="secondary" disabled={loading} onClick={() => void loadDevices()}>
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </Button>
            </div>
          }
        />
        <div className="p-4 space-y-4">
          <div className="rounded-lg bg-[#0E1315] border border-white/[0.08] p-3.5 text-xs space-y-1.5">
            <div className="text-slate-400">Configured AYAT_PAIRED_RELAY_URL</div>
            <div className="font-mono text-gold-champagne">
              {runtimeConfig?.ayatPairedRelayUrl || 'Not configured in server environment (Mode B outbound relay optional)'}
            </div>
          </div>

          <form onSubmit={handleCreateChallenge} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end text-xs">
            <label className="md:col-span-5 space-y-1">
              <span className="text-slate-400 block">Device Name</span>
              <TextInput
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                placeholder="e.g. Pixel 9 Pro"
              />
            </label>
            <label className="md:col-span-3 space-y-1">
              <span className="text-slate-400 block">Platform</span>
              <SelectInput
                value={platform}
                onChange={(e) => setPlatform(e.target.value as PairedDevice['platform'])}
              >
                <option value="Android">Android</option>
                <option value="iOS">iOS</option>
                <option value="Windows Desktop">Windows Desktop</option>
                <option value="Web Tablet">Web Tablet</option>
              </SelectInput>
            </label>
            <label className="md:col-span-2 flex items-center justify-between rounded-md bg-[#0E1315] border border-white/[0.1] px-3 py-2 cursor-pointer">
              <span className="text-slate-300">Remote Mic</span>
              <input
                type="checkbox"
                checked={remoteMicGranted}
                onChange={(e) => setRemoteMicGranted(e.target.checked)}
                className="accent-gold-champagne"
              />
            </label>
            <div className="md:col-span-2">
              <Button type="submit" variant="primary" className="w-full" disabled={creating || !deviceName.trim()}>
                <Plus className="h-3.5 w-3.5" />
                <span>{creating ? 'Issuing...' : 'Issue Code'}</span>
              </Button>
            </div>
          </form>

          {latestChallenge && (
            <div className="rounded-lg bg-emerald-deep/40 border border-gold-champagne/45 p-3.5 text-xs flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-ivory-warm font-semibold">
                  Active Challenge for {latestChallenge.name} ({latestChallenge.deviceId})
                </div>
                <div className="text-slate-300 mt-0.5">
                  Verify with this 6-digit one-time pairing code:
                </div>
              </div>
              <div className="font-mono text-xl font-bold tracking-widest text-gold-champagne tabular-nums">
                {latestChallenge.code}
              </div>
            </div>
          )}

          {statusMsg && (
            <div
              className={`rounded-lg px-3.5 py-2 text-xs font-mono border ${
                statusMsg.ok
                  ? 'bg-emerald-deep/40 border-emerald-400/35 text-emerald-200'
                  : 'bg-rose-500/10 border-rose-400/30 text-rose-200'
              }`}
            >
              {statusMsg.text}
            </div>
          )}

          {devices.length === 0 ? (
            <EmptyState
              icon={<Smartphone className="h-7 w-7" />}
              title="No paired devices stored in SQLite"
              description="Issue a pairing challenge above to test short-lived 6-digit verification, trust state persistence, and instant revocation."
            />
          ) : (
            <div className="space-y-2.5">
              {devices.map((dev) => (
                <div
                  key={dev.id}
                  className="rounded-lg bg-[#0E1315] border border-white/[0.08] p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Smartphone className="h-3.5 w-3.5 text-gold-champagne" />
                      <span className="font-semibold text-ivory-warm">{dev.name}</span>
                      <span className="font-mono text-[11px] text-slate-400">{dev.platform}</span>
                      <StatusToneText
                        tone={
                          dev.trustLevel === 'owner_verified'
                            ? 'healthy'
                            : dev.trustLevel === 'revoked'
                              ? 'danger'
                              : 'warning'
                        }
                      >
                        {dev.trustLevel.replace(/_/g, ' ')}
                      </StatusToneText>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">
                      ID: {dev.id} · Remote Mic: {dev.remoteMicGranted ? 'granted' : 'denied'} · Session:{' '}
                      {dev.activeSession ? 'active' : 'inactive'}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {dev.trustLevel === 'pending_challenge' && (
                      <>
                        <TextInput
                          aria-label={`Challenge code for ${dev.name}`}
                          value={verifyCodes[dev.id] ?? ''}
                          onChange={(e) =>
                            setVerifyCodes((prev) => ({ ...prev, [dev.id]: e.target.value }))
                          }
                          placeholder="6-digit code"
                          className="w-32 font-mono"
                        />
                        <Button size="sm" variant="primary" onClick={() => void handleVerifyDevice(dev.id)}>
                          Verify
                        </Button>
                      </>
                    )}
                    {dev.trustLevel !== 'revoked' && (
                      <Button size="sm" variant="danger" onClick={() => void handleRevokeDevice(dev.id)}>
                        Revoke
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Panel>
    </div>
  );
}

export function MemoryCenterScreen({
  memories,
  onStoreMemory,
  onUpdateMemory,
  onSearchMemory,
  onExportMemories,
  onRequestDeleteMemory,
}: {
  memories: MemoryRecord[];
  onStoreMemory: (payload: {
    category: MemoryRecord['category'];
    summary: string;
    provenance: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onUpdateMemory: (id: string, summary: string) => Promise<{ ok: boolean; error?: string }>;
  onSearchMemory: (query: string) => Promise<void>;
  onExportMemories: (format?: 'json' | 'md') => Promise<void>;
  onRequestDeleteMemory: (mem: MemoryRecord) => void;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<MemoryRecord['category']>('preference');
  const [summary, setSummary] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const filtered = memories.filter(
    (m) =>
      !query.trim() ||
      m.summary.toLowerCase().includes(query.toLowerCase()) ||
      m.category.toLowerCase().includes(query.toLowerCase()),
  );

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!summary.trim()) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await onStoreMemory({
        category,
        summary: summary.trim(),
        provenance: 'AYAT Studio Memory Center',
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Failed to store memory.');
      } else {
        setSummary('');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (id: string) => {
    if (!editDraft.trim()) return;
    setSavingEdit(true);
    setErrorMsg(null);
    try {
      const res = await onUpdateMemory(id, editDraft.trim());
      if (!res.ok) {
        setErrorMsg(res.error || 'Failed to update memory record.');
      } else {
        setEditingId(null);
        setEditDraft('');
      }
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Add Persistent SQLite FTS5 Memory */}
      <Panel className="border-gold-champagne/30">
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Database className="h-4 w-4 text-gold-champagne" />
              <span>Store Persistent Personal Memory (SQLite Unicode61 FTS5)</span>
            </span>
          }
          action={<StatusToneText tone="healthy">SECRETS AUTO-BLOCKED</StatusToneText>}
        />
        <form onSubmit={handleAddMemory} className="p-4 space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <SelectInput
              value={category}
              onChange={(e) => setCategory(e.target.value as MemoryRecord['category'])}
              className="sm:w-40"
            >
              <option value="preference">Preference</option>
              <option value="fact">Fact</option>
              <option value="project">Project</option>
              <option value="relationship">Relationship</option>
              <option value="routine">Routine</option>
            </SelectInput>
            <TextInput
              dir="auto"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Store fact in English, Hinglish, Urdu (اردو), or Arabic (العربية)..."
              className="flex-1"
            />
            <Button type="submit" variant="primary" disabled={saving || !summary.trim()}>
              {saving ? 'Storing...' : 'Store to SQLite'}
            </Button>
          </div>
          {errorMsg && (
            <div className="rounded bg-rose-500/15 border border-rose-400/30 px-3 py-1.5 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}
        </form>
      </Panel>

      {/* Search & Export */}
      <Panel className="p-3.5 flex flex-col sm:flex-row items-center gap-2.5">
        <div className="relative flex-1 w-full">
          <Search className="h-4 w-4 text-slate-500 absolute start-3 top-2.5" />
          <TextInput
            dir="auto"
            value={query}
            onChange={(e) => {
              const v = e.target.value;
              setQuery(v);
              void onSearchMemory(v);
            }}
            placeholder="FTS5 search across English, Hinglish, Urdu, and Arabic memories..."
            className="ps-9"
          />
        </div>
        <Button variant="secondary" onClick={() => void onExportMemories()}>
          <Download className="h-3.5 w-3.5 text-gold-champagne" />
          <span>Export JSON</span>
        </Button>
        <Button variant="secondary" onClick={() => void onExportMemories('md')}>
          <Download className="h-3.5 w-3.5 text-gold-champagne" />
          <span>Export Markdown</span>
        </Button>
      </Panel>

      {/* Records */}
      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <EmptyState
            icon={<Database className="h-7 w-7" />}
            title="No memory records found in SQLite FTS5"
            description="Store a preference, fact, or project note above to verify persistent Unicode61 FTS5 indexing."
          />
        ) : (
          filtered.map((mem) => {
            const isEditing = editingId === mem.id;
            return (
              <Panel key={mem.id} className="p-4 flex flex-col gap-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                      <Database className="h-3.5 w-3.5 text-emerald-300" />
                      <span className="uppercase text-emerald-300">{mem.category}</span>
                      <span className="text-slate-500">·</span>
                      <span className="text-slate-400">
                        Confidence: {Math.round(mem.confidence * 100)}%
                      </span>
                      <span className="text-slate-500">·</span>
                      <StatusToneText tone="healthy">LIVE SQLITE</StatusToneText>
                    </div>
                    {!isEditing ? (
                      <p dir="auto" className="text-xs text-slate-100 leading-relaxed">
                        {mem.summary}
                      </p>
                    ) : (
                      <div className="flex items-center gap-2 pt-1">
                        <TextInput
                          dir="auto"
                          value={editDraft}
                          onChange={(e) => setEditDraft(e.target.value)}
                        />
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={savingEdit || !editDraft.trim()}
                          onClick={() => void handleSaveEdit(mem.id)}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setEditingId(null);
                            setEditDraft('');
                          }}
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                    <div className="text-[11px] font-mono text-slate-500">
                      Provenance: {mem.provenance} · Retention:{' '}
                      {mem.retentionDays === 'indefinite' || !mem.retentionDays
                        ? 'Indefinite'
                        : `${mem.retentionDays} days`}
                    </div>
                  </div>

                  {!isEditing && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setEditingId(mem.id);
                          setEditDraft(mem.summary);
                        }}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => onRequestDeleteMemory(mem)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </Button>
                    </div>
                  )}
                </div>
              </Panel>
            );
          })
        )}
      </div>
    </div>
  );
}

export function PermissionsSecurityScreen({
  rules,
  approvals,
  events,
  authStatus,
  controlPlane,
  onOpenAuthModal,
  onReviewApproval,
  onDecideApproval,
  onEmergencyLock,
  onSetAutonomyMode,
  onSetPolicy,
  onUpdateBudgets,
  onResetUsage,
  onTriggerEmergencyStop,
  onResumeControlPlane,
  onRefreshControlPlane,
}: {
  rules: PermissionRule[];
  approvals: ApprovalRequest[];
  events: CanonicalEventEnvelope[];
  authStatus: OwnerAuthStatusPayload | null;
  controlPlane?: ControlPlaneStatusPayload | null;
  onOpenAuthModal: () => void;
  onReviewApproval: (req: ApprovalRequest) => void;
  onDecideApproval: (id: string, decision: 'approved' | 'rejected') => Promise<void>;
  onEmergencyLock: () => void;
  onSetAutonomyMode?: (mode: AutonomyMode) => Promise<{ ok: boolean; error?: string }>;
  onSetPolicy?: (payload: {
    targetId: string;
    targetType: string;
    decision: 'allow' | 'ask_every_time' | 'deny';
    scope: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onUpdateBudgets?: (payload: {
    maxLlmCallsSession: number;
    maxTokensDay: number;
    maxExecutionTimeoutSeconds: number;
    maxConcurrentTasks: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  onResetUsage?: () => Promise<{ ok: boolean; error?: string }>;
  onTriggerEmergencyStop?: (reason?: string) => Promise<{ ok: boolean; error?: string }>;
  onResumeControlPlane?: (reason?: string) => Promise<{ ok: boolean; error?: string }>;
  onRefreshControlPlane?: () => Promise<void>;
}) {
  const isProtected = Boolean(authStatus?.protectionActive);
  const isUnlocked = !isProtected || Boolean(authStatus?.authenticated);

  const budgets = controlPlane?.budgets;
  const activeModeMeta = getAutonomyModeMeta(controlPlane?.autonomyMode);
  const [cpBanner, setCpBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [savingCp, setSavingCp] = useState(false);

  const [maxCallsDraft, setMaxCallsDraft] = useState(String(budgets?.maxLlmCallsSession ?? 120));
  const [maxTokensDraft, setMaxTokensDraft] = useState(String(budgets?.maxTokensDay ?? 250000));
  const [timeoutDraft, setTimeoutDraft] = useState(String(budgets?.maxExecutionTimeoutSeconds ?? 30));
  const [concurrencyDraft, setConcurrencyDraft] = useState(String(budgets?.maxConcurrentTasks ?? 4));

  const [policyTargetId, setPolicyTargetId] = useState('system.health');
  const [policyTargetType, setPolicyTargetType] = useState('tool');
  const [policyDecision, setPolicyDecision] = useState<'allow' | 'ask_every_time' | 'deny'>('allow');
  const [policyScope, setPolicyScope] = useState('workspace');

  useEffect(() => {
    if (!budgets) return;
    setMaxCallsDraft(String(budgets.maxLlmCallsSession));
    setMaxTokensDraft(String(budgets.maxTokensDay));
    setTimeoutDraft(String(budgets.maxExecutionTimeoutSeconds));
    setConcurrencyDraft(String(budgets.maxConcurrentTasks));
  }, [
    budgets?.maxLlmCallsSession,
    budgets?.maxTokensDay,
    budgets?.maxExecutionTimeoutSeconds,
    budgets?.maxConcurrentTasks,
  ]);

  const callsPct = computeBudgetUsagePercent(
    budgets?.sessionLlmCalls ?? 0,
    budgets?.maxLlmCallsSession ?? 120,
  );
  const tokensPct = computeBudgetUsagePercent(
    budgets?.dailyTokensUsed ?? 0,
    budgets?.maxTokensDay ?? 250000,
  );

  const handleModeSwitch = async (mode: AutonomyMode) => {
    if (!onSetAutonomyMode) return;
    setSavingCp(true);
    setCpBanner(null);
    try {
      const res = await onSetAutonomyMode(mode);
      setCpBanner({
        ok: res.ok,
        text: res.ok
          ? `Control Plane autonomy mode persisted to "${mode}".`
          : res.error ?? 'Failed to switch autonomy mode.',
      });
    } finally {
      setSavingCp(false);
    }
  };

  const handleSaveBudgets = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateBudgets) return;
    setSavingCp(true);
    setCpBanner(null);
    try {
      const res = await onUpdateBudgets({
        maxLlmCallsSession: Math.max(1, Number(maxCallsDraft) || 120),
        maxTokensDay: Math.max(500, Number(maxTokensDraft) || 250000),
        maxExecutionTimeoutSeconds: Math.max(5, Number(timeoutDraft) || 30),
        maxConcurrentTasks: Math.max(1, Number(concurrencyDraft) || 4),
      });
      setCpBanner({
        ok: res.ok,
        text: res.ok
          ? 'Execution budgets & concurrency caps persisted to SQLite.'
          : res.error ?? 'Failed to update execution budgets.',
      });
    } finally {
      setSavingCp(false);
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSetPolicy || !policyTargetId.trim()) return;
    setSavingCp(true);
    setCpBanner(null);
    try {
      const res = await onSetPolicy({
        targetId: policyTargetId.trim(),
        targetType: policyTargetType,
        decision: policyDecision,
        scope: policyScope,
      });
      setCpBanner({
        ok: res.ok,
        text: res.ok
          ? `Policy rule for "${policyTargetId.trim()}" saved (${policyDecision}).`
          : res.error ?? 'Failed to save Control Plane policy.',
      });
    } finally {
      setSavingCp(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Unified Control Plane & Kill Switch */}
      <Panel className={controlPlane?.emergencyLocked ? 'border-rose-500/45' : 'border-gold-champagne/30'}>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-gold-champagne" />
              <span>AYAT Central Control Plane &amp; Autonomy Governance</span>
            </span>
          }
          subtitle="Single enforcement authority across chat, LLM routing, tools, background tasks, desktop control, and self-engineering."
          action={
            <div className="flex flex-wrap items-center gap-2">
              {onRefreshControlPlane && (
                <Button size="sm" variant="secondary" onClick={() => void onRefreshControlPlane()}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Sync Control Plane</span>
                </Button>
              )}
              {controlPlane?.emergencyLocked ? (
                <Button
                  size="sm"
                  variant="primary"
                  disabled={savingCp}
                  onClick={() =>
                    void onResumeControlPlane?.('Normal operation resumed from Control Plane').then(
                      (res) =>
                        setCpBanner({
                          ok: Boolean(res.ok),
                          text: res.ok
                            ? 'Emergency lock cleared; workers & tools restored.'
                            : res.error ?? 'Failed to resume Control Plane.',
                        }),
                    )
                  }
                >
                  <Unlock className="h-3.5 w-3.5" />
                  <span>Resume Normal Operation</span>
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="danger"
                  disabled={savingCp}
                  onClick={() =>
                    void (onTriggerEmergencyStop
                      ? onTriggerEmergencyStop('Owner activated Control Plane kill switch').then(
                          (res) =>
                            setCpBanner({
                              ok: Boolean(res.ok),
                              text: res.ok
                                ? 'Unified Emergency Kill Switch active — running tasks paused and executions halted.'
                                : res.error ?? 'Emergency stop failed.',
                            }),
                        )
                      : onEmergencyLock())
                  }
                >
                  <AlertOctagon className="h-3.5 w-3.5" />
                  <span>Emergency Stop</span>
                </Button>
              )}
            </div>
          }
        />

        <div className="p-4 space-y-4">
          {cpBanner && (
            <div
              className={`rounded-lg px-3.5 py-2 text-xs font-mono border ${
                cpBanner.ok
                  ? 'bg-emerald-deep/45 border-emerald-400/35 text-emerald-200'
                  : 'bg-rose-500/10 border-rose-400/30 text-rose-200'
              }`}
            >
              {cpBanner.text}
            </div>
          )}

          {controlPlane?.emergencyLocked && (
            <div className="rounded-lg bg-rose-500/15 border border-rose-400/40 px-3.5 py-2.5 text-xs text-rose-100">
              <strong>EMERGENCY LOCK ACTIVE:</strong> {controlPlane.lockedReason || 'All LLM turns, tools, tasks, and computer automation are halted until resumed.'}
            </div>
          )}

          {/* 4 Autonomy Modes */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-ivory-warm">
                Autonomy Mode ({activeModeMeta.label})
              </span>
              <span className="text-[11px] font-mono text-slate-400">
                High-impact actions require HMAC confirmation even in Autonomous mode
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {(Object.values(AUTONOMY_MODE_DETAILS) as (typeof AUTONOMY_MODE_DETAILS)[AutonomyMode][]).map(
                (mode) => {
                  const selected = (controlPlane?.autonomyMode ?? 'supervised') === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      disabled={savingCp}
                      onClick={() => void handleModeSwitch(mode.id)}
                      className={`rounded-lg p-3 text-start border cursor-pointer transition-colors ${
                        selected
                          ? 'bg-emerald-deep/55 border-gold-champagne/60 text-ivory-warm'
                          : 'bg-[#0E1315] border-white/[0.07] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-ivory-warm">{mode.label}</span>
                        <StatusToneText tone={selected ? mode.badgeTone : 'info'}>
                          {selected ? 'ACTIVE' : mode.id}
                        </StatusToneText>
                      </div>
                      <div className="text-[11px] text-gold-champagne mt-1">{mode.tagline}</div>
                      <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                        {mode.description}
                      </p>
                    </button>
                  );
                },
              )}
            </div>
          </div>

          {/* Execution Budgets & Security Boundaries */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <form
              onSubmit={handleSaveBudgets}
              className="lg:col-span-7 rounded-lg bg-[#0E1315] border border-white/[0.07] p-3.5 space-y-3 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-ivory-warm inline-flex items-center gap-1.5">
                  <Cpu className="h-3.5 w-3.5 text-gold-champagne" />
                  <span>Execution Budgets &amp; Usage Caps</span>
                </span>
                {onResetUsage && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={savingCp}
                    onClick={() =>
                      void onResetUsage().then((res) =>
                        setCpBanner({
                          ok: res.ok,
                          text: res.ok ? 'Session LLM call and daily token counters reset.' : res.error ?? 'Reset failed.',
                        }),
                      )
                    }
                  >
                    Reset Usage Counters
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="flex justify-between font-mono text-[11px]">
                    <span className="text-slate-400">Session LLM Calls</span>
                    <span className="text-gold-champagne tabular-nums">
                      {budgets?.sessionLlmCalls ?? 0} / {budgets?.maxLlmCallsSession ?? 120} ({callsPct}%)
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                    <div className="h-full bg-gold-champagne" style={{ width: `${callsPct}%` }} />
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between font-mono text-[11px]">
                    <span className="text-slate-400">Daily Token Usage</span>
                    <span className="text-emerald-300 tabular-nums">
                      {budgets?.dailyTokensUsed ?? 0} / {budgets?.maxTokensDay ?? 250000} ({tokensPct}%)
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                    <div className="h-full bg-emerald-400" style={{ width: `${tokensPct}%` }} />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400 block">Max Calls / Session</span>
                  <TextInput
                    type="number"
                    min={1}
                    value={maxCallsDraft}
                    onChange={(e) => setMaxCallsDraft(e.target.value)}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400 block">Max Tokens / Day</span>
                  <TextInput
                    type="number"
                    min={500}
                    step={500}
                    value={maxTokensDraft}
                    onChange={(e) => setMaxTokensDraft(e.target.value)}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400 block">Timeout (s)</span>
                  <TextInput
                    type="number"
                    min={5}
                    value={timeoutDraft}
                    onChange={(e) => setTimeoutDraft(e.target.value)}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400 block">Concurrency Cap</span>
                  <TextInput
                    type="number"
                    min={1}
                    value={concurrencyDraft}
                    onChange={(e) => setConcurrencyDraft(e.target.value)}
                  />
                </label>
              </div>

              <div className="flex justify-end">
                <Button type="submit" size="sm" variant="primary" disabled={savingCp || !onUpdateBudgets}>
                  Save Budgets
                </Button>
              </div>
            </form>

            <div className="lg:col-span-5 rounded-lg bg-[#0E1315] border border-white/[0.07] p-3.5 space-y-2.5 text-xs">
              <div className="font-semibold text-ivory-warm inline-flex items-center gap-1.5">
                <Shield className="h-3.5 w-3.5 text-gold-champagne" />
                <span>Workspace &amp; Outbound Network Boundaries</span>
              </div>
              <div className="space-y-1">
                <div className="text-[11px] text-slate-400">Workspace File Confinement</div>
                <div className="font-mono text-[11px] text-emerald-300 break-all">
                  {controlPlane?.workspaceRoot ?? 'Probing workspace root...'}
                </div>
              </div>
              <div className="space-y-1">
                <div className="text-[11px] text-slate-400">
                  Outbound Domain Allowlist ({controlPlane?.domainAllowlist?.length ?? 0} verified hosts)
                </div>
                <div className="font-mono text-[11px] text-slate-300 leading-relaxed break-words">
                  {(controlPlane?.domainAllowlist ?? []).join(', ') || 'Loaded from Python Control Plane'}
                </div>
              </div>
              <div className="space-y-1">
                <div className="text-[11px] text-slate-400">Always-Gated High-Impact Actions (HMAC)</div>
                <div className="font-mono text-[11px] text-gold-champagne">
                  {(controlPlane?.highImpactActions ?? ['delete_data', 'desktop_control', 'send_email', 'send_message']).join(', ')}
                </div>
              </div>
            </div>
          </div>

          {/* Persisted Control Plane Policies Editor */}
          <div className="rounded-lg bg-[#0E1315] border border-white/[0.07] p-3.5 space-y-3 text-xs">
            <div className="font-semibold text-ivory-warm inline-flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5 text-gold-champagne" />
              <span>Persisted Tool &amp; Capability Policies ({controlPlane?.policies?.length ?? 0})</span>
            </div>
            <form onSubmit={handleSavePolicy} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <label className="sm:col-span-4 space-y-1">
                <span className="text-[11px] text-slate-400 block">Target ID (tool / capability)</span>
                <TextInput
                  value={policyTargetId}
                  onChange={(e) => setPolicyTargetId(e.target.value)}
                  placeholder="e.g. system.health or files.write_note"
                />
              </label>
              <label className="sm:col-span-2 space-y-1">
                <span className="text-[11px] text-slate-400 block">Target Type</span>
                <SelectInput value={policyTargetType} onChange={(e) => setPolicyTargetType(e.target.value)}>
                  <option value="tool">Tool</option>
                  <option value="capability">Capability</option>
                  <option value="connector">Connector</option>
                </SelectInput>
              </label>
              <label className="sm:col-span-3 space-y-1">
                <span className="text-[11px] text-slate-400 block">Decision</span>
                <SelectInput
                  value={policyDecision}
                  onChange={(e) =>
                    setPolicyDecision(e.target.value as 'allow' | 'ask_every_time' | 'deny')
                  }
                >
                  <option value="allow">allow</option>
                  <option value="ask_every_time">ask_every_time</option>
                  <option value="deny">deny</option>
                </SelectInput>
              </label>
              <label className="sm:col-span-2 space-y-1">
                <span className="text-[11px] text-slate-400 block">Scope</span>
                <TextInput value={policyScope} onChange={(e) => setPolicyScope(e.target.value)} />
              </label>
              <div className="sm:col-span-1">
                <Button type="submit" size="sm" variant="secondary" className="w-full" disabled={savingCp || !onSetPolicy}>
                  Set
                </Button>
              </div>
            </form>

            {(controlPlane?.policies?.length ?? 0) > 0 && (
              <div className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
                {controlPlane!.policies.map((pol) => (
                  <div
                    key={pol.targetId}
                    className="py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                  >
                    <div>
                      <span className="font-mono text-slate-100">{pol.targetId}</span>
                      <span className="text-slate-500 ml-2">
                        ({pol.targetType} · {pol.scope}) — {summarizePolicyDecision(pol.decision)}
                      </span>
                    </div>
                    <StatusToneText
                      tone={pol.decision === 'allow' ? 'healthy' : pol.decision === 'deny' ? 'danger' : 'warning'}
                    >
                      {pol.decision.replace(/_/g, ' ')}
                    </StatusToneText>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Panel>

      {/* Owner Auth Scrypt Vault Status */}
      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-gold-champagne" />
              <span>Owner Session &amp; Scrypt Security Vault</span>
            </span>
          }
          subtitle="Protects state-mutating companion, MCP probe, and computer-resume routes using Bearer tokens."
          action={
            <Button size="sm" variant="primary" onClick={onOpenAuthModal}>
              {isUnlocked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
              <span>{isProtected ? (isUnlocked ? 'Manage Session' : 'Unlock Vault') : 'Claim Passcode'}</span>
            </Button>
          }
        />
        <div className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
            <div className="text-slate-500">Protection Active</div>
            <div className="mt-1">
              <StatusToneText tone={isProtected ? 'healthy' : 'info'}>
                {isProtected ? 'ENFORCED' : 'OPEN / FIRST CLAIM'}
              </StatusToneText>
            </div>
          </div>
          <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
            <div className="text-slate-500">Session State</div>
            <div className="mt-1">
              <StatusToneText tone={isUnlocked ? 'healthy' : 'warning'}>
                {isUnlocked ? 'AUTHENTICATED' : 'LOCKED'}
              </StatusToneText>
            </div>
          </div>
          <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
            <div className="text-slate-500">SQLite Claimed</div>
            <div className="text-sm font-mono text-slate-200 mt-1">
              {String(authStatus?.claimedInDb ?? false)}
            </div>
          </div>
          <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
            <div className="text-slate-500">Env Passcode</div>
            <div className="text-sm font-mono text-slate-200 mt-1">
              {String(authStatus?.envPasscodeConfigured ?? false)}
            </div>
          </div>
        </div>
      </Panel>

      {/* Capability Permission Matrix */}
      <Panel className="overflow-hidden">
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-gold-champagne" />
              <span>Capability Permission Matrix (Phase 19 &amp; 87)</span>
            </span>
          }
          action={
            <Button size="sm" variant="danger" onClick={onEmergencyLock}>
              <AlertOctagon className="h-3.5 w-3.5" />
              <span>Emergency Lock Modal</span>
            </Button>
          }
        />
        <div className="divide-y divide-white/[0.06]">
          {rules.map((r) => (
            <div
              key={r.id}
              className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div>
                <div className="text-slate-100 font-medium">{r.capability}</div>
                <div className="text-[11px] font-mono text-slate-500">{r.scope}</div>
              </div>
              <div className="flex items-center gap-2 font-mono text-[11px] shrink-0">
                <span className="rounded px-2 py-0.5 bg-white/[0.06] text-slate-300 uppercase">
                  {r.tier.replace('_', ' ')}
                </span>
                <StatusToneText tone={r.policy === 'allow' ? 'healthy' : 'warning'}>
                  {r.policy.replace(/_/g, ' ')}
                </StatusToneText>
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Live Approval Queue */}
        <Panel>
          <PanelHeader
            title="Live Approval Queue (`GET /api/approvals`)"
            action={<span className="text-[11px] font-mono text-slate-400">{approvals.length} total</span>}
          />
          <div className="p-4 space-y-2.5">
            {approvals.length === 0 ? (
              <EmptyState
                title="No pending approvals"
                description="High-risk actions (file deletion, desktop automation, outbound messaging) pause here until approved."
              />
            ) : (
              approvals.map((apr) => (
                <div
                  key={apr.id}
                  className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-100">{apr.title}</span>
                    <StatusToneText
                      tone={
                        apr.status === 'approved'
                          ? 'healthy'
                          : apr.status === 'rejected'
                            ? 'danger'
                            : 'warning'
                      }
                    >
                      {apr.status}
                    </StatusToneText>
                  </div>
                  <p className="text-slate-400">{apr.description}</p>
                  {apr.status === 'pending' && (
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="primary" onClick={() => onReviewApproval(apr)}>
                        Open Modal Gate
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void onDecideApproval(apr.id, 'rejected')}
                      >
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </Panel>

        {/* Redacted Audit Log */}
        <Panel>
          <PanelHeader title="Audit Events (Secret-Redacted)" />
          <div className="p-4 space-y-2 max-h-80 overflow-y-auto">
            {events.length === 0 ? (
              <EmptyState
                title="No audit events yet"
                description="Runtime security and tool decisions appear here automatically."
              />
            ) : (
              events.slice(0, 30).map((ev) => (
                <div
                  key={ev.eventId}
                  className="rounded-lg bg-[#0E1315] border border-white/[0.06] px-3 py-2 text-[11px] font-mono"
                >
                  <div className="flex justify-between text-gold-champagne">
                    <span>{ev.type}</span>
                    <span className="text-slate-500">{ev.source}</span>
                  </div>
                  <div className="text-slate-400 truncate mt-0.5">
                    {JSON.stringify(ev.payload)}
                  </div>
                </div>
              ))
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}
