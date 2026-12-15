import {
  Activity,
  Bot,
  CheckCircle2,
  GitBranch,
  HardDriveDownload,
  Layers,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
const AyatTerminal = lazy(() =>
  import('../components/AyatTerminal.tsx').then((m) => ({ default: m.AyatTerminal })),
);
import { MonacoCodePanel } from '../components/MonacoCodePanel.tsx';
import {
  Button,
  EmptyState,
  Panel,
  PanelHeader,
  SegmentedTabs,
  SelectInput,
  StatusToneText,
  TextArea,
  TextInput,
} from '../components/ui/Primitives.tsx';
import {
  activateEvolveReleaseCandidate,
  configureEvolveSchedule,
  createCustomSkill,
  decideResearchDiscovery,
  evaluateSkill,
  evolveSkillVersion,
  fetchEvolveOverview,
  fetchGitHubSummary,
  fetchResearchDiscoveries,
  fetchSupervisorDiagnostics,
  fetchVercelSummary,
  type ResearchDiscoveryRecord,
  rollbackEngineeringRun,
  runArchitectureScan,
  runAutonomousEngineeringCycle,
  runEvolveOoda,
  runResearchDiscovery,
  runSupervisorRepair,
  setEvolveAutonomyLevel,
} from '../lib/ayatClient.ts';
import type { DynamicAppConfig } from '../lib/providerEngine.ts';
import type {
  CanonicalEventEnvelope,
  BackupSnapshot,
  EvolutionOverviewPayload,
  SupervisorDiagnosticsPayload,
  SystemHealthPayload,
} from '../types/ayat.ts';

export function BackupRecoveryScreen({
  snapshots,
  onCreateBackup,
  onVerifyBackup,
}: {
  snapshots: BackupSnapshot[];
  onCreateBackup: () => Promise<void>;
  onVerifyBackup: (
    id: string,
  ) => Promise<{ ok: boolean; integrityCheck?: string; sha256Match?: boolean; error?: string }>;
}) {
  const [creating, setCreating] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [drillNote, setDrillNote] = useState<string | null>(null);

  const handleCreate = async () => {
    setCreating(true);
    setDrillNote(null);
    try {
      await onCreateBackup();
      setDrillNote('Created real SQLite Backup API snapshot with SHA-256 digest.');
    } finally {
      setCreating(false);
    }
  };

  const handleVerify = async (id: string) => {
    setVerifyingId(id);
    setDrillNote(null);
    try {
      const res = await onVerifyBackup(id);
      setDrillNote(
        res.ok
          ? `Restore Drill PASS (${id}): SHA-256 match=${String(res.sha256Match)}, PRAGMA integrity_check=${res.integrityCheck ?? 'ok'}`
          : `Restore Drill FAILED (${id}): ${res.error ?? 'Integrity check failed'}`,
      );
    } finally {
      setVerifyingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <HardDriveDownload className="h-4 w-4 text-gold-champagne" />
              <span>Live SQLite Hot Backups &amp; Staging Restore Drills (Phase 80)</span>
            </span>
          }
          subtitle="Creates atomic sqlite3.backup() snapshots with SHA-256 verification and staging PRAGMA integrity_check drills while excluding raw API keys."
          action={
            <Button
              variant="primary"
              size="sm"
              disabled={creating}
              onClick={() => void handleCreate()}
            >
              {creating ? 'Creating Snapshot...' : 'Create Live SQLite Snapshot'}
            </Button>
          }
        />
      </Panel>

      {drillNote && (
        <div className="rounded-lg bg-emerald-500/12 border border-emerald-400/30 px-4 py-2.5 text-xs font-mono text-emerald-200">
          {drillNote}
        </div>
      )}

      <div className="space-y-3">
        {snapshots.length === 0 ? (
          <EmptyState
            icon={<HardDriveDownload className="h-7 w-7" />}
            title="No SQLite snapshots created yet"
            description="Click Create Live SQLite Snapshot above to write an atomic verified backup of your memory, tasks, and conversation tables."
          />
        ) : (
          snapshots.map((b) => (
            <Panel key={b.id} className="p-4 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-ivory-warm">{b.id}</span>
                  <StatusToneText tone="healthy">LIVE SQLITE</StatusToneText>
                </div>
                <div className="flex items-center gap-2 font-mono text-[11px]">
                  <span className={b.restoreDrillPassed ? 'text-emerald-300' : 'text-amber-300'}>
                    {b.restoreDrillPassed
                      ? 'Restore Drill PASS'
                      : b.integrityVerified
                        ? 'SHA-256 Verified'
                        : 'Pending Drill'}
                  </span>
                  <span className="text-slate-500">·</span>
                  <span className="text-gold-champagne tabular-nums">{b.sizeMb} MB</span>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={verifyingId === b.id}
                    onClick={() => void handleVerify(b.id)}
                  >
                    {verifyingId === b.id ? 'Verifying...' : 'Run Restore Drill'}
                  </Button>
                </div>
              </div>
              <div className="font-mono text-[11px] text-slate-500 break-all">
                Cipher: {b.cipher} · SHA-256: {b.sha256}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-2.5 text-slate-300">
                  <span className="text-[10px] font-mono uppercase text-slate-500 block mb-1">
                    Included
                  </span>
                  {b.includes.join(' · ')}
                </div>
                <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-2.5 text-slate-300">
                  <span className="text-[10px] font-mono uppercase text-slate-500 block mb-1">
                    Excluded (Re-Link Checklist)
                  </span>
                  {b.excludes.join(' · ')}
                </div>
              </div>
            </Panel>
          ))
        )}
      </div>
    </div>
  );
}

export function UpdatesReliabilityScreen({
  systemHealth,
  onRefreshHealth,
}: {
  systemHealth: SystemHealthPayload | null;
  onRefreshHealth: () => Promise<void>;
}) {
  const [diag, setDiag] = useState<SupervisorDiagnosticsPayload | null>(null);
  const [loadingDiag, setLoadingDiag] = useState(true);
  const [repairing, setRepairing] = useState(false);
  const [repairBanner, setRepairBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [evolveOverview, setEvolveOverview] = useState<EvolutionOverviewPayload | null>(null);
  const [discoveries, setDiscoveries] = useState<ResearchDiscoveryRecord[]>([]);
  const [oodaTopic, setOodaTopic] = useState('silero vad piper tts fast mcp python');
  const [oodaBusy, setOodaBusy] = useState(false);
  const [rejectedCandidates, setRejectedCandidates] = useState<
    Array<{ title: string; sourceUrl: string; license: string; reason: string }>
  >([]);

  const loadDiagnostics = async () => {
    setLoadingDiag(true);
    try {
      const res = await fetchSupervisorDiagnostics();
      if (res.ok) {
        setDiag(res);
      } else {
        setRepairBanner({ ok: false, text: 'Supervisor diagnostics check returned non-OK status.' });
      }
    } catch (err) {
      setRepairBanner({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to reach /api/supervisor/diagnostics.',
      });
    } finally {
      setLoadingDiag(false);
    }
  };

  const loadPipelineData = async () => {
    try {
      const [ev, disc] = await Promise.all([fetchEvolveOverview(), fetchResearchDiscoveries(15)]);
      if (ev.ok) setEvolveOverview(ev);
      if (disc.ok) setDiscoveries(disc.discoveries ?? []);
    } catch {
      // ignore transient error
    }
  };

  useEffect(() => {
    void loadDiagnostics();
    void loadPipelineData();
  }, []);

  const handleRunOodaNow = async () => {
    setOodaBusy(true);
    setRepairBanner(null);
    try {
      const res = await runEvolveOoda({ topic: oodaTopic, trigger: 'manual' });
      setRejectedCandidates(res.rejectedCandidates ?? []);
      setRepairBanner({
        ok: res.ok,
        text:
          res.message ||
          res.error ||
          `OODA pipeline finished (${res.status ?? 'unknown'}). Deduplicated: ${res.deduplicatedCount ?? 0}.`,
      });
      await loadPipelineData();
    } catch (err) {
      setRepairBanner({
        ok: false,
        text: err instanceof Error ? err.message : 'OODA research run failed.',
      });
    } finally {
      setOodaBusy(false);
    }
  };

  const handleScheduleToggle = async (patch: {
    weeklyEnabled?: boolean;
    paused?: boolean;
    cancelActive?: boolean;
  }) => {
    setOodaBusy(true);
    try {
      const res = await configureEvolveSchedule(patch);
      if (res.ok) {
        setRepairBanner({ ok: true, text: 'Automatic research & upgrade schedule updated.' });
        await loadPipelineData();
      } else {
        setRepairBanner({ ok: false, text: res.error ?? 'Failed to update schedule.' });
      }
    } finally {
      setOodaBusy(false);
    }
  };

  const handleActivateRc = async (rcId: string, ownerApproved: boolean) => {
    setOodaBusy(true);
    try {
      const res = await activateEvolveReleaseCandidate(rcId, ownerApproved);
      setRepairBanner({
        ok: res.ok,
        text:
          res.message ||
          res.healthError ||
          res.error ||
          `Release candidate ${rcId} -> ${res.status ?? 'updated'}`,
      });
      await loadPipelineData();
    } finally {
      setOodaBusy(false);
    }
  };

  const handleRollbackRun = async (runId: string) => {
    setOodaBusy(true);
    try {
      const res = await rollbackEngineeringRun(runId);
      setRepairBanner({
        ok: res.ok,
        text: res.ok
          ? `Rolled back run ${runId} (${(res.restoredFiles ?? []).length} file(s) restored).`
          : res.error ?? 'Rollback failed.',
      });
      await loadPipelineData();
    } finally {
      setOodaBusy(false);
    }
  };

  const handleProbeAll = async () => {
    setRepairBanner(null);
    await Promise.all([onRefreshHealth(), loadDiagnostics()]);
  };

  const handleRunBoundedRepair = async () => {
    setRepairing(true);
    setRepairBanner(null);
    try {
      const res = await runSupervisorRepair(2);
      if (res.ok) {
        setRepairBanner({
          ok: true,
          text: `Bounded repair (Tier 0–2) finished: ${res.resolvedCount ?? 0} error(s) resolved, ${res.docsReindexed ?? 0} workspace doc(s) re-indexed, ${res.tier3AwaitingApproval ?? 0} Tier 3 item(s) held for confirmation.`,
        });
        await Promise.all([onRefreshHealth(), loadDiagnostics()]);
      } else {
        setRepairBanner({ ok: false, text: res.error ?? 'Bounded repair failed.' });
      }
    } catch (err) {
      setRepairBanner({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to execute /api/supervisor/repair.',
      });
    } finally {
      setRepairing(false);
    }
  };

  const repairTiers = [
    {
      tier: 'Tier 0',
      name: 'Health Probe & Cache Clear',
      action: 'Automatic, read-only diagnostics, zero config mutation.',
    },
    {
      tier: 'Tier 1',
      name: 'Bounded Service Restart',
      action: 'Max 3 restarts/15 min for audio/gateway workers with backoff.',
    },
    {
      tier: 'Tier 2',
      name: 'Safe Failover Switch',
      action: 'Automatic switch to healthy backup provider or energy VAD fallback.',
    },
    {
      tier: 'Tier 3',
      name: 'Rollback / Config Repair',
      action: 'Requires explicit human confirmation via Approval Modal.',
    },
  ];

  const py = systemHealth?.components?.pythonRuntime;
  const errorInbox = diag?.errorInbox ?? [];

  return (
    <div className="space-y-5">
      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-gold-champagne" />
              <span>Supervisor Reliability &amp; Bounded Self-Repair (Phase 81)</span>
            </span>
          }
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" disabled={loadingDiag} onClick={() => void handleProbeAll()}>
                <RefreshCw className={`h-3.5 w-3.5 ${loadingDiag ? 'animate-spin' : ''}`} />
                <span>Probe Daemon Health</span>
              </Button>
              <Button size="sm" variant="primary" disabled={repairing} onClick={() => void handleRunBoundedRepair()}>
                <Wrench className="h-3.5 w-3.5" />
                <span>{repairing ? 'Repairing (Tier 0–2)...' : 'Run Bounded Repair'}</span>
              </Button>
            </div>
          }
        />
        <div className="p-4 space-y-4">
          {repairBanner && (
            <div
              className={`rounded-lg px-3.5 py-2.5 text-xs font-mono border ${
                repairBanner.ok
                  ? 'bg-emerald-deep/45 border-emerald-400/35 text-emerald-200'
                  : 'bg-rose-500/10 border-rose-400/30 text-rose-200'
              }`}
            >
              {repairBanner.text}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
              <div className="text-slate-500">Python Runtime PID</div>
              <div className="text-sm font-mono text-ivory-warm mt-1">{py?.pid ?? '--'}</div>
              <div className="text-[11px] font-mono text-slate-500">{py?.version ?? 'probing'}</div>
            </div>
            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
              <div className="text-slate-500">Supervisor Restarts</div>
              <div className="text-sm font-mono text-gold-champagne tabular-nums mt-1">
                {py?.restartCount ?? 0} bounded
              </div>
              <div className="text-[11px] font-mono text-slate-500">Max 3/15m window</div>
            </div>
            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
              <div className="text-slate-500">SQLite Integrity</div>
              <div className="mt-1">
                <StatusToneText tone={(diag?.dbIntegrity ?? systemHealth?.dbIntegrity) === 'ok' ? 'healthy' : 'warning'}>
                  {diag?.dbIntegrity ?? systemHealth?.dbIntegrity ?? 'PROBING'}
                </StatusToneText>
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                Schema v{systemHealth?.schemaVersion ?? 7} · Backup dir writable: {String(diag?.backupDirWritable ?? true)}
              </div>
            </div>
            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
              <div className="text-slate-500">Open Errors &amp; Defects</div>
              <div className="text-sm font-mono text-ivory-warm tabular-nums mt-1">
                {diag ? `${diag.openErrorsCount} errors / ${diag.openDefects} defects` : '--'}
              </div>
              <div className="text-[11px] font-mono text-slate-500">
                Uptime: {py?.uptimeMs ? `${Math.round(py.uptimeMs / 1000)}s` : '--'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            {repairTiers.map((t) => (
              <div key={t.tier} className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
                <div className="font-mono text-gold-champagne text-[11px]">{t.tier}</div>
                <div className="font-medium text-ivory-warm mt-0.5">{t.name}</div>
                <p className="text-slate-400 mt-1 leading-relaxed">{t.action}</p>
              </div>
            ))}
          </div>
        </div>
      </Panel>

      <Panel>
        <PanelHeader
          title="Supervisor Error Inbox (`GET /api/supervisor/diagnostics`)"
          subtitle="Tier 0–2 items can be repaired automatically; Tier 3 config/rollback actions pause behind explicit owner confirmation."
          action={
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              {errorInbox.length} item(s)
            </span>
          }
        />
        <div className="p-4">
          {errorInbox.length === 0 ? (
            <EmptyState
              title="Supervisor error inbox is clear"
              description="Running workspace build passed integrity and diagnostic checks with zero unresolved errors."
            />
          ) : (
            <div className="space-y-2.5">
              {errorInbox.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3 text-xs space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-gold-champagne">
                      Tier {item.tier} · {item.source} · {item.severity.toUpperCase()}
                    </span>
                    <StatusToneText tone={item.status === 'resolved' ? 'healthy' : 'warning'}>
                      {item.status.toUpperCase()}
                    </StatusToneText>
                  </div>
                  <div className="text-slate-200">{item.summary}</div>
                  <div className="font-mono text-[11px] text-slate-500">
                    Action: {item.resolutionAction}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Panel>

      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-gold-champagne" />
              <span>Automatic Research &amp; Upgrade Pipeline (OODA)</span>
            </span>
          }
          subtitle="Weekly schedule, Run Now, pause/cancel/retry, discovered & rejected sources, real diffs, owner approval, and rollback."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={oodaBusy}
                onClick={() =>
                  void handleScheduleToggle({
                    weeklyEnabled: !(evolveOverview?.pipeline?.weeklyEnabled ?? true),
                  })
                }
              >
                <span>
                  Weekly: {evolveOverview?.pipeline?.weeklyEnabled ?? true ? 'ON' : 'OFF'}
                </span>
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={oodaBusy}
                onClick={() =>
                  void handleScheduleToggle({
                    paused: !(evolveOverview?.pipeline?.paused ?? false),
                  })
                }
              >
                <span>{evolveOverview?.pipeline?.paused ? 'Resume' : 'Pause'}</span>
              </Button>
              <Button
                size="sm"
                variant="danger"
                disabled={oodaBusy || !evolveOverview?.pipeline?.activeRunId}
                onClick={() => void handleScheduleToggle({ cancelActive: true })}
              >
                <span>Cancel Active</span>
              </Button>
              <Button size="sm" variant="primary" disabled={oodaBusy} onClick={() => void handleRunOodaNow()}>
                <Play className="h-3.5 w-3.5" />
                <span>{oodaBusy ? 'Running OODA...' : 'Run Now'}</span>
              </Button>
            </div>
          }
        />
        <div className="p-4 space-y-4 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <TextInput
              value={oodaTopic}
              onChange={(e) => setOodaTopic(e.target.value)}
              placeholder="Research topic (GitHub / OSS registries)"
              aria-label="OODA research topic"
              className="flex-1 min-w-[240px]"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
              <div className="text-slate-500">Installed Version</div>
              <div className="font-mono text-ivory-warm mt-1">
                {evolveOverview?.pipeline?.installedVersion ?? 'baseline'}
              </div>
            </div>
            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
              <div className="text-slate-500">Last Run</div>
              <div className="font-mono text-slate-300 mt-1 truncate">
                {evolveOverview?.pipeline?.lastRunAt ?? 'Never'}
              </div>
            </div>
            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
              <div className="text-slate-500">Next Scheduled Run</div>
              <div className="font-mono text-gold-champagne mt-1 truncate">
                {evolveOverview?.pipeline?.nextRunAt ?? '--'}
              </div>
            </div>
            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
              <div className="text-slate-500">Last Outcome</div>
              <div className="font-mono text-emerald-300 mt-1 truncate">
                {evolveOverview?.pipeline?.lastOutcome ?? 'idle'}
              </div>
            </div>
          </div>

          {rejectedCandidates.length > 0 && (
            <div className="rounded-lg bg-[#0E1315] border border-rose-400/20 p-3 space-y-1.5">
              <div className="font-mono text-rose-300">Rejected Candidates ({rejectedCandidates.length})</div>
              {rejectedCandidates.slice(0, 5).map((rej, idx) => (
                <div key={`${rej.sourceUrl}-${idx}`} className="text-[11px] text-slate-300 flex flex-wrap justify-between gap-2">
                  <span>{rej.title} ({rej.license})</span>
                  <span className="text-rose-300 font-mono">{rej.reason}</span>
                </div>
              ))}
            </div>
          )}

          {discoveries.length > 0 && (
            <div className="space-y-2">
              <div className="font-mono text-slate-400">Discovered OSS Sources ({discoveries.length})</div>
              {discoveries.slice(0, 5).map((d) => (
                <div key={d.id} className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-medium text-ivory-warm">{d.title} · {d.license}</div>
                    <div className="text-[11px] text-slate-400">{d.summary}</div>
                  </div>
                  <StatusToneText tone={d.decision === 'approved_for_review' ? 'healthy' : 'info'}>
                    {d.decision.toUpperCase()}
                  </StatusToneText>
                </div>
              ))}
            </div>
          )}

          {(evolveOverview?.releaseCandidates ?? []).length > 0 && (
            <div className="space-y-2">
              <div className="font-mono text-slate-400">Release Candidates &amp; Rollback</div>
              {(evolveOverview?.releaseCandidates ?? []).slice(0, 5).map((rc) => {
                const backingRun = (evolveOverview?.runs ?? []).find((r) => r.id === rc.runId);
                const diffText =
                  typeof backingRun?.postMetrics?.diff === 'string' ? backingRun.postMetrics.diff : '';
                return (
                  <div key={rc.id} className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-gold-champagne">
                        {rc.versionTag} · passRate {Math.round(rc.testPassRate * 100)}%
                      </span>
                      <div className="flex items-center gap-2">
                        <StatusToneText tone={rc.status === 'activated' ? 'healthy' : 'warning'}>
                          {rc.status.toUpperCase()}
                        </StatusToneText>
                        {rc.status === 'staged' && (
                          <>
                            <Button size="sm" variant="primary" disabled={oodaBusy} onClick={() => void handleActivateRc(rc.id, true)}>
                              Approve &amp; Activate
                            </Button>
                            <Button size="sm" variant="secondary" disabled={oodaBusy} onClick={() => void handleActivateRc(rc.id, false)}>
                              Reject
                            </Button>
                          </>
                        )}
                        {rc.rollbackAvailable && rc.status !== 'rolled_back' && (
                          <Button size="sm" variant="danger" disabled={oodaBusy} onClick={() => void handleRollbackRun(rc.runId)}>
                            <RotateCcw className="h-3 w-3" />
                            <span>Rollback</span>
                          </Button>
                        )}
                      </div>
                    </div>
                    {diffText && (
                      <pre className="text-[11px] font-mono bg-black/40 p-2 rounded border border-white/[0.05] overflow-x-auto max-h-36 text-emerald-200">
                        {diffText}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Panel>
    </div>
  );
}

export function DailyIntelligenceScreen({
  onAuditEvent,
}: {
  selectedProviderId?: string;
  onAuditEvent?: (type: string, payload: Record<string, unknown>) => void;
}) {
  const [focusTopic, setFocusTopic] = useState('silero vad piper tts fast mcp python');
  const [discoveries, setDiscoveries] = useState<ResearchDiscoveryRecord[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [running, setRunning] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPersistedDiscoveries = async () => {
    setLoadingList(true);
    try {
      const res = await fetchResearchDiscoveries(40);
      if (res.ok) {
        setDiscoveries(res.discoveries ?? []);
      } else if (res.error) {
        setErrorMsg(res.error);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load SQLite research queue.');
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    void loadPersistedDiscoveries();
  }, []);

  const handleRunDiscovery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!focusTopic.trim() || running) return;
    setRunning(true);
    setErrorMsg(null);
    setWarnings([]);
    try {
      const res = await runResearchDiscovery(focusTopic.trim());
      if (!res.ok) {
        setErrorMsg(res.error ?? 'OSS discovery failed or returned zero verifiable results.');
        if (res.warnings?.length) setWarnings(res.warnings);
        return;
      }
      if (res.warnings?.length) setWarnings(res.warnings);
      const listRes = await fetchResearchDiscoveries(40);
      if (listRes.ok) {
        setDiscoveries(listRes.discoveries ?? []);
      } else if (res.discoveries) {
        setDiscoveries(res.discoveries);
      }
      onAuditEvent?.('research.discover', {
        topic: focusTopic.trim(),
        discoveredCount: res.discoveredCount ?? 0,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'OSS discovery request failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleDecide = async (
    id: string,
    decision: 'approved_for_review' | 'deferred' | 'rejected',
  ) => {
    setDecidingId(id);
    setErrorMsg(null);
    try {
      const res = await decideResearchDiscovery(id, decision);
      if (!res.ok) {
        setErrorMsg(res.error ?? 'Failed to save discovery decision.');
        return;
      }
      setDiscoveries((prev) => prev.map((d) => (d.id === id ? { ...d, decision } : d)));
      onAuditEvent?.('research.decision', { discoveryId: id, decision });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Decision request failed.');
    } finally {
      setDecidingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-gold-champagne" />
              <span>Autonomous Open-Source Intelligence &amp; Research Discovery (Phase 82)</span>
            </span>
          }
          subtitle="Queries live GitHub & Hacker News public OSS feeds, filters strictly to permissive/open-source licenses (zero paid software), persists to SQLite, and requires owner approval."
          action={
            <Button
              size="sm"
              variant="outline"
              disabled={loadingList}
              onClick={() => void loadPersistedDiscoveries()}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingList ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
          }
        />
        <form onSubmit={handleRunDiscovery} className="p-4 flex flex-col sm:flex-row gap-2.5">
          <TextInput
            value={focusTopic}
            onChange={(e) => setFocusTopic(e.target.value)}
            placeholder="OSS focus (e.g. silero vad piper tts fast mcp python)..."
          />
          <Button type="submit" variant="primary" disabled={running || !focusTopic.trim()}>
            <Play className="h-3.5 w-3.5" />
            <span>{running ? 'Discovering OSS...' : 'Discover Free OSS'}</span>
          </Button>
        </form>
        {warnings.length > 0 && (
          <div className="mx-4 mb-3 rounded-lg bg-amber-500/10 border border-amber-500/25 px-3 py-2 text-xs text-amber-200">
            {warnings.join(' · ')}
          </div>
        )}
        {errorMsg && (
          <div className="mx-4 mb-4 rounded-lg bg-rose-500/10 border border-rose-500/25 px-3 py-2 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}
      </Panel>

      {loadingList && discoveries.length === 0 ? (
        <EmptyState
          title="Loading persisted research queue"
          description="Querying SQLite research_discoveries table..."
        />
      ) : discoveries.length === 0 ? (
        <EmptyState
          title="No open-source discoveries queued"
          description="Click Discover Free OSS above to query live GitHub & Hacker News public APIs and persist verified zero-cost OSS proposals to SQLite."
        />
      ) : (
        <div className="space-y-3">
          {discoveries.map((prop) => {
            const safeExternalUrl = /^https:\/\//i.test(prop.sourceUrl) ? prop.sourceUrl : '';
            return (
              <Panel
                key={prop.id}
                className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs"
              >
                <div className="space-y-1.5 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-gold-champagne tabular-nums">
                      Score {prop.score}/100
                    </span>
                    <span className="font-mono uppercase text-slate-400">
                      {prop.category.replace('_', ' ')} · {prop.license}
                    </span>
                    <StatusToneText tone="healthy">{prop.costPolicy.replace(/_/g, ' ')}</StatusToneText>
                  </div>
                  <h3 className="text-sm font-semibold text-ivory-warm break-words">{prop.title}</h3>
                  <p className="text-slate-400 leading-relaxed">{prop.summary}</p>
                  <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-500">
                    <span>{prop.benchmarkNote}</span>
                    {safeExternalUrl && (
                      <a
                        href={safeExternalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-gold-champagne hover:underline break-all"
                      >
                        {safeExternalUrl}
                      </a>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {(
                    [
                      ['approved_for_review', 'Approve'],
                      ['deferred', 'Defer'],
                      ['rejected', 'Reject'],
                    ] as const
                  ).map(([decision, label]) => (
                    <Button
                      key={decision}
                      size="sm"
                      disabled={decidingId === prop.id}
                      variant={prop.decision === decision ? 'primary' : 'outline'}
                      onClick={() => void handleDecide(prop.id, decision)}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
}

// =========================================================================
// AYAT AUTONOMOUS ENGINEERING CONTROL CENTER
// =========================================================================
export function DeveloperWorkforceScreen({
  runtimeConfig,
  systemHealth,
  events,
}: {
  runtimeConfig: DynamicAppConfig | null;
  systemHealth: SystemHealthPayload | null;
  events: CanonicalEventEnvelope[];
}) {
  const [tab, setTab] = useState<
    'overview' | 'workforce' | 'skills' | 'runs' | 'ops' | 'config' | 'terminal'
  >('overview');
  const [overview, setOverview] = useState<EvolutionOverviewPayload | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [statusBanner, setStatusBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [scanning, setScanning] = useState(false);
  const [savingLevel, setSavingLevel] = useState(false);

  // Autonomous run launch form
  const [runTitle, setRunTitle] = useState('Harden Telemetry Latency Guard');
  const [runObjective, setRunObjective] = useState(
    'Verify isolated sandbox repair, AST/py_compile verification, skill evolution, and SHA-256 rollback.',
  );
  const [runDomain, setRunDomain] = useState('self-engineering');
  const [runModule, setRunModule] = useState('telemetry_guard.py');
  const [launchingRun, setLaunchingRun] = useState(false);
  const [rollingBackId, setRollingBackId] = useState<string | null>(null);

  // Custom skill creation form
  const [skillName, setSkillName] = useState('');
  const [skillDomain, setSkillDomain] = useState('backend-python');
  const [skillDesc, setSkillDesc] = useState('');
  const [skillInstructions, setSkillInstructions] = useState('');
  const [skillValidationCmd, setSkillValidationCmd] = useState(
    'PYTHONPATH=ayat_runtime npm run test:python',
  );
  const [creatingSkill, setCreatingSkill] = useState(false);
  const [evaluatingSkill, setEvaluatingSkill] = useState<string | null>(null);
  const [evolvingSkill, setEvolvingSkill] = useState<string | null>(null);

  // GitHub & Vercel Ops state
  const [ghData, setGhData] = useState<{
    configured: boolean;
    ok: boolean;
    login?: string;
    repoFullName?: string;
    defaultBranch?: string | null;
    branches?: string[];
    commits?: { sha: string; message: string; date: string | null }[];
    openPulls?: { number: number; title: string; state: string; url: string }[];
    message?: string;
  } | null>(null);
  const [vcData, setVcData] = useState<{
    configured: boolean;
    ok: boolean;
    username?: string;
    projects?: { id: string; name: string; framework: string }[];
    deployments?: { id: string; name: string; state: string; url: string | null }[];
    readOnlyPolicy?: string;
    message?: string;
  } | null>(null);
  const [loadingOps, setLoadingOps] = useState(false);

  const loadEvolutionState = async () => {
    setLoadingOverview(true);
    try {
      const data = await fetchEvolveOverview();
      if (data.ok) {
        setOverview(data);
      }
    } catch (err) {
      setStatusBanner({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to reach /api/evolve/overview.',
      });
    } finally {
      setLoadingOverview(false);
    }
  };

  useEffect(() => {
    void loadEvolutionState();
  }, []);

  const handleScan = async () => {
    setScanning(true);
    setStatusBanner(null);
    try {
      const res = await runArchitectureScan();
      if (res.ok) {
        setStatusBanner({
          ok: true,
          text: `Architecture & AST scan completed: ${res.scan?.openDefectsCount ?? 0} open defect(s) recorded in SQLite.`,
        });
        await loadEvolutionState();
      } else {
        setStatusBanner({ ok: false, text: res.error ?? 'Architecture scan failed.' });
      }
    } finally {
      setScanning(false);
    }
  };

  const handleAutonomyChange = async (lvl: number) => {
    setSavingLevel(true);
    setStatusBanner(null);
    try {
      const res = await setEvolveAutonomyLevel(lvl);
      if (res.ok) {
        setStatusBanner({
          ok: true,
          text: `Autonomous Engineering Level updated to Level ${lvl}.`,
        });
        await loadEvolutionState();
      } else {
        setStatusBanner({ ok: false, text: res.error ?? 'Unable to update autonomy level.' });
      }
    } finally {
      setSavingLevel(false);
    }
  };

  const handleLaunchRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!runTitle.trim() || launchingRun) return;
    setLaunchingRun(true);
    setStatusBanner(null);
    try {
      const res = await runAutonomousEngineeringCycle({
        title: runTitle.trim(),
        objective: runObjective.trim(),
        targetDomain: runDomain,
        autonomyLevel: overview?.autonomyLevel ?? 3,
        candidateModuleName: runModule.trim() || 'telemetry_guard.py',
      });
      if (res.ok) {
        setStatusBanner({
          ok: true,
          text: res.awaitingApproval
            ? `Run gated safely behind owner approval ${res.approvalId}.`
            : `Autonomous cycle ${res.run?.id ?? ''} completed (${res.run?.status ?? 'done'}) in ${res.run?.branchOrWorktree ?? 'sandbox'}.`,
        });
        await loadEvolutionState();
        setTab('runs');
      } else {
        setStatusBanner({ ok: false, text: res.error ?? 'Autonomous cycle failed.' });
      }
    } finally {
      setLaunchingRun(false);
    }
  };

  const handleRollback = async (runId: string) => {
    setRollingBackId(runId);
    setStatusBanner(null);
    try {
      const res = await rollbackEngineeringRun(runId);
      setStatusBanner({
        ok: Boolean(res.ok),
        text: res.ok
          ? `Rollback PASS for ${runId}: verified SHA-256 baseline restored (${res.restoredFiles?.join(', ') || 'worktree'}).`
          : res.error ?? `Rollback failed for ${runId}.`,
      });
      await loadEvolutionState();
    } finally {
      setRollingBackId(null);
    }
  };

  const handleCreateSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!skillName.trim() || !skillDesc.trim() || !skillInstructions.trim() || creatingSkill) return;
    setCreatingSkill(true);
    setStatusBanner(null);
    try {
      const res = await createCustomSkill({
        name: skillName.trim().toLowerCase(),
        domain: skillDomain,
        description: skillDesc.trim(),
        instructions: skillInstructions.trim(),
        validationCmd: skillValidationCmd.trim(),
      });
      if (res.ok) {
        setStatusBanner({
          ok: true,
          text: `Created isolated skill "${skillName.trim().toLowerCase()}" with SKILL.md & tests/spec.json.`,
        });
        setSkillName('');
        setSkillDesc('');
        setSkillInstructions('');
        await loadEvolutionState();
      } else {
        setStatusBanner({ ok: false, text: res.error ?? 'Failed to create custom skill.' });
      }
    } finally {
      setCreatingSkill(false);
    }
  };

  const handleEvaluateSkill = async (name: string) => {
    setEvaluatingSkill(name);
    setStatusBanner(null);
    try {
      const res = await evaluateSkill(name);
      setStatusBanner({
        ok: Boolean(res.ok),
        text: res.ok
          ? `Skill "${name}" isolated spec evaluation PASS (${Math.round((res.passRate ?? 1) * 100)}% in ${res.durationMs ?? 0}ms).`
          : res.error ?? `Skill "${name}" failed evaluation.`,
      });
      await loadEvolutionState();
    } finally {
      setEvaluatingSkill(null);
    }
  };

  const handleEvolveSkill = async (
    name: string,
    action: 'upgrade' | 'retire' | 'restore',
    targetVersion?: number,
  ) => {
    setEvolvingSkill(name);
    setStatusBanner(null);
    try {
      const res = await evolveSkillVersion(name, {
        improvementNote: `Verified engineering control refinement cycle on ${name}`,
        action,
        targetVersion,
      });
      setStatusBanner({
        ok: Boolean(res.ok),
        text: res.ok
          ? action === 'upgrade'
            ? `Skill "${name}" evolved v${res.previousVersion ?? 1} -> v${res.newVersion ?? 2} with preserved snapshot.`
            : `Skill "${name}" ${action} completed.`
          : res.reason ?? res.error ?? `Skill "${name}" evolution failed.`,
      });
      await loadEvolutionState();
    } finally {
      setEvolvingSkill(null);
    }
  };

  const inspectLiveOps = async () => {
    setLoadingOps(true);
    try {
      const [gh, vc] = await Promise.all([
        fetchGitHubSummary('tarikk786786/ayat'),
        fetchVercelSummary(),
      ]);
      setGhData(gh);
      setVcData(vc);
    } finally {
      setLoadingOps(false);
    }
  };

  const configSnapshotJson = JSON.stringify(
    {
      runtimeConfig: runtimeConfig ?? null,
      healthSummary: systemHealth
        ? {
            executionMode: systemHealth.executionMode,
            schemaVersion: systemHealth.schemaVersion,
            dbIntegrity: systemHealth.dbIntegrity,
            counts: systemHealth.counts,
            configuredCloudProviders: systemHealth.configuredCloudProviders,
          }
        : null,
      evolveSummary: overview
        ? {
            autonomyLevel: overview.autonomyLevel,
            skillsCount: overview.skills.length,
            agentsCount: overview.agents.length,
            runsCount: overview.runs.length,
            openDefects: overview.defects.filter((d) => d.status === 'open').length,
          }
        : null,
    },
    null,
    2,
  );

  const arch = overview?.architecture;
  const openDefects = (overview?.defects ?? []).filter((d) => d.status === 'open');
  const agents = overview?.agents ?? [];
  const skills = overview?.skills ?? [];
  const runs = overview?.runs ?? [];
  const lessons = overview?.lessons ?? [];
  const releaseCandidates = overview?.releaseCandidates ?? [];

  return (
    <div className="space-y-5">
      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Bot className="h-4 w-4 text-gold-champagne" />
              <span>AYAT Autonomous Engineering Control Center (Phase 92)</span>
            </span>
          }
          subtitle="Continuously indexed architecture map, AST/import defect detection, 20 specialist coding agents, versioned skill creation, isolated sandbox runs, and verified SHA-256 rollback."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={scanning}
                onClick={() => void handleScan()}
              >
                <Activity className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} />
                <span>{scanning ? 'Scanning AST...' : 'Scan Architecture & AST'}</span>
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={loadingOverview}
                onClick={() => void loadEvolutionState()}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingOverview ? 'animate-spin' : ''}`} />
                <span>Sync</span>
              </Button>
            </div>
          }
        />

        {/* KPI Strip + Autonomy Level Controls */}
        <div className="px-5 py-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 border-t border-white/[0.06] text-xs">
          <div className="rounded-lg bg-[#0E1315] border border-white/[0.07] p-3">
            <div className="text-slate-400">Autonomy Level</div>
            <div className="mt-1 font-mono text-base font-semibold text-gold-champagne tabular-nums">
              Level {overview?.autonomyLevel ?? 3} / 6
            </div>
          </div>
          <div className="rounded-lg bg-[#0E1315] border border-white/[0.07] p-3">
            <div className="text-slate-400">Coding Agents</div>
            <div className="mt-1 font-mono text-base font-semibold text-ivory-warm tabular-nums">
              {agents.length} active
            </div>
          </div>
          <div className="rounded-lg bg-[#0E1315] border border-white/[0.07] p-3">
            <div className="text-slate-400">Disk Skills</div>
            <div className="mt-1 font-mono text-base font-semibold text-emerald-300 tabular-nums">
              {skills.length} versioned
            </div>
          </div>
          <div className="rounded-lg bg-[#0E1315] border border-white/[0.07] p-3">
            <div className="text-slate-400">Open AST Defects</div>
            <div className="mt-1 font-mono text-base font-semibold text-ivory-warm tabular-nums">
              {openDefects.length}
            </div>
          </div>
          <div className="rounded-lg bg-[#0E1315] border border-white/[0.07] p-3">
            <div className="text-slate-400">Runs &amp; Releases</div>
            <div className="mt-1 font-mono text-base font-semibold text-ivory-warm tabular-nums">
              {runs.length} / {releaseCandidates.length}
            </div>
          </div>
          <div className="rounded-lg bg-[#0E1315] border border-white/[0.07] p-3">
            <div className="text-slate-400">Cost Policy</div>
            <div className="mt-1 font-mono text-base font-semibold text-emerald-300">$0 Free OSS</div>
          </div>
        </div>
      </Panel>

      {statusBanner && (
        <div
          className={`rounded-lg px-4 py-2.5 text-xs font-mono border ${
            statusBanner.ok
              ? 'bg-emerald-deep/45 border-emerald-400/35 text-emerald-200'
              : 'bg-rose-500/10 border-rose-400/30 text-rose-200'
          }`}
        >
          {statusBanner.text}
        </div>
      )}

      <SegmentedTabs
        value={tab}
        onChange={setTab}
        options={[
          { id: 'overview', label: 'Architecture & Launch' },
          { id: 'workforce', label: `20 Agents (${agents.length})` },
          { id: 'skills', label: `Skill Library (${skills.length})` },
          { id: 'runs', label: `Runs & Rollback (${runs.length})` },
          { id: 'ops', label: 'GitHub & Vercel' },
          { id: 'config', label: 'Runtime Snapshot' },
          { id: 'terminal', label: 'Terminal' },
        ]}
      />

      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Architecture Brain & Autonomy Selector */}
          <div className="lg:col-span-7 space-y-5">
            <Panel>
              <PanelHeader
                title={
                  <span className="inline-flex items-center gap-2">
                    <Layers className="h-4 w-4 text-gold-champagne" />
                    <span>Live Architecture Brain Index</span>
                  </span>
                }
                subtitle={`Indexed ${arch?.scannedAt ? new Date(arch.scannedAt).toLocaleString() : 'probing...'} · SQLite v${arch?.schemaVersion ?? 7}`}
              />
              <div className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-lg bg-[#0E1315] border border-white/[0.07] p-3">
                  <div className="text-slate-400">Frontend Modules</div>
                  <div className="mt-1 font-mono text-ivory-warm tabular-nums">
                    {arch?.frontend?.screens?.length ?? 0} screens · {arch?.frontend?.components?.length ?? 0} ui
                  </div>
                </div>
                <div className="rounded-lg bg-[#0E1315] border border-white/[0.07] p-3">
                  <div className="text-slate-400">Express API Routes</div>
                  <div className="mt-1 font-mono text-gold-champagne tabular-nums">
                    {arch?.gateway?.routeCount ?? 0} active routes
                  </div>
                </div>
                <div className="rounded-lg bg-[#0E1315] border border-white/[0.07] p-3">
                  <div className="text-slate-400">Python Modules</div>
                  <div className="mt-1 font-mono text-ivory-warm tabular-nums">
                    {arch?.pythonRuntime?.moduleCount ?? 0} files
                  </div>
                </div>
                <div className="rounded-lg bg-[#0E1315] border border-white/[0.07] p-3">
                  <div className="text-slate-400">SQLite Tables</div>
                  <div className="mt-1 font-mono text-emerald-300 tabular-nums">
                    {arch?.sqliteTables?.length ?? 0} live WAL
                  </div>
                </div>
              </div>

              <div className="px-4 pb-4 space-y-2">
                <div className="text-[11px] font-mono uppercase text-slate-400">
                  Autonomy Boundary (Levels 1–6)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[1, 2, 3, 4, 5, 6].map((lvl) => {
                    const desc = overview?.autonomyLevels?.[String(lvl)];
                    const active = overview?.autonomyLevel === lvl;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        disabled={savingLevel}
                        onClick={() => void handleAutonomyChange(lvl)}
                        className={`rounded-lg p-2.5 text-start border cursor-pointer transition-colors ${
                          active
                            ? 'bg-emerald-deep/55 border-gold-champagne/60 text-ivory-warm'
                            : 'bg-[#0E1315] border-white/[0.07] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <div className="text-xs font-medium">{desc?.label ?? `Level ${lvl}`}</div>
                        <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                          {desc?.requiresApproval
                            ? 'Approval Gated (Consequential)'
                            : desc?.mutatesWorkspace
                              ? 'Workspace Mutation'
                              : 'Isolated Staging Only'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </Panel>

            <Panel>
              <PanelHeader
                title="Detected Static AST / Import / Stub Defects"
                action={
                  <StatusToneText tone={openDefects.length === 0 ? 'healthy' : 'warning'}>
                    {openDefects.length} open
                  </StatusToneText>
                }
              />
              <div className="p-4">
                {(overview?.defects ?? []).length === 0 ? (
                  <EmptyState
                    title="Zero AST, syntax, or stub defects detected"
                    description="Run Scan Architecture & AST above to continuously audit Python ASTs, TypeScript local imports, and fabricated fallback checks."
                  />
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {(overview?.defects ?? []).slice(0, 12).map((d) => (
                      <div
                        key={d.id}
                        className="rounded-lg bg-[#0E1315] border border-white/[0.07] px-3 py-2 text-xs flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="font-mono text-[11px] text-gold-champagne truncate">
                            {d.filePath}:{d.lineNum} · {d.category}
                          </div>
                          <div className="text-slate-300 mt-0.5">{d.summary}</div>
                        </div>
                        <StatusToneText tone={d.status === 'open' ? 'warning' : 'healthy'}>
                          {d.status}
                        </StatusToneText>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Panel>
          </div>

          {/* Right: Launch Isolated Autonomous Cycle */}
          <Panel className="lg:col-span-5 h-fit">
            <PanelHeader
              title={
                <span className="inline-flex items-center gap-2">
                  <Wrench className="h-4 w-4 text-gold-champagne" />
                  <span>Launch Autonomous Self-Engineering Cycle</span>
                </span>
              }
              subtitle="Assigns specialist agents, loads matching skills, isolates changes in a staging worktree, benchmarks, stages a release candidate, and keeps a 1-click SHA-256 rollback."
            />
            <form onSubmit={handleLaunchRun} className="p-4 space-y-3.5 text-xs">
              <div>
                <label htmlFor="evolve-run-title" className="text-slate-300 block mb-1">
                  Engineering Objective Title
                </label>
                <TextInput
                  id="evolve-run-title"
                  value={runTitle}
                  onChange={(e) => setRunTitle(e.target.value)}
                  placeholder="Harden Telemetry Latency Guard"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="evolve-run-domain" className="text-slate-300 block mb-1">
                    Target Domain
                  </label>
                  <SelectInput
                    id="evolve-run-domain"
                    value={runDomain}
                    onChange={(e) => setRunDomain(e.target.value)}
                  >
                    <option value="self-engineering">Self-Engineering</option>
                    <option value="backend-python">Backend Python</option>
                    <option value="ui-ux-design">UI / UX Design</option>
                    <option value="voice-audio">Voice Pipeline</option>
                    <option value="testing">QA &amp; Tests</option>
                    <option value="security">Security (Approval Gated)</option>
                  </SelectInput>
                </div>
                <div>
                  <label htmlFor="evolve-run-module" className="text-slate-300 block mb-1">
                    Staging Module
                  </label>
                  <TextInput
                    id="evolve-run-module"
                    value={runModule}
                    onChange={(e) => setRunModule(e.target.value)}
                    placeholder="telemetry_guard.py"
                    className="font-mono"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="evolve-run-obj" className="text-slate-300 block mb-1">
                  Detailed Scope &amp; Verification Goal
                </label>
                <TextArea
                  id="evolve-run-obj"
                  rows={3}
                  value={runObjective}
                  onChange={(e) => setRunObjective(e.target.value)}
                />
              </div>
              <Button
                type="submit"
                variant="primary"
                className="w-full"
                disabled={launchingRun || !runTitle.trim()}
              >
                <Play className="h-3.5 w-3.5" />
                <span>
                  {launchingRun
                    ? 'Executing Isolated Cycle...'
                    : `Execute Level ${overview?.autonomyLevel ?? 3} Cycle`}
                </span>
              </Button>
            </form>
          </Panel>
        </div>
      )}

      {tab === 'workforce' && (
        <Panel>
          <PanelHeader
            title="20 Autonomous Specialist Coding Agents Workforce"
            subtitle="Coordinated by Orchestrator Prime with deterministic handoff contracts and concurrent file-ownership lock protection."
          />
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 text-xs">
            {agents.map((ag) => (
              <div
                key={ag.id}
                className="rounded-lg bg-[#0E1315] border border-white/[0.08] p-3.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-ivory-warm truncate">{ag.name}</div>
                    <div className="font-mono text-[10px] text-gold-champagne">{ag.role}</div>
                  </div>
                  <StatusToneText tone={ag.lockedFiles.length > 0 ? 'warning' : 'healthy'}>
                    {ag.lockedFiles.length > 0 ? 'LOCKED' : ag.status}
                  </StatusToneText>
                </div>
                <p className="text-slate-400 leading-relaxed">{ag.specialty}</p>
                <div className="text-[11px] font-mono text-slate-500">
                  Paths: {ag.fileGlobs.slice(0, 3).join(', ')}
                </div>
                <div className="text-[11px] font-mono text-slate-400">
                  Skills: <span className="text-emerald-300">{ag.skills.join(', ')}</span>
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 pt-1 border-t border-white/[0.06]">
                  <span>Runs: {ag.runsCount}</span>
                  <span>Passes: {ag.successCount}</span>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {tab === 'skills' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8">
            <Panel>
              <PanelHeader
                title={
                  <span className="inline-flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    <span>Versioned On-Disk Skill Registry ({skills.length} Skills)</span>
                  </span>
                }
                subtitle="Includes project frontend-design skill + 25 native AYAT engineering skills + dynamically authored custom skills under .agents/skills/."
              />
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {skills.map((sk) => (
                  <div
                    key={sk.id}
                    className="rounded-lg bg-[#0E1315] border border-white/[0.07] p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-gold-champagne truncate">
                        {sk.name}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400 shrink-0">
                        v{sk.version} · {Math.round(sk.passRate * 100)}% pass
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 truncate">
                      {sk.domain} · {sk.versions.join(', ')} · {sk.status}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 truncate">
                      Check: {sk.validationCmd}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={evaluatingSkill === sk.name}
                        onClick={() => void handleEvaluateSkill(sk.name)}
                      >
                        {evaluatingSkill === sk.name ? 'Evaluating...' : 'Evaluate'}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={evolvingSkill === sk.name}
                        onClick={() => void handleEvolveSkill(sk.name, 'upgrade')}
                      >
                        {evolvingSkill === sk.name ? 'Evolving...' : `Evolve -> v${sk.version + 1}`}
                      </Button>
                      {sk.status !== 'retired' ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={evolvingSkill === sk.name}
                          onClick={() => void handleEvolveSkill(sk.name, 'retire')}
                        >
                          Retire
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={evolvingSkill === sk.name}
                          onClick={() => void handleEvolveSkill(sk.name, 'restore', 1)}
                        >
                          Restore v1
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
          </div>

          <Panel className="lg:col-span-4 h-fit">
            <PanelHeader
              title="Author New Custom Skill"
              subtitle="Writes .agents/skills/<name>/SKILL.md + tests/spec.json and evaluates safely."
            />
            <form onSubmit={handleCreateSkill} className="p-4 space-y-3 text-xs">
              <div>
                <label htmlFor="custom-skill-name" className="text-slate-300 block mb-1">
                  Skill Slug
                </label>
                <TextInput
                  id="custom-skill-name"
                  value={skillName}
                  onChange={(e) => setSkillName(e.target.value)}
                  placeholder="ayat-telemetry-audit"
                  className="font-mono"
                />
              </div>
              <div>
                <label htmlFor="custom-skill-domain" className="text-slate-300 block mb-1">
                  Domain
                </label>
                <SelectInput
                  id="custom-skill-domain"
                  value={skillDomain}
                  onChange={(e) => setSkillDomain(e.target.value)}
                >
                  <option value="backend-python">backend-python</option>
                  <option value="ui-ux-design">ui-ux-design</option>
                  <option value="voice-audio">voice-audio</option>
                  <option value="security">security</option>
                  <option value="testing">testing</option>
                  <option value="custom">custom</option>
                </SelectInput>
              </div>
              <div>
                <label htmlFor="custom-skill-desc" className="text-slate-300 block mb-1">
                  Purpose &amp; Trigger Summary
                </label>
                <TextInput
                  id="custom-skill-desc"
                  value={skillDesc}
                  onChange={(e) => setSkillDesc(e.target.value)}
                  placeholder="Audit endpoint latencies and verify empty states"
                />
              </div>
              <div>
                <label htmlFor="custom-skill-inst" className="text-slate-300 block mb-1">
                  Execution Instructions
                </label>
                <TextArea
                  id="custom-skill-inst"
                  rows={3}
                  value={skillInstructions}
                  onChange={(e) => setSkillInstructions(e.target.value)}
                  placeholder="Inspect target files in sandbox, verify schema integrity, and assert deterministic pass criteria."
                />
              </div>
              <div>
                <label htmlFor="custom-skill-cmd" className="text-slate-300 block mb-1">
                  Validation Command
                </label>
                <TextInput
                  id="custom-skill-cmd"
                  value={skillValidationCmd}
                  onChange={(e) => setSkillValidationCmd(e.target.value)}
                  className="font-mono"
                />
              </div>
              <Button
                type="submit"
                variant="primary"
                className="w-full"
                disabled={
                  creatingSkill ||
                  !skillName.trim() ||
                  !skillDesc.trim() ||
                  !skillInstructions.trim()
                }
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{creatingSkill ? 'Creating & Evaluating...' : 'Create & Evaluate Skill'}</span>
              </Button>
            </form>
          </Panel>
        </div>
      )}

      {tab === 'runs' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Panel className="lg:col-span-7">
              <PanelHeader
                title="Autonomous Engineering Runs & Benchmarks"
                subtitle="Every isolated cycle records pre/post metrics, multi-agent handoffs, and staged rollback snapshots."
              />
              <div className="p-4 space-y-3 text-xs">
                {runs.length === 0 ? (
                  <EmptyState
                    title="No autonomous engineering runs yet"
                    description="Launch a safe isolated cycle from the Architecture & Launch tab to verify patching, repair, benchmarking, and rollback."
                  />
                ) : (
                  runs.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-lg bg-[#0E1315] border border-white/[0.08] p-3.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <GitBranch className="h-3.5 w-3.5 text-gold-champagne shrink-0" />
                          <span className="font-semibold text-ivory-warm truncate">{r.title}</span>
                          <span className="font-mono text-[10px] text-slate-500">
                            {r.id} · L{r.autonomyLevel}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusToneText
                            tone={
                              r.status === 'completed'
                                ? 'healthy'
                                : r.status === 'rolled_back' || r.status === 'awaiting_approval'
                                  ? 'warning'
                                  : 'danger'
                            }
                          >
                            {r.status}
                          </StatusToneText>
                          {r.rollbackSnapshotPath && r.status !== 'rolled_back' && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={rollingBackId === r.id}
                              onClick={() => void handleRollback(r.id)}
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>
                                {rollingBackId === r.id ? 'Rolling back...' : 'Rollback'}
                              </span>
                            </Button>
                          )}
                        </div>
                      </div>
                      <p className="text-slate-400">{r.patchSummary}</p>
                      <div className="font-mono text-[11px] text-slate-500">
                        Branch/Worktree: {r.branchOrWorktree} · Skills:{' '}
                        {r.selectedSkills.join(', ')}
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-1 font-mono text-[11px]">
                        <div className="rounded bg-[#141A1D] p-2 text-slate-300">
                          Pre: {JSON.stringify(r.preMetrics)}
                        </div>
                        <div className="rounded bg-[#141A1D] p-2 text-emerald-300">
                          Post: {JSON.stringify(r.postMetrics)}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Panel>

            <Panel className="lg:col-span-5">
              <PanelHeader
                title="Release Candidates & Engineering Lessons"
                subtitle="Verified staged artifacts and lessons remembered across sessions."
              />
              <div className="p-4 space-y-4 text-xs">
                <div className="space-y-2">
                  <div className="text-[11px] font-mono uppercase text-slate-400">
                    Staged Release Candidates ({releaseCandidates.length})
                  </div>
                  {releaseCandidates.length === 0 ? (
                    <div className="text-slate-500">No release candidates staged yet.</div>
                  ) : (
                    releaseCandidates.slice(0, 6).map((rc) => (
                      <div
                        key={rc.id}
                        className="rounded-lg bg-[#0E1315] border border-white/[0.07] p-2.5 space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-gold-champagne">{rc.versionTag}</span>
                          <StatusToneText
                            tone={rc.status === 'staged' ? 'healthy' : 'warning'}
                          >
                            {rc.status}
                          </StatusToneText>
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          Pass {Math.round(rc.testPassRate * 100)}% · Rollback{' '}
                          {rc.rollbackAvailable ? 'READY' : 'N/A'}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="space-y-2 pt-2 border-t border-white/[0.06]">
                  <div className="text-[11px] font-mono uppercase text-slate-400">
                    Lessons Learned Memory ({lessons.length})
                  </div>
                  {lessons.length === 0 ? (
                    <div className="text-slate-500">No lessons persisted yet.</div>
                  ) : (
                    lessons.slice(0, 6).map((l) => (
                      <div
                        key={l.id}
                        className="rounded-lg bg-[#0E1315] border border-white/[0.07] p-2.5 space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[10px] text-gold-champagne">
                            {l.agentRole}
                          </span>
                          <span className="font-mono text-[10px] text-emerald-300">
                            {l.verified ? 'VERIFIED' : 'RECORDED'}
                          </span>
                        </div>
                        <div className="text-slate-200">{l.lessonText}</div>
                        {l.failedApproaches.length > 0 && (
                          <div className="text-[11px] text-amber-300 flex items-start gap-1">
                            <ShieldAlert className="h-3 w-3 shrink-0 mt-0.5" />
                            <span>Caught &amp; repaired: {l.failedApproaches[0]}</span>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </Panel>
          </div>
        </div>
      )}

      {tab === 'ops' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button
              size="sm"
              variant="secondary"
              disabled={loadingOps}
              onClick={() => void inspectLiveOps()}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingOps ? 'animate-spin' : ''}`} />
              <span>{loadingOps ? 'Inspecting...' : 'Inspect GitHub & Vercel'}</span>
            </Button>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            <Panel className="p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ivory-warm">
                  GitHub Official REST Inspector
                </h2>
                <span className="font-mono text-[10px] text-slate-400">GITHUB_TOKEN</span>
              </div>
              {!ghData ? (
                <p className="text-slate-400">
                  Click &ldquo;Inspect GitHub &amp; Vercel&rdquo; above to query authorized
                  branches, commits, and open pull requests via server-side{' '}
                  <code>GITHUB_TOKEN</code>.
                </p>
              ) : !ghData.ok ? (
                <div className="rounded bg-[#0E1315] border border-white/[0.06] p-3 font-mono text-slate-400">
                  {ghData.message}
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="font-mono text-emerald-300">
                    Authenticated as {ghData.login} · {ghData.repoFullName} ({ghData.defaultBranch})
                  </div>
                  <div className="text-slate-400 font-mono">
                    Branches: {(ghData.branches ?? []).join(', ') || 'None'}
                  </div>
                  <div className="space-y-1">
                    {(ghData.commits ?? []).slice(0, 4).map((c) => (
                      <div
                        key={c.sha}
                        className="rounded bg-[#0E1315] px-2.5 py-1.5 font-mono text-[11px] text-slate-300 truncate"
                      >
                        <span className="text-gold-champagne me-2">{c.sha}</span>
                        {c.message}
                      </div>
                    ))}
                  </div>
                  <div className="text-slate-500 font-mono">
                    Open PRs: {ghData.openPulls?.length ?? 0}
                  </div>
                </div>
              )}
            </Panel>

            <Panel className="p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ivory-warm">
                  Vercel Projects &amp; Deployments
                </h2>
                <span className="font-mono text-[10px] text-slate-400">
                  VERCEL_TOKEN (Read-Only)
                </span>
              </div>
              {!vcData ? (
                <p className="text-slate-400">
                  Click &ldquo;Inspect GitHub &amp; Vercel&rdquo; above to inspect authorized Vercel
                  projects and deployment status via server-side <code>VERCEL_TOKEN</code>.
                </p>
              ) : !vcData.ok ? (
                <div className="rounded bg-[#0E1315] border border-white/[0.06] p-3 font-mono text-slate-400">
                  {vcData.message}
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="font-mono text-emerald-300">
                    Authenticated as {vcData.username} · {vcData.projects?.length ?? 0} projects
                  </div>
                  <div className="space-y-1">
                    {(vcData.deployments ?? []).slice(0, 4).map((d) => (
                      <div
                        key={d.id}
                        className="rounded bg-[#0E1315] px-2.5 py-1.5 font-mono text-[11px] flex justify-between gap-2 text-slate-300"
                      >
                        <span className="truncate">{d.name}</span>
                        <span className="text-gold-champagne shrink-0">{d.state}</span>
                      </div>
                    ))}
                  </div>
                  <div className="text-[11px] text-slate-500">{vcData.readOnlyPolicy}</div>
                </div>
              )}
            </Panel>
          </div>
        </div>
      )}

      {tab === 'config' && (
        <MonacoCodePanel
          title="Live Runtime Config & Autonomous Engineering Snapshot"
          subtitle="Read-only redacted runtime inspection from /api/config/runtime + /api/health + /api/evolve/overview"
          value={configSnapshotJson}
          language="json"
          readOnly
          height={400}
        />
      )}

      {tab === 'terminal' && (
        <Suspense fallback={<div className="h-[420px] flex items-center justify-center text-xs font-mono text-slate-400">Loading terminal...</div>}>
          <AyatTerminal events={events} height={420} />
        </Suspense>
      )}
    </div>
  );
}
