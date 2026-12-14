import {
  AlertTriangle,
  Archive,
  Boxes,
  CheckCircle2,
  Factory,
  FileCode2,
  FlaskConical,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Undo2,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  EmptyState,
  Panel,
  PanelHeader,
  SelectInput,
  StatusToneText,
  TextArea,
  TextInput,
} from '../components/ui/Primitives.tsx';
import {
  approveFactoryRelease,
  cancelFactoryBuild,
  compileFactoryActionContract,
  createFactoryProposal,
  decideFactoryProposal,
  exportFactoryProposal,
  factoryProposalLifecycle,
  fetchFactoryActionContracts,
  fetchFactoryApps,
  fetchFactoryCapabilities,
  fetchFactoryMissions,
  fetchFactoryOverview,
  fetchFactoryProposals,
  fetchFactoryRecovery,
  registerFactoryCapability,
  setFactoryCapabilityActivation,
  startFactoryBuild,
} from '../lib/ayatClient.ts';
import type {
  FactoryActionContract,
  FactoryCapabilityManifest,
  FactoryMissionEvent,
  FactoryOverviewPayload,
  FactoryProposal,
  FactoryRecoveryPayload,
  ScreenId,
} from '../types/ayat.ts';

export type FactoryScreenMode =
  | 'application-factory'
  | 'capability-foundry'
  | 'app-library'
  | 'build-workspace'
  | 'mission-recorder'
  | 'verification-centre'
  | 'recovery-centre';

interface FactoryScreensProps {
  mode: FactoryScreenMode;
  connectionStatus: 'connected' | 'disconnected' | 'reconnecting' | 'error';
  onNavigate?: (screen: ScreenId) => void;
}

const PERMISSION_OPTIONS = [
  'read_only',
  'workspace_read',
  'workspace_write',
  'network_access',
  'process_execution',
  'desktop_control',
] as const;

const CAPABILITY_CATEGORIES = [
  'native_python_tool',
  'agent_skill',
  'mcp_server',
  'mcp_client',
  'api_adapter',
  'sdk_adapter',
  'workflow',
  'application_module',
  'documentation_connector',
  'knowledge_connector',
] as const;

