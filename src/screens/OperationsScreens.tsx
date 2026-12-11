import {
  Bot,
  CheckCircle2,
  GitBranch,
  HardDriveDownload,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useState } from 'react';
import { AYAT_19_SKILLS } from '../data/sampleStudioData.ts';
import { fetchGitHubSummary, fetchVercelSummary } from '../lib/ayatClient.ts';
import type {
  ApprovalRequest,
  BackupSnapshot,
  CodingAgentRecord,
  DailyProposal,
  UpdateRelease,
} from '../types/ayat.ts';

export function BackupRecoveryScreen({
  snapshots,
  onCreateBackup,
  onVerifyBackup,
}: {
  snapshots: BackupSnapshot[];
  onCreateBackup?: () => Promise<void>;
  onVerifyBackup?: (id: string) => Promise<{ ok: boolean; integrityCheck?: string; sha256Match?: boolean; error?: string }>;
}) {
  const [creating, setCreating] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [drillNote, setDrillNote] = useState<string | null>(null);

  const handleCreate = async () => {
    if (!onCreateBackup) return;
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
    if (!onVerifyBackup) return;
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
      <div className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-300">
        <div className="space-y-1">
          <div className="flex items-center gap-2 font-semibold text-slate-100">
            <HardDriveDownload className="h-4 w-4 text-cyan-400" />
            <span>Live SQLite Hot Backups &amp; Staging Restore Drills (Phase 80)</span>
          </div>
          <p className="text-slate-400">
            Creates atomic <code>sqlite3.backup()</code> snapshots with SHA-256 verification and
            staging <code>PRAGMA integrity_check</code> restore drills while excluding raw API keys.
          </p>
        </div>
        {onCreateBackup && (
          <button
            type="button"
            disabled={creating}
            onClick={() => void handleCreate()}
            className="shrink-0 rounded-md bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-[#090B10] px-3.5 py-2 text-xs font-semibold cursor-pointer"
          >
            {creating ? 'Creating Snapshot...' : 'Create Live SQLite Snapshot'}
          </button>
        )}
      </div>

      {drillNote && (
        <div className="rounded-lg bg-emerald-500/12 border border-emerald-400/30 px-4 py-2.5 text-xs font-mono text-emerald-200">
          {drillNote}
        </div>
      )}

      <div className="space-y-3">
        {snapshots.length === 0 ? (
          <div className="rounded-xl bg-[#141923] border border-white/[0.08] p-8 text-center text-xs text-slate-400">
            No snapshots created yet. Click &ldquo;Create Live SQLite Snapshot&rdquo; to generate a verified backup.
          </div>
        ) : (
          snapshots.map((b) => (
            <div
              key={b.id}
              className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-2.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-slate-100">{b.id}</span>
                  {b.isSample ? (
                    <span className="rounded px-1.5 py-0.5 text-[10px] font-mono bg-amber-500/15 text-amber-300">
                      SAMPLE
                    </span>
                  ) : (
                    <span className="rounded px-1.5 py-0.5 text-[10px] font-mono bg-emerald-500/15 text-emerald-300">
                      LIVE SQLITE
                    </span>
                  )}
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
                  <span className="text-cyan-300 tabular-nums">{b.sizeMb} MB</span>
                  {!b.isSample && onVerifyBackup && (
                    <button
                      type="button"
                      disabled={verifyingId === b.id}
                      onClick={() => void handleVerify(b.id)}
                      className="rounded bg-white/[0.08] hover:bg-white/[0.15] px-2.5 py-1 text-[11px] text-slate-100 cursor-pointer"
                    >
                      {verifyingId === b.id ? 'Verifying...' : 'Run Restore Drill'}
                    </button>
                  )}
                </div>
              </div>
              <div className="font-mono text-[11px] text-slate-500 break-all">
                Cipher: {b.cipher} · SHA-256: {b.sha256}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-2.5 text-slate-300">
                  <span className="text-[10px] font-mono uppercase text-slate-500 block mb-1">
                    Included
                  </span>
                  {b.includes.join(' · ')}
                </div>
                <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-2.5 text-slate-300">
                  <span className="text-[10px] font-mono uppercase text-slate-500 block mb-1">
                    Excluded (Re-Link Checklist)
                  </span>
                  {b.excludes.join(' · ')}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function UpdatesReliabilityScreen({
  releases,
  onRequestUpdateApproval,
}: {
  releases: UpdateRelease[];
  onRequestUpdateApproval: (req: ApprovalRequest) => void;
}) {
  const repairTiers = [
    { tier: 'Tier 0', name: 'Health Probe & Cache Clear', action: 'Automatic, read-only diagnostics, zero config mutation.' },
    { tier: 'Tier 1', name: 'Bounded Service Restart', action: 'Max 3 restarts/15 min for audio/gateway workers with backoff.' },
    { tier: 'Tier 2', name: 'Safe Failover Switch', action: 'Automatic switch to healthy backup provider or energy VAD fallback.' },
    { tier: 'Tier 3', name: 'Rollback / Config Repair', action: 'Requires explicit human confirmation via Approval Modal.' },
  ];

  return (
    <div className="space-y-5">
      <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
          <ShieldCheck className="h-4 w-4 text-cyan-400" />
          <span>Bounded Repair Supervisor Tiers 0–3 (Phase 81)</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {repairTiers.map((t) => (
            <div key={t.tier} className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3">
              <div className="font-mono text-cyan-300 text-[11px]">{t.tier}</div>
              <div className="font-medium text-slate-100 mt-0.5">{t.name}</div>
              <p className="text-slate-400 mt-1 leading-relaxed">{t.action}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
          <RefreshCw className="h-4 w-4 text-cyan-400" />
          <span>Signed Release Channels &amp; Rollback History (Phase 83)</span>
        </div>
        <div className="space-y-3">
          {releases.map((rel) => (
            <div
              key={rel.version}
              className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-slate-100">{rel.version}</span>
                  <span className="font-mono text-[10px] uppercase text-cyan-300">
                    {rel.channel}
                  </span>
                  <span className="font-mono text-[10px] uppercase text-amber-300">
                    sig: {rel.signatureStatus}
                  </span>
                </div>
                <div className="font-mono text-[11px] text-slate-500 truncate">
                  SHA-256: {rel.sha256}
                </div>
                <div className="text-slate-400">{rel.notes.join(' · ')}</div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onRequestUpdateApproval({
                    id: `apr-upd-${rel.version}-${Date.now()}`,
                    actionType: 'apply_update',
                    title: `Apply / Rollback Release ${rel.version}`,
                    description: `Verify signature and SHA-256 (${rel.sha256.slice(0, 16)}...) before modifying local AYAT installation.`,
                    target: `AYAT Host (${rel.channel})`,
                    riskTier: 'admin',
                    requestedBy: 'Updates & Reliability Center',
                    requestedAt: new Date().toISOString(),
                    status: 'pending',
                    isSample: rel.isSample,
                  })
                }
                className="shrink-0 rounded-md bg-white/[0.07] hover:bg-white/[0.12] px-3 py-1.5 text-xs text-slate-100 cursor-pointer"
              >
                Verify &amp; Stage
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export function DailyIntelligenceScreen({
  proposals,
  onDecideProposal,
}: {
  proposals: DailyProposal[];
  onDecideProposal: (id: string, decision: DailyProposal['decision']) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 text-xs text-slate-300 flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-cyan-400 shrink-0" />
        <span>
          <strong className="text-slate-100">Human-Gated Daily Research (Phase 82):</strong> AYAT
          scores new providers, open-source updates, license changes, and security advisories for
          review. Silent auto-installation is strictly prohibited.
        </span>
      </div>

      <div className="space-y-3">
        {proposals.map((prop) => (
          <div
            key={prop.id}
            className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs"
          >
            <div className="space-y-1.5 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-cyan-300 tabular-nums">Score {prop.score}/100</span>
                <span className="font-mono uppercase text-slate-400">
                  {prop.category.replace('_', ' ')} · {prop.license}
                </span>
                {prop.isSample && (
                  <span className="rounded px-1.5 py-0.5 text-[10px] font-mono bg-amber-500/15 text-amber-300">
                    SAMPLE
                  </span>
                )}
              </div>
              <h3 className="text-sm font-semibold text-slate-100">{prop.title}</h3>
              <p className="text-slate-400 leading-relaxed">{prop.summary}</p>
              <div className="font-mono text-[11px] text-slate-500">{prop.benchmarkNote}</div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {(
                [
                  ['approved_for_review', 'Approve'],
                  ['deferred', 'Defer'],
                  ['rejected', 'Reject'],
                ] as const
              ).map(([decision, label]) => (
                <button
                  key={decision}
                  type="button"
                  onClick={() => onDecideProposal(prop.id, decision)}
                  className={`rounded-md px-2.5 py-1.5 text-xs cursor-pointer ${
                    prop.decision === decision
                      ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/35 font-medium'
                      : 'bg-[#0E1117] text-slate-400 border border-white/[0.08] hover:text-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DeveloperWorkforceScreen({ agents }: { agents: CodingAgentRecord[] }) {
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

  return (
    <div className="space-y-5">
      <div className="rounded-xl bg-[#141923] border border-violet-400/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2 font-semibold text-violet-200">
            <Bot className="h-4 w-4 text-violet-300" />
            <span>Build-Time Developer Workforce, GitHub &amp; Vercel Ops (Phase 92)</span>
          </div>
          <p className="text-slate-300 leading-relaxed">
            Coordinates build-time coding tasks, 19 custom AYAT skills, and read-only GitHub &amp;
            Vercel inspection. Never deploys automatically and never claims direct Claude Auto Mode
            control.
          </p>
        </div>
        <button
          type="button"
          disabled={loadingOps}
          onClick={inspectLiveOps}
          className="shrink-0 inline-flex items-center gap-1.5 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/30 px-3 py-1.5 text-xs font-medium cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingOps ? 'animate-spin' : ''}`} />
          <span>{loadingOps ? 'Inspecting...' : 'Inspect GitHub & Vercel'}</span>
        </button>
      </div>

      {/* Live GitHub & Vercel Inspectors */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
        <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">GitHub Official REST Inspector</h2>
            <span className="font-mono text-[10px] text-slate-400">GITHUB_TOKEN</span>
          </div>
          {!ghData ? (
            <p className="text-slate-400">
              Click &ldquo;Inspect GitHub &amp; Vercel&rdquo; to query authorized branches, commits,
              and open pull requests via server-side <code>GITHUB_TOKEN</code>.
            </p>
          ) : !ghData.ok ? (
            <div className="rounded bg-[#0E1117] border border-white/[0.06] p-3 font-mono text-slate-400">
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
                {(ghData.commits ?? []).slice(0, 3).map((c) => (
                  <div key={c.sha} className="rounded bg-[#0E1117] px-2.5 py-1.5 font-mono text-[11px] text-slate-300 truncate">
                    <span className="text-cyan-300 mr-2">{c.sha}</span>
                    {c.message}
                  </div>
                ))}
              </div>
              <div className="text-slate-500 font-mono">
                Open PRs: {ghData.openPulls?.length ?? 0}
              </div>
            </div>
          )}
        </section>

        <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">Vercel Projects &amp; Deployments</h2>
            <span className="font-mono text-[10px] text-slate-400">VERCEL_TOKEN (Read-Only)</span>
          </div>
          {!vcData ? (
            <p className="text-slate-400">
              Click &ldquo;Inspect GitHub &amp; Vercel&rdquo; to read authorized Vercel projects and
              latest deployment states via server-side <code>VERCEL_TOKEN</code>.
            </p>
          ) : !vcData.ok ? (
            <div className="rounded bg-[#0E1117] border border-white/[0.06] p-3 font-mono text-slate-400">
              {vcData.message}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="font-mono text-emerald-300">
                Authenticated as {vcData.username} · {vcData.projects?.length ?? 0} projects
              </div>
              <div className="space-y-1">
                {(vcData.deployments ?? []).slice(0, 3).map((d) => (
                  <div key={d.id} className="rounded bg-[#0E1117] px-2.5 py-1.5 font-mono text-[11px] flex justify-between gap-2 text-slate-300">
                    <span className="truncate">{d.name}</span>
                    <span className="text-cyan-300 shrink-0">{d.state}</span>
                  </div>
                ))}
              </div>
              <div className="text-[11px] text-slate-500">{vcData.readOnlyPolicy}</div>
            </div>
          )}
        </section>
      </div>

      {/* Agent Ownership & Worktrees */}
      <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-3">
        <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
          <GitBranch className="h-4 w-4 text-cyan-400" />
          <span>Role Assignments &amp; File Ownership</span>
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          {agents.map((ag) => (
            <div
              key={ag.id}
              className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3 space-y-1.5"
            >
              <div className="font-medium text-slate-100">{ag.role}</div>
              <div className="font-mono text-[11px] text-cyan-300">{ag.branch}</div>
              <div className="font-mono text-[11px] text-slate-500">
                Paths: {ag.ownedPaths.join(', ')}
              </div>
              <div className="text-slate-400 pt-1">{ag.lastReport}</div>
            </div>
          ))}
        </div>
      </section>

      {/* 19 Custom AYAT Skills */}
      <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            <span>AYAT Custom Engineering Skill Library (19 Skills)</span>
          </h2>
          <span className="text-[11px] font-mono text-slate-400">Build-Time Governance</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          {AYAT_19_SKILLS.map((sk) => (
            <div
              key={sk.id}
              className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3 space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-cyan-300 truncate">{sk.name}</span>
                <span className="text-[10px] font-mono text-slate-500 shrink-0">{sk.domain}</span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">{sk.summary}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
