import {
  AlertOctagon,
  Database,
  Download,
  Globe,
  QrCode,
  Search,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import type {
  ApprovalRequest,
  CanonicalEventEnvelope,
  IntegrationConnector,
  MemoryRecord,
  PairedDevice,
  PermissionRule,
} from '../types/ayat.ts';

export function IntegrationsScreen({
  connectors,
  onRequestApproval,
}: {
  connectors: IntegrationConnector[];
  onRequestApproval: (req: ApprovalRequest) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 text-xs text-slate-300">
        <strong className="text-slate-100">Official Connector Policy (Phase 86):</strong> Every
        external connector uses official OAuth/REST/Cloud APIs with least-privilege scopes. Outbound
        emails, messages, and GitHub writes require draft preview and explicit approval.
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {connectors.map((c) => (
          <div
            key={c.id}
            className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 flex flex-col justify-between gap-3"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-cyan-400" />
                  <h3 className="text-sm font-semibold text-slate-100">{c.name}</h3>
                </div>
                <span className="rounded px-2 py-0.5 text-[10px] font-mono uppercase bg-white/[0.06] text-slate-300">
                  {c.status.replace('_', ' ')}
                </span>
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
              <button
                type="button"
                onClick={() =>
                  onRequestApproval({
                    id: `apr-conn-${c.id}-${Date.now()}`,
                    actionType: c.id === 'int-gmail' ? 'send_email' : 'send_message',
                    title: `Preview Draft / Test Write Gate (${c.name})`,
                    description: `Verify explicit user approval workflow before ${c.name} performs any external write action.`,
                    target: c.name,
                    riskTier: 'external',
                    requestedBy: 'Integration Center',
                    requestedAt: new Date().toISOString(),
                    status: 'pending',
                    isSample: c.isSample,
                  })
                }
                className="rounded-md bg-white/[0.07] hover:bg-white/[0.12] px-3 py-1.5 text-xs text-slate-200 cursor-pointer"
              >
                Test Approval Gate
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PhoneDevicesScreen({
  devices,
  onToggleRemoteMic,
  onRequestRevoke,
}: {
  devices: PairedDevice[];
  onToggleRemoteMic: (id: string) => void;
  onRequestRevoke: (dev: PairedDevice) => void;
}) {
  const [challengeCode, setChallengeCode] = useState<string | null>(null);

  const generateChallenge = () => {
    const code = `AYAT-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
    setChallengeCode(code);
  };

  return (
    <div className="space-y-5">
      <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <QrCode className="h-4 w-4 text-cyan-400" />
            <span>One-Time Pairing Challenge (Mode B Outbound Relay)</span>
          </div>
          <p className="text-xs text-slate-400">
            Pair mobile clients with short-lived tokens, explicit remote-microphone consent, and
            instant one-click revocation.
          </p>
          {challengeCode && (
            <div className="mt-2 inline-block rounded bg-[#0E1117] border border-cyan-400/30 px-3 py-1.5 font-mono text-xs text-cyan-200">
              SAMPLE PAIRING CHALLENGE: {challengeCode} (expires 120s · local AYAT host required to
              redeem)
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={generateChallenge}
          className="shrink-0 rounded-md bg-cyan-500 text-[#090B10] hover:bg-cyan-400 px-3.5 py-2 text-xs font-semibold cursor-pointer"
        >
          Generate Pairing Code
        </button>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {devices.map((dev) => (
          <div
            key={dev.id}
            className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-cyan-400" />
                <div>
                  <div className="text-sm font-semibold text-slate-100">{dev.name}</div>
                  <div className="text-[11px] font-mono text-slate-500">
                    {dev.platform} · {dev.trustLevel}
                  </div>
                </div>
              </div>
              {dev.isSample && (
                <span className="rounded px-1.5 py-0.5 text-[10px] font-mono bg-amber-500/15 text-amber-300">
                  SAMPLE
                </span>
              )}
            </div>

            <div className="text-xs text-slate-400 font-mono">
              Push categories: {dev.pushCategories.join(', ')}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-white/[0.06] text-xs">
              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dev.remoteMicGranted}
                  onChange={() => onToggleRemoteMic(dev.id)}
                  className="accent-cyan-400"
                />
                <span>Explicit Remote Mic</span>
              </label>

              <button
                type="button"
                onClick={() => onRequestRevoke(dev)}
                className="rounded-md bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 px-2.5 py-1 text-xs cursor-pointer"
              >
                Revoke Device
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function MemoryCenterScreen({
  memories,
  onStoreMemory,
  onSearchMemory,
  onRequestDeleteMemory,
}: {
  memories: MemoryRecord[];
  onStoreMemory?: (payload: {
    category: MemoryRecord['category'];
    summary: string;
    provenance: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onSearchMemory?: (query: string) => Promise<void>;
  onRequestDeleteMemory: (mem: MemoryRecord) => void;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<MemoryRecord['category']>('preference');
  const [summary, setSummary] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filtered = memories.filter(
    (m) =>
      !query.trim() ||
      m.summary.toLowerCase().includes(query.toLowerCase()) ||
      m.category.toLowerCase().includes(query.toLowerCase()),
  );

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onStoreMemory || !summary.trim()) return;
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

  const exportMemories = () => {
    const blob = new Blob([JSON.stringify(memories, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ayat-memory-export.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Add Persistent SQLite FTS5 Memory */}
      {onStoreMemory && (
        <form
          onSubmit={handleAddMemory}
          className="rounded-xl bg-[#141923] border border-cyan-400/25 p-4 space-y-2.5"
        >
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-100 flex items-center gap-2">
              <Database className="h-4 w-4 text-cyan-400" />
              <span>Store Persistent Personal Memory (Python SQLite Unicode61 FTS5)</span>
            </span>
            <span className="font-mono text-[10px] text-emerald-300">SECRETS AUTO-BLOCKED</span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as MemoryRecord['category'])}
              className="rounded-md bg-[#0E1117] border border-white/[0.1] px-2.5 py-2 text-xs text-slate-100"
            >
              <option value="preference">Preference</option>
              <option value="fact">Fact</option>
              <option value="project">Project</option>
              <option value="relationship">Relationship</option>
              <option value="routine">Routine</option>
            </select>
            <input
              type="text"
              dir="auto"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Store fact in English, Hinglish, Urdu (اردو), or Arabic (العربية)..."
              className="flex-1 rounded-md bg-[#0E1117] border border-white/[0.1] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
            <button
              type="submit"
              disabled={saving || !summary.trim()}
              className="rounded-md bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-[#090B10] px-4 py-2 text-xs font-semibold cursor-pointer shrink-0"
            >
              {saving ? 'Storing...' : 'Store to SQLite'}
            </button>
          </div>
          {errorMsg && (
            <div className="rounded bg-rose-500/15 border border-rose-400/30 px-3 py-1.5 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}
        </form>
      )}

      <div className="rounded-xl bg-[#141923] border border-white/[0.08] p-3.5 flex flex-col sm:flex-row items-center gap-2.5">
        <div className="relative flex-1 w-full">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            dir="auto"
            value={query}
            onChange={(e) => {
              const v = e.target.value;
              setQuery(v);
              void onSearchMemory?.(v);
            }}
            placeholder="FTS5 search across English, Hinglish, Urdu, and Arabic memories..."
            className="w-full rounded-md bg-[#0E1117] border border-white/[0.1] pl-9 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
          />
        </div>
        <button
          type="button"
          onClick={exportMemories}
          className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.07] hover:bg-white/[0.12] px-3 py-1.5 text-xs text-slate-100 cursor-pointer shrink-0"
        >
          <Download className="h-3.5 w-3.5 text-cyan-400" />
          <span>Export JSON</span>
        </button>
      </div>

      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="rounded-xl bg-[#141923] border border-white/[0.08] p-6 text-center text-xs text-slate-400">
            No memory records found in SQLite FTS5. Store a memory above to verify cross-reload persistence.
          </div>
        ) : (
          filtered.map((mem) => (
            <div
              key={mem.id}
              className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                  <Database className="h-3.5 w-3.5 text-violet-400" />
                  <span className="uppercase text-violet-300">{mem.category}</span>
                  <span className="text-slate-500">·</span>
                  <span className="text-slate-400">
                    Confidence: {Math.round(mem.confidence * 100)}%
                  </span>
                  <span className="text-slate-500">·</span>
                  <span className="text-emerald-300">
                    {mem.secretsExcluded ? 'Secrets Excluded' : 'Audit Needed'}
                  </span>
                  {mem.isSample ? (
                    <span className="rounded px-1.5 py-0.5 text-[10px] bg-amber-500/15 text-amber-300">
                      SAMPLE
                    </span>
                  ) : (
                    <span className="rounded px-1.5 py-0.5 text-[10px] bg-emerald-500/15 text-emerald-300">
                      LIVE SQLITE
                    </span>
                  )}
                </div>
                <p dir="auto" className="text-xs text-slate-100 leading-relaxed">
                  {mem.summary}
                </p>
                <div className="text-[11px] font-mono text-slate-500">
                  Provenance: {mem.provenance} · Retention:{' '}
                  {mem.retentionDays === 'indefinite' || !mem.retentionDays
                    ? 'Indefinite'
                    : `${mem.retentionDays} days`}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onRequestDeleteMemory(mem)}
                className="shrink-0 inline-flex items-center gap-1 rounded-md bg-rose-500/12 hover:bg-rose-500/22 text-rose-200 px-2.5 py-1.5 text-xs cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function PermissionsSecurityScreen({
  rules,
  approvals,
  events,
  onReviewApproval,
  onEmergencyLock,
}: {
  rules: PermissionRule[];
  approvals: ApprovalRequest[];
  events: CanonicalEventEnvelope[];
  onReviewApproval: (req: ApprovalRequest) => void;
  onEmergencyLock: () => void;
}) {
  return (
    <div className="space-y-5">
      {/* Capability Permission Matrix */}
      <section className="rounded-xl bg-[#141923] border border-white/[0.08] overflow-hidden">
        <div className="px-4 py-3 border-b border-white/[0.08] bg-[#0E1117] flex items-center justify-between">
          <span className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-cyan-400" />
            <span>Capability Permission Matrix (Phase 19 &amp; 87)</span>
          </span>
          <button
            type="button"
            onClick={onEmergencyLock}
            className="inline-flex items-center gap-1.5 rounded-md bg-rose-500/20 text-rose-200 px-3 py-1 text-xs font-medium cursor-pointer"
          >
            <AlertOctagon className="h-3.5 w-3.5" />
            <span>Emergency Lock</span>
          </button>
        </div>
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
                <span
                  className={`rounded px-2 py-0.5 uppercase ${
                    r.policy === 'allow'
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-amber-500/15 text-amber-300'
                  }`}
                >
                  {r.policy.replace(/_/g, ' ')}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Approval Queue */}
        <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100">Approval Queue</h2>
          <div className="space-y-2.5">
            {approvals.map((apr) => (
              <div
                key={apr.id}
                className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-100">{apr.title}</span>
                  <span className="font-mono text-[10px] uppercase text-amber-300">
                    {apr.status}
                  </span>
                </div>
                <p className="text-slate-400">{apr.description}</p>
                {apr.status === 'pending' && (
                  <button
                    type="button"
                    onClick={() => onReviewApproval(apr)}
                    className="rounded-md bg-cyan-500/15 text-cyan-200 px-2.5 py-1 text-xs cursor-pointer"
                  >
                    Open Confirmation Gate
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Redacted Audit Log */}
        <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-3">
          <h2 className="text-sm font-semibold text-slate-100">Audit Events (Secret-Redacted)</h2>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {events.map((ev) => (
              <div
                key={ev.eventId}
                className="rounded-lg bg-[#0E1117] border border-white/[0.06] px-3 py-2 text-[11px] font-mono"
              >
                <div className="flex justify-between text-cyan-300">
                  <span>{ev.type}</span>
                  <span className="text-slate-500">{ev.source}</span>
                </div>
                <div className="text-slate-400 truncate mt-0.5">
                  {JSON.stringify(ev.payload)}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