function splitLines(raw: string): string[] {
  return raw
    .split(/\n|,/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function toneForStatus(status: string): 'healthy' | 'warning' | 'danger' | 'info' | 'muted' {
  const s = status.toLowerCase();
  if (['active', 'passed', 'approved', 'recorded', 'ready'].some((k) => s.includes(k))) return 'healthy';
  if (['blocked', 'pending', 'building', 'review', 'proposed'].some((k) => s.includes(k))) return 'warning';
  if (['failed', 'rejected', 'error', 'cancelled'].some((k) => s.includes(k))) return 'danger';
  return 'muted';
}

export function FactoryScreens({ mode, connectionStatus, onNavigate }: FactoryScreensProps) {
  const [overview, setOverview] = useState<FactoryOverviewPayload | null>(null);
  const [proposals, setProposals] = useState<FactoryProposal[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<FactoryCapabilityManifest[]>([]);
  const [apps, setApps] = useState<Record<string, unknown>[]>([]);
  const [missions, setMissions] = useState<FactoryMissionEvent[]>([]);
  const [contracts, setContracts] = useState<FactoryActionContract[]>([]);
  const [recovery, setRecovery] = useState<FactoryRecoveryPayload | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [kindFilter, setKindFilter] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ tone: 'ok' | 'warn' | 'danger'; text: string } | null>(null);
  const [loading, setLoading] = useState(true);

  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [summary, setSummary] = useState('');
  const [category, setCategory] = useState('developer_tools');
  const [requirements, setRequirements] = useState('');
  const [dependencies, setDependencies] = useState('react\ntypescript');
  const [permissions, setPermissions] = useState('read_only');
  const [proposalKind, setProposalKind] = useState<'application' | 'capability'>('application');

  const [capName, setCapName] = useState('');
  const [capDescription, setCapDescription] = useState('');
  const [capCategory, setCapCategory] = useState<string>('native_python_tool');
  const [capLicense, setCapLicense] = useState('mit');
  const [capPerms, setCapPerms] = useState('read_only');

  const [contractObjective, setContractObjective] = useState('');
  const [contractSteps, setContractSteps] = useState('');

  const selected = useMemo(
    () => proposals.find((p) => p.id === selectedId) ?? null,
    [proposals, selectedId],
  );

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, props, caps, appList, missionList, recoveryData, contractList] = await Promise.all([
        fetchFactoryOverview(),
        fetchFactoryProposals({
          status: statusFilter || undefined,
          kind: kindFilter || undefined,
          q: query || undefined,
          limit: 80,
        }),
        fetchFactoryCapabilities({ q: query || undefined }),
        fetchFactoryApps(),
        fetchFactoryMissions({ limit: 100 }),
        fetchFactoryRecovery(),
        fetchFactoryActionContracts(),
      ]);
      if (ov?.ok) setOverview(ov);
      if (props?.ok) {
        setProposals(props.proposals ?? []);
        if (selectedId && !(props.proposals ?? []).some((p) => p.id === selectedId)) {
          setSelectedId(props.proposals?.[0]?.id ?? null);
        } else if (!selectedId && props.proposals?.[0]) {
          setSelectedId(props.proposals[0].id);
        }
      }
      if (caps?.ok) setCapabilities(caps.capabilities ?? []);
      if (appList?.ok) setApps(appList.apps ?? []);
      if (missionList?.ok) setMissions(missionList.missions ?? []);
      if (recoveryData?.ok) setRecovery(recoveryData);
      if (contractList?.ok) setContracts(contractList.contracts ?? []);
      if (!props?.ok && props?.error) {
        setBanner({ tone: 'danger', text: props.error });
      }
    } catch (err) {
      setBanner({
        tone: 'danger',
        text: err instanceof Error ? err.message : 'Factory API refresh failed.',
      });
    } finally {
      setLoading(false);
    }
  }, [kindFilter, query, selectedId, statusFilter]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const runAction = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(true);
    setBanner(null);
    try {
      const result = (await fn()) as { ok?: boolean; error?: string; status?: string; note?: string };
      if (result && result.ok === false) {
        setBanner({
          tone:
            result.status === 'blocked_sandbox_unavailable' || result.status === 'blocked_sandbox_daemon_unreachable'
              ? 'warn'
              : 'danger',
          text: result.error || result.status || `${label} failed.`,
        });
      } else {
        setBanner({
          tone: 'ok',
          text: result?.note || `${label} completed.`,
        });
      }
      await refresh();
    } catch (err) {
      setBanner({
        tone: 'danger',
        text: err instanceof Error ? err.message : `${label} failed.`,
      });
    } finally {
      setBusy(false);
    }
  };

  const heading = {
    'application-factory': 'Application Factory',
    'capability-foundry': 'Capability Foundry',
    'app-library': 'App Library',
    'build-workspace': 'Build Workspace',
    'mission-recorder': 'Mission Recorder',
    'verification-centre': 'Verification Centre',
    'recovery-centre': 'Recovery Centre',
  }[mode];

  const disconnected = connectionStatus !== 'connected';

  return (
    <div className="space-y-4 pb-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ivory-warm flex items-center gap-2">
            <Factory className="h-5 w-5 text-gold-champagne" />
            {heading}
          </h1>
          <p className="mt-1 text-sm text-[#9AA5B1] max-w-3xl">
            Live Python-runtime factory controls. Generated code never executes on the host; isolated builds
            require Docker/Podman. Spoken languages remain Hinglish and Urdu only.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => void refresh()} disabled={busy || loading}>
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Refresh
          </Button>
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-lg border px-3 py-2 text-sm ${
            banner.tone === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-100'
              : banner.tone === 'warn'
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-100'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-100'
          }`}
        >
          {banner.text}
        </div>
      )}

      {disconnected && (
        <Panel className="p-3 border-amber-500/25">
          <div className="flex items-start gap-2 text-sm text-amber-100">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
            <div>
              Host/runtime reports <strong>{connectionStatus}</strong>. Factory APIs still target the local
              gateway; empty lists mean no live records, not sample data.
            </div>
          </div>
        </Panel>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Panel className="p-3">
          <div className="text-[10px] uppercase tracking-[0.14em] text-[#7E8B97]">Proposals</div>
          <div className="mt-1 text-2xl font-semibold text-ivory-warm">{overview?.counts.proposals ?? '—'}</div>
        </Panel>
        <Panel className="p-3">
          <div className="text-[10px] uppercase tracking-[0.14em] text-[#7E8B97]">Capabilities</div>
          <div className="mt-1 text-2xl font-semibold text-ivory-warm">{overview?.counts.capabilities ?? '—'}</div>
        </Panel>
        <Panel className="p-3">
          <div className="text-[10px] uppercase tracking-[0.14em] text-[#7E8B97]">Missions</div>
          <div className="mt-1 text-2xl font-semibold text-ivory-warm">{overview?.counts.missions ?? '—'}</div>
        </Panel>
        <Panel className="p-3">
          <div className="text-[10px] uppercase tracking-[0.14em] text-[#7E8B97]">Sandbox</div>
          <div className="mt-1 text-sm font-medium text-ivory-warm">
            <StatusToneText tone={overview?.sandbox.available ? 'healthy' : 'warning'}>
              {overview?.sandbox.status ?? 'unknown'}
            </StatusToneText>
          </div>
          <p className="mt-1 text-xs text-[#9AA5B1]">{overview?.sandbox.message}</p>
        </Panel>
      </div>

      {(mode === 'application-factory' || mode === 'build-workspace' || mode === 'verification-centre') && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
          <Panel>
            <PanelHeader
              title="Create proposal"
              subtitle="Persisted in SQLite via the Python factory registry"
            />
            <form
              className="space-y-3 p-4"
              onSubmit={(e) => {
                e.preventDefault();
                void runAction('Create proposal', () =>
                  createFactoryProposal({
                    kind: proposalKind,
                    title: title.trim(),
                    objective: objective.trim(),
                    summary: summary.trim(),
                    category: category.trim() || 'general',
                    requirements: splitLines(requirements),
                    dependencies: splitLines(dependencies),
                    requestedPermissions: splitLines(permissions),
                  }),
                ).then(() => {
                  setTitle('');
                  setObjective('');
                  setSummary('');
                });
              }}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <SelectInput
                  value={proposalKind}
                  onChange={(e) => setProposalKind(e.target.value as 'application' | 'capability')}
                  aria-label="Proposal kind"
                >
                  <option value="application">application</option>
                  <option value="capability">capability</option>
                </SelectInput>
                <TextInput
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="category"
                  aria-label="Category"
                />
              </div>
              <TextInput
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Title"
                required
                aria-label="Title"
              />
              <TextArea
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
                placeholder="Objective"
                required
                rows={3}
                aria-label="Objective"
              />
              <TextArea
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Summary (optional)"
                rows={2}
                aria-label="Summary"
              />
              <TextArea
                value={requirements}
                onChange={(e) => setRequirements(e.target.value)}
                placeholder="Requirements (one per line)"
                rows={3}
                aria-label="Requirements"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <TextArea
                  value={dependencies}
                  onChange={(e) => setDependencies(e.target.value)}
                  placeholder="Dependencies"
                  rows={3}
                  aria-label="Dependencies"
                />
                <TextArea
                  value={permissions}
                  onChange={(e) => setPermissions(e.target.value)}
                  placeholder={`Permissions: ${PERMISSION_OPTIONS.join(', ')}`}
                  rows={3}
                  aria-label="Requested permissions"
                />
              </div>
              <Button type="submit" variant="primary" disabled={busy || !title.trim() || !objective.trim()}>
                <Plus className="h-3.5 w-3.5" />
                Submit proposal
              </Button>
            </form>
          </Panel>

          <Panel>
            <PanelHeader
              title="Browse & filter"
              subtitle="Only live runtime records"
              action={
                <div className="flex gap-2">
                  <TextInput
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search"
                    className="w-36"
                    aria-label="Search proposals"
                  />
                  <SelectInput
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    aria-label="Status filter"
                  >
                    <option value="">all statuses</option>
                    {[
                      'proposed',
                      'reviewed',
                      'approved',
                      'building',
                      'blocked',
                      'failed',
                      'release_approval',
                      'active',
                      'rejected',
                      'archived',
                    ].map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </SelectInput>
                  <SelectInput
                    value={kindFilter}
                    onChange={(e) => setKindFilter(e.target.value)}
                    aria-label="Kind filter"
                  >
                    <option value="">all kinds</option>
                    <option value="application">application</option>
                    <option value="capability">capability</option>
                  </SelectInput>
                </div>
              }
            />
            <div className="max-h-[28rem] overflow-y-auto divide-y divide-[#F7F2E7]/[0.06]">
              {proposals.length === 0 ? (
                <EmptyState
                  title="No factory proposals"
                  description="Create a proposal to begin. Empty means empty — not SAMPLE."
                />
              ) : (
                proposals.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedId(p.id)}
                    className={`w-full text-start px-4 py-3 hover:bg-ivory-warm/[0.03] ${
                      selectedId === p.id ? 'bg-emerald-deep/35' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-medium text-ivory-warm truncate">{p.title}</div>
                      <StatusToneText tone={toneForStatus(p.status)}>{p.status}</StatusToneText>
                    </div>
                    <div className="mt-1 text-[11px] font-mono text-[#7E8B97]">
                      {p.id} · {p.kind} · exec={p.executionAllowed ? 'allowed' : 'denied'}
                    </div>
                  </button>
                ))
              )}
            </div>
          </Panel>
        </div>
      )}

      {selected && (mode === 'application-factory' || mode === 'build-workspace' || mode === 'verification-centre') && (
        <Panel>
          <PanelHeader
            title={selected.title}
            subtitle={`${selected.id} · ${selected.lifecycle || selected.status}`}
            action={
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => void runAction('Mark reviewed', () => decideFactoryProposal(selected.id, 'mark_reviewed'))}
                >
                  Review
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busy}
                  onClick={() =>
                    void runAction('Approve for isolated build', () =>
                      decideFactoryProposal(selected.id, 'approve_for_isolated_build', 'Owner scope review'),
                    )
                  }
                >
                  Approve build
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busy}
                  onClick={() => void runAction('Reject', () => decideFactoryProposal(selected.id, 'reject'))}
                >
                  Reject
                </Button>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => void runAction('Start isolated build', () => startFactoryBuild(selected.id))}
                >
                  <FlaskConical className="h-3.5 w-3.5" />
                  Build
                </Button>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => void runAction('Cancel build', () => cancelFactoryBuild(selected.id))}
                >
                  Cancel build
                </Button>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    void runAction('Release approve', () => approveFactoryRelease(selected.id, 'Owner release gate'))
                  }
                >
                  Release approve
                </Button>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => void runAction('Activate', () => factoryProposalLifecycle(selected.id, 'activate'))}
                >
                  Activate
                </Button>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => void runAction('Disable', () => factoryProposalLifecycle(selected.id, 'disable'))}
                >
                  Disable
                </Button>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => void runAction('Archive', () => factoryProposalLifecycle(selected.id, 'archive'))}
                >
                  <Archive className="h-3.5 w-3.5" />
                  Archive
                </Button>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => void runAction('Restore', () => factoryProposalLifecycle(selected.id, 'restore'))}
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Restore
                </Button>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => void runAction('Export source', () => exportFactoryProposal(selected.id))}
                >
                  <FileCode2 className="h-3.5 w-3.5" />
                  Export
                </Button>
              </div>
            }
          />
          <div className="grid gap-4 p-4 lg:grid-cols-2">
            <div className="space-y-2 text-sm text-[#C9D1D8]">
              <p>{selected.objective}</p>
              <p className="text-xs text-[#7E8B97]">
                Permissions: {(selected.requestedPermissions || []).join(', ') || 'none'} · Dependencies:{' '}
                {(selected.dependencies || []).join(', ') || 'none'}
              </p>
              <p className="text-xs font-mono text-[#9AA5B1]">
                executionStatus={selected.executionStatus} · executionAllowed={String(selected.executionAllowed)}
              </p>
              {selected.build && (
                <div className="rounded-lg border border-ivory-warm/10 bg-[#0E1315] p-3 space-y-1">
                  <div className="text-xs uppercase tracking-wider text-[#7E8B97]">Build</div>
                  <div className="font-mono text-xs">{selected.build.buildId}</div>
                  <StatusToneText tone={toneForStatus(selected.build.status)}>{selected.build.status}</StatusToneText>
                  <ul className="mt-2 space-y-1 text-xs text-[#9AA5B1]">
                    {(selected.build.logs || []).slice(-6).map((log, idx) => (
                      <li key={`${log.at}-${idx}`}>
                        [{log.level}] {log.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <div className="space-y-2">
              <div className="text-xs uppercase tracking-wider text-[#7E8B97]">Verification report</div>
              {!selected.verification ? (
                <EmptyState title="No verification yet" description="Start a build to generate a quality-gate report." />
              ) : (
                <div className="rounded-lg border border-ivory-warm/10 bg-[#0E1315] p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-mono text-xs text-[#7E8B97]">{selected.verification.reportId}</span>
                    <StatusToneText tone={toneForStatus(selected.verification.overall)}>
                      {selected.verification.overall}
                    </StatusToneText>
                  </div>
                  <div className="text-xs text-[#9AA5B1]">
                    releaseApproved={String(selected.verification.releaseApproved)}
                  </div>
                  <ul className="space-y-1.5">
                    {selected.verification.steps.map((step) => (
                      <li key={step.id} className="flex items-start gap-2 text-xs">
                        {step.status === 'passed' ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 mt-0.5" />
                        ) : step.status === 'failed' ? (
                          <XCircle className="h-3.5 w-3.5 text-rose-400 mt-0.5" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5 text-amber-400 mt-0.5" />
                        )}
                        <span>
                          <span className="font-medium text-ivory-warm">{step.id}</span>{' '}
                          <StatusToneText tone={toneForStatus(step.status)}>{step.status}</StatusToneText>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </Panel>
      )}

      {mode === 'capability-foundry' && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <Panel>
            <PanelHeader title="Register capability manifest" subtitle="Inactive until verified — never auto-live" />
            <form
              className="space-y-3 p-4"
              onSubmit={(e) => {
                e.preventDefault();
                void runAction('Register capability', () =>
                  registerFactoryCapability({
                    name: capName.trim(),
                    description: capDescription.trim(),
                    category: capCategory,
                    license: capLicense.trim() || 'unknown',
                    requiredPermissions: splitLines(capPerms),
                  }),
                ).then(() => {
                  setCapName('');
                  setCapDescription('');
                });
              }}
            >
              <TextInput value={capName} onChange={(e) => setCapName(e.target.value)} placeholder="name" required />
              <TextArea
                value={capDescription}
                onChange={(e) => setCapDescription(e.target.value)}
                placeholder="description"
                required
                rows={3}
              />
              <SelectInput value={capCategory} onChange={(e) => setCapCategory(e.target.value)}>
                {CAPABILITY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </SelectInput>
              <TextInput value={capLicense} onChange={(e) => setCapLicense(e.target.value)} placeholder="license" />
              <TextArea
                value={capPerms}
                onChange={(e) => setCapPerms(e.target.value)}
                placeholder="required permissions"
                rows={2}
              />
              <Button type="submit" variant="primary" disabled={busy || !capName.trim() || !capDescription.trim()}>
                <Boxes className="h-3.5 w-3.5" />
                Register manifest
              </Button>
            </form>
          </Panel>
          <Panel>
            <PanelHeader title="Capability registry" subtitle={`${capabilities.length} manifests`} />
            <div className="max-h-[32rem] overflow-y-auto divide-y divide-[#F7F2E7]/[0.06]">
              {capabilities.length === 0 ? (
                <EmptyState title="No capability manifests" description="Register a foundry manifest to begin." />
              ) : (
                capabilities.map((cap) => (
                  <div key={cap.id} className="px-4 py-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-medium text-ivory-warm">{cap.name}</div>
                        <div className="text-[11px] font-mono text-[#7E8B97]">
                          {cap.id} · {cap.category} · live={String(cap.live)}
                        </div>
                      </div>
                      <StatusToneText tone={toneForStatus(cap.activationStatus)}>{cap.activationStatus}</StatusToneText>
                    </div>
                    <p className="text-xs text-[#9AA5B1]">{cap.description}</p>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          void runAction('Enable capability review', () =>
                            setFactoryCapabilityActivation(cap.id, true, 'Owner review enable'),
                          )
                        }
                      >
                        Enable review
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() =>
                          void runAction('Deactivate capability', () => setFactoryCapabilityActivation(cap.id, false))
                        }
                      >
                        Deactivate
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Panel>
        </div>
      )}

      {mode === 'app-library' && (
        <Panel>
          <PanelHeader title="App library" subtitle="Derived from proposal lifecycle states" />
          <div className="divide-y divide-[#F7F2E7]/[0.06]">
            {apps.length === 0 ? (
              <EmptyState
                title="No library apps yet"
                description="Apps appear after proposals reach preview/active/blocked/archived states."
              />
            ) : (
              apps.map((app) => (
                <div key={String(app.id)} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-medium text-ivory-warm">{String(app.title ?? app.id)}</div>
                    <div className="text-[11px] font-mono text-[#7E8B97]">
                      {String(app.id)} · v{String(app.version ?? 1)}
                    </div>
                  </div>
                  <StatusToneText tone={toneForStatus(String(app.status ?? ''))}>{String(app.status)}</StatusToneText>
                </div>
              ))
            )}
          </div>
        </Panel>
      )}

      {mode === 'mission-recorder' && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
          <Panel>
            <PanelHeader title="Mission events" subtitle="Structured factory/brain/build correlation log" />
            <div className="max-h-[36rem] overflow-y-auto divide-y divide-[#F7F2E7]/[0.06]">
              {missions.length === 0 ? (
                <EmptyState title="No mission events" description="Factory actions append real mission records." />
              ) : (
                missions.map((m) => (
                  <div key={m.id} className="px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-medium text-ivory-warm">{m.summary}</div>
                      <StatusToneText tone={toneForStatus(m.status)}>{m.status}</StatusToneText>
                    </div>
                    <div className="mt-1 text-[11px] font-mono text-[#7E8B97]">
                      {m.id} · {m.kind} · {m.correlationId} · {m.createdAt}
                    </div>
                  </div>
                ))
              )}
            </div>
          </Panel>
          <Panel>
            <PanelHeader title="Action compiler" subtitle="Validate execution contracts before dispatch" />
            <form
              className="space-y-3 p-4"
              onSubmit={(e) => {
                e.preventDefault();
                void runAction('Compile action contract', () =>
                  compileFactoryActionContract({
                    objective: contractObjective.trim(),
                    executionSteps: splitLines(contractSteps),
                    permissionRequirements: ['read_only'],
                    verificationCriteria: ['Owner reviews result'],
                    expectedDeliverables: ['Validated contract'],
                  }),
                ).then(() => {
                  setContractObjective('');
                  setContractSteps('');
                });
              }}
            >
              <TextArea
                value={contractObjective}
                onChange={(e) => setContractObjective(e.target.value)}
                placeholder="Objective"
                required
                rows={2}
              />
              <TextArea
                value={contractSteps}
                onChange={(e) => setContractSteps(e.target.value)}
                placeholder="Execution steps (one per line)"
                required
                rows={4}
              />
              <Button type="submit" variant="primary" disabled={busy || !contractObjective.trim() || !contractSteps.trim()}>
                Compile contract
              </Button>
            </form>
            <div className="border-t border-ivory-warm/[0.06] divide-y divide-[#F7F2E7]/[0.06] max-h-64 overflow-y-auto">
              {contracts.map((c) => (
                <div key={c.id} className="px-4 py-2 text-xs">
                  <div className="font-medium text-ivory-warm">{c.objective}</div>
                  <div className="font-mono text-[#7E8B97]">
                    {c.id} · validated={String(c.validated)} · dispatchAllowed={String(c.dispatchAllowed)}
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      )}

      {mode === 'recovery-centre' && (
        <Panel>
          <PanelHeader
            title="Recovery intelligence"
            subtitle="Evidence-based classifications; no automatic critical changes"
            action={
              onNavigate ? (
                <Button size="sm" variant="ghost" onClick={() => onNavigate('build-workspace')}>
                  Open build workspace
                </Button>
              ) : null
            }
          />
          <div className="p-4 space-y-4">
            {!recovery ? (
              <EmptyState title="No recovery snapshot" description="Refresh after factory activity." />
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border border-ivory-warm/10 p-3">
                    <div className="text-[10px] uppercase text-[#7E8B97]">Failures</div>
                    <div className="text-xl font-semibold">{recovery.failureCount}</div>
                  </div>
                  <div className="rounded-lg border border-ivory-warm/10 p-3">
                    <div className="text-[10px] uppercase text-[#7E8B97]">Blocked proposals</div>
                    <div className="text-xl font-semibold">{recovery.blockedProposalCount}</div>
                  </div>
                  <div className="rounded-lg border border-ivory-warm/10 p-3">
                    <div className="text-[10px] uppercase text-[#7E8B97]">Escalation</div>
                    <div className="text-sm font-medium">{recovery.escalation}</div>
                  </div>
                </div>
                <div className="text-xs font-mono text-[#9AA5B1]">
                  {Object.entries(recovery.classifications || {})
                    .map(([k, v]) => `${k}=${v}`)
                    .join(' · ') || 'No classifications'}
                </div>
                <div className="space-y-2">
                  {(recovery.recoveryProposals || []).length === 0 ? (
                    <EmptyState title="No recovery proposals" description="System is clear of classified factory failures." />
                  ) : (
                    recovery.recoveryProposals.map((item) => (
                      <div key={item.id} className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-amber-50">{item.proposal}</span>
                          <StatusToneText tone="warning">{item.severity}</StatusToneText>
                        </div>
                        <div className="mt-1 text-[11px] text-[#9AA5B1]">autoApply={String(item.autoApply)}</div>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        </Panel>
      )}

      <p className="text-[10px] text-center text-[#5F6B75] tracking-wide">
        AYAT project · tarikislam.in · authority={overview?.authority ?? 'ayat_python_runtime'}
      </p>
    </div>
  );
}
