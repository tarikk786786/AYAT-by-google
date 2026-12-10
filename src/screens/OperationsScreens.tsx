import {
  Bot,
  CheckCircle2,
  GitBranch,
  HardDriveDownload,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { AYAT_19_SKILLS } from '../data/sampleStudioData.ts';
import type {
  ApprovalRequest,
  BackupSnapshot,
  CodingAgentRecord,
  DailyProposal,
  UpdateRelease,
} from '../types/ayat.ts';

export function BackupRecoveryScreen({ snapshots }: { snapshots: BackupSnapshot[] }) {
  return (
    <div className="space-y-5">
      <div className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-2 text-xs text-slate-300">
        <div className="flex items-center gap-2 font-semibold text-slate-100">
          <HardDriveDownload className="h-4 w-4 text-cyan-400" />
          <span>Encrypted Backups &amp; Restore Drills (Phase 80)</span>
        </div>
        <p className="text-slate-400">
          Backups encrypt SQLite memory, config, and phase logs with AES-256-GCM while deliberately
          excluding raw API keys so restored instances cleanly re-link secrets via OS Keyring or
          Server Secrets.
        </p>
      </div>

      <div className="space-y-3">
        {snapshots.map((b) => (
          <div
            key={b.id}
            className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-2.5 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono font-semibold text-slate-100">{b.id}</span>
                {b.isSample && (
                  <span className="rounded px-1.5 py-0.5 text-[10px] font-mono bg-amber-500/15 text-amber-300">
                    SAMPLE
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 font-mono text-[11px]">
                <span className="text-emerald-300">
                  {b.integrityVerified ? 'SHA-256 Verified' : 'Unverified'}
                </span>
                <span className="text-slate-500">·</span>
                <span className="text-cyan-300 tabular-nums">{b.sizeMb} MB</span>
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
        ))}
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
  return (
    <div className="space-y-5">
      <div className="rounded-xl bg-[#141923] border border-violet-400/25 p-4 space-y-1.5 text-xs">
        <div className="flex items-center gap-2 font-semibold text-violet-200">
          <Bot className="h-4 w-4 text-violet-300" />
          <span>Build-Time Developer Workforce Only (Phase 92)</span>
        </div>
        <p className="text-slate-300 leading-relaxed">
          This workspace coordinates build-time coding tasks, branch ownership, ADRs, and the 19
          custom AYAT engineering skills. It is <strong>not</strong> a second runtime assistant
          brain, and AYAT Studio never claims direct remote control over Claude Auto Mode.
        </p>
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
