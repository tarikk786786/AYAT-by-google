import {
  AlertOctagon,
  Bell,
  Clock,
  Download,
  FileText,
  Globe,
  Monitor,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ToggleLeft,
  ToggleRight,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  ApprovalRequest,
  CanonicalEventEnvelope,
  HardwareSnapshot,
  ScheduleRecord,
} from '../types/ayat.ts';

// =========================================================================
// 1. BROWSER AUTOMATION SCREEN (Playwright MCP Control Panel)
// =========================================================================
interface BrowserAutomationScreenProps {
  connectionStatus: 'connected' | 'disconnected' | 'reconnecting' | 'error';
  onTriggerApproval: (req: ApprovalRequest) => void;
  onEmergencyStop: () => void;
}

export function BrowserAutomationScreen({
  connectionStatus,
  onTriggerApproval,
  onEmergencyStop,
}: BrowserAutomationScreenProps) {
  const [targetUrl, setTargetUrl] = useState('https://github.com/tarikk786786/ayat');
  const [permissionScope, setPermissionScope] = useState<'read_only' | 'form_draft' | 'interactive'>('read_only');
  const [queuedActions, setQueuedActions] = useState<
    { id: string; step: string; url: string; status: 'queued_mode_a' | 'approval_required' }[]
  >([
    {
      id: 'ba-1',
      step: 'Navigate & capture DOM accessibility snapshot (read-only)',
      url: 'https://github.com/tarikk786786/ayat',
      status: 'queued_mode_a',
    },
  ]);

  const handleQueueBrowserStep = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUrl.trim()) return;
    if (permissionScope === 'interactive') {
      onTriggerApproval({
        id: `apr-browser-${Date.now()}`,
        actionType: 'desktop_control',
        title: 'Approve Interactive Playwright Browser Session',
        description: `Allow Playwright MCP to interact with ${targetUrl} (click/fill scope). Sensitive password/payment fields stay blocked by AYAT policy.`,
        target: targetUrl,
        riskTier: 'external',
        requestedBy: 'Browser Automation Panel',
        requestedAt: new Date().toISOString(),
        status: 'pending',
      });
    }
    setQueuedActions((prev) => [
      {
        id: `ba-${Date.now()}`,
        step:
          permissionScope === 'read_only'
            ? 'Read-only page inspection & text extraction'
            : permissionScope === 'form_draft'
              ? 'Draft form values (no auto-submit)'
              : 'Interactive click/navigation (approval gated)',
        url: targetUrl.trim(),
        status: permissionScope === 'interactive' ? 'approval_required' : 'queued_mode_a',
      },
      ...prev,
    ]);
  };

  return (
    <div className="space-y-5">
      <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Globe className="h-4 w-4 text-cyan-400" />
            <span>Playwright MCP Browser Automation</span>
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Structured accessibility-tree browser control. Local Chromium execution runs inside the Windows AYAT host (Mode A) with zero credential scraping.
          </p>
        </div>
        <button
          type="button"
          onClick={onEmergencyStop}
          className="inline-flex items-center gap-1.5 rounded-md bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 ring-1 ring-rose-400/35 px-3 py-1.5 text-xs font-medium cursor-pointer"
        >
          <AlertOctagon className="h-3.5 w-3.5" />
          <span>Emergency Stop Browser</span>
        </button>
      </section>

      {connectionStatus !== 'connected' && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 px-4 py-3 text-xs text-amber-200 flex items-start gap-2.5">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-300" />
          <span>
            <strong>Mode A Local Host Required for Live Browser Control:</strong> In Cloud Preview, Playwright commands are safely queued and permission-checked without launching a remote headless session against your personal accounts.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={handleQueueBrowserStep}
          className="lg:col-span-5 rounded-xl bg-[#141923] border border-white/[0.08] p-5 space-y-4"
        >
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Configure Controlled Browser Task
          </h3>
          <div className="space-y-1.5">
            <label className="text-xs text-slate-300 block" htmlFor="browser-url">
              Target HTTPS URL
            </label>
            <input
              id="browser-url"
              type="url"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://example.com"
              className="w-full rounded-lg bg-[#0E1117] border border-white/[0.1] px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div className="space-y-1.5">
            <span className="text-xs text-slate-300 block">Permission Scope</span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['read_only', 'Read Only'],
                  ['form_draft', 'Draft Only'],
                  ['interactive', 'Interactive'],
                ] as const
              ).map(([scopeId, label]) => (
                <button
                  key={scopeId}
                  type="button"
                  onClick={() => setPermissionScope(scopeId)}
                  className={`rounded-lg px-2.5 py-2 text-xs font-medium cursor-pointer border ${
                    permissionScope === scopeId
                      ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                      : 'bg-[#0E1117] border-white/[0.08] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#090B10] py-2 text-xs font-semibold cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" />
            <span>Queue Browser Step</span>
          </button>
        </form>

        <section className="lg:col-span-7 rounded-xl bg-[#141923] border border-white/[0.08] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Browser Action Queue &amp; Viewport Boundary
            </h3>
            <span className="text-[11px] font-mono text-slate-500">
              {queuedActions.length} step{queuedActions.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="space-y-2">
            {queuedActions.map((item) => (
              <div
                key={item.id}
                className="rounded-lg bg-[#0E1117] border border-white/[0.07] p-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-200 truncate">{item.step}</div>
                  <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5">{item.url}</div>
                </div>
                <span
                  className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-mono uppercase ${
                    item.status === 'approval_required'
                      ? 'bg-amber-500/15 text-amber-300'
                      : 'bg-cyan-500/15 text-cyan-300'
                  }`}
                >
                  {item.status.replace('_', ' ')}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

// =========================================================================
// 2. NOTIFICATIONS & SCHEDULING SCREEN (Live SQLite Persisted)
// =========================================================================
interface NotificationsSchedulerScreenProps {
  schedules: ScheduleRecord[];
  onCreateSchedule: (payload: {
    name: string;
    cronExpr: string;
    action: string;
    channel: string;
  }) => Promise<void>;
  onToggleSchedule: (id: string) => Promise<void>;
  onDeleteSchedule: (id: string) => Promise<void>;
  onRefresh: () => Promise<void>;
}

export function NotificationsSchedulerScreen({
  schedules,
  onCreateSchedule,
  onToggleSchedule,
  onDeleteSchedule,
  onRefresh,
}: NotificationsSchedulerScreenProps) {
  const [name, setName] = useState('');
  const [cronExpr, setCronExpr] = useState('0 9 * * *');
  const [action, setAction] = useState('');
  const [channel, setChannel] = useState('desktop');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !action.trim()) return;
    setSaving(true);
    try {
      await onCreateSchedule({
        name: name.trim(),
        cronExpr: cronExpr.trim() || '0 9 * * *',
        action: action.trim(),
        channel,
      });
      setName('');
      setAction('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Bell className="h-4 w-4 text-cyan-400" />
            <span>Notifications &amp; Cron Routine Scheduler</span>
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Backed directly by the Python SQLite database (`schedules` table). Routines created here persist across restarts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onRefresh()}
          className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.06] hover:bg-white/[0.12] px-3 py-1.5 text-xs text-slate-200 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Sync SQLite</span>
        </button>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 rounded-xl bg-[#141923] border border-white/[0.08] p-5 space-y-3.5"
        >
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            New Scheduled Routine (SQLite Live)
          </h3>
          <div>
            <label htmlFor="sched-name" className="text-xs text-slate-300 block mb-1">
              Routine Name
            </label>
            <input
              id="sched-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Morning Hinglish Briefing"
              className="w-full rounded-lg bg-[#0E1117] border border-white/[0.1] px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="sched-cron" className="text-xs text-slate-300 block mb-1">
                Cron Expression
              </label>
              <input
                id="sched-cron"
                type="text"
                value={cronExpr}
                onChange={(e) => setCronExpr(e.target.value)}
                placeholder="0 9 * * *"
                className="w-full rounded-lg bg-[#0E1117] border border-white/[0.1] px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-cyan-400"
              />
            </div>
            <div>
              <label htmlFor="sched-channel" className="text-xs text-slate-300 block mb-1">
                Delivery Channel
              </label>
              <select
                id="sched-channel"
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                className="w-full rounded-lg bg-[#0E1117] border border-white/[0.1] px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
              >
                <option value="desktop">Windows Desktop Tray</option>
                <option value="voice_hinglish">Voice Check-in (Hinglish)</option>
                <option value="voice_urdu">Voice Check-in (Urdu)</option>
                <option value="mobile_push">Paired Phone Push</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="sched-action" className="text-xs text-slate-300 block mb-1">
              Routine Action Prompt
            </label>
            <textarea
              id="sched-action"
              rows={2}
              value={action}
              onChange={(e) => setAction(e.target.value)}
              placeholder="Summarize pending tasks, calendar reminders, and backup status."
              className="w-full rounded-lg bg-[#0E1117] border border-white/[0.1] px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
            />
          </div>
          <button
            type="submit"
            disabled={saving || !name.trim() || !action.trim()}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-[#090B10] py-2 text-xs font-semibold cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{saving ? 'Saving to SQLite...' : 'Create Persistent Schedule'}</span>
          </button>
        </form>

        <section className="lg:col-span-7 rounded-xl bg-[#141923] border border-white/[0.08] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Active SQLite Schedules
            </h3>
            <span className="text-[11px] font-mono text-emerald-300">
              {schedules.length} persisted
            </span>
          </div>

          {schedules.length === 0 ? (
            <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-6 text-center text-xs text-slate-400">
              No scheduled routines stored in SQLite yet. Create one on the left to test live persistence.
            </div>
          ) : (
            <div className="space-y-2.5">
              {schedules.map((sch) => (
                <div
                  key={sch.id}
                  className="rounded-lg bg-[#0E1117] border border-white/[0.08] p-3.5 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-100">{sch.name}</span>
                      <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-mono text-cyan-300">
                        {sch.cronExpr}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 uppercase">
                        {sch.channel}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">{sch.action}</p>
                    <div className="text-[10px] font-mono text-slate-500 flex items-center gap-1.5">
                      <Clock className="h-3 w-3" />
                      <span>ID: {sch.id} · LIVE SQLITE</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void onToggleSchedule(sch.id)}
                      aria-label={sch.enabled ? 'Disable schedule' : 'Enable schedule'}
                      className="p-1.5 rounded-md bg-white/[0.04] hover:bg-white/[0.08] text-slate-200 cursor-pointer"
                    >
                      {sch.enabled ? (
                        <ToggleRight className="h-4 w-4 text-emerald-400" />
                      ) : (
                        <ToggleLeft className="h-4 w-4 text-slate-500" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteSchedule(sch.id)}
                      aria-label="Delete schedule"
                      className="p-1.5 rounded-md bg-white/[0.04] hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

// =========================================================================
// 3. MULTI-DISPLAY MANAGEMENT SCREEN
// =========================================================================
interface MultiDisplayScreenProps {
  hardware: HardwareSnapshot | null;
}

export function MultiDisplayScreen({ hardware }: MultiDisplayScreenProps) {
  const displays = hardware?.displays ?? [
    { id: 'disp-1', label: 'Primary Laptop Display (Mode A Required)', resolution: '1920x1080', primary: true },
    { id: 'disp-2', label: 'External Cinema / Second Monitor', resolution: '2560x1440', primary: false },
  ];
  const [selectedId, setSelectedId] = useState(displays[0]?.id ?? 'disp-1');
  const [cinemaTarget, setCinemaTarget] = useState(displays[1]?.id ?? displays[0]?.id ?? 'disp-1');

  return (
    <div className="space-y-5">
      <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Monitor className="h-4 w-4 text-cyan-400" />
            <span>Multi-Display Spatial Topology &amp; Routing</span>
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Assign AYAT Studio HUD, Voice Orb overlay, and cinema playback across Windows desktop monitors. Physical display switching executes on the local Mode A host.
          </p>
        </div>
        {hardware?.isSample && (
          <span className="rounded px-2 py-0.5 text-[10px] font-mono bg-amber-500/15 text-amber-300">
            SAMPLE TOPOLOGY
          </span>
        )}
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {displays.map((d, idx) => {
          const isSelected = selectedId === d.id;
          const isCinema = cinemaTarget === d.id;
          return (
            <div
              key={d.id}
              onClick={() => setSelectedId(d.id)}
              className={`rounded-xl p-5 border transition-colors cursor-pointer space-y-3 ${
                isSelected
                  ? 'bg-cyan-500/10 border-cyan-400/40'
                  : 'bg-[#141923] border-white/[0.08] hover:border-white/[0.16]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono text-cyan-300">DISPLAY {idx + 1}</span>
                <div className="flex items-center gap-1.5">
                  {d.primary && (
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-mono text-emerald-300">
                      PRIMARY HUD
                    </span>
                  )}
                  {isCinema && (
                    <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-mono text-violet-300">
                      CINEMA TARGET
                    </span>
                  )}
                </div>
              </div>
              <div className="text-sm font-semibold text-slate-100">{d.label}</div>
              <div className="text-xs font-mono text-slate-400">{d.resolution} · DPI Aware</div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setCinemaTarget(d.id);
                }}
                className="rounded-md bg-white/[0.06] hover:bg-white/[0.12] px-3 py-1.5 text-xs text-slate-200 cursor-pointer"
              >
                Set as Cinema / Media Target
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// =========================================================================
// 4. AUDIT & EVENT LOGS SCREEN (Live SQLite + WS/SSE Canonical Stream)
// =========================================================================
interface AuditLogsScreenProps {
  events: CanonicalEventEnvelope[];
  onRefreshAudit: () => Promise<void>;
}

export function AuditLogsScreen({ events, onRefreshAudit }: AuditLogsScreenProps) {
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<string>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((ev) => {
      if (sourceFilter !== 'all' && ev.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        ev.type.toLowerCase().includes(q) ||
        ev.source.toLowerCase().includes(q) ||
        ev.correlationId.toLowerCase().includes(q) ||
        JSON.stringify(ev.payload).toLowerCase().includes(q)
      );
    });
  }, [events, search, sourceFilter]);

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), events: filtered }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ayat-audit-logs-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <FileText className="h-4 w-4 text-cyan-400" />
            <span>Canonical Audit &amp; Real-Time Event Log</span>
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Combines persisted Python SQLite `audit_events` with live WebSocket &amp; SSE gateway envelopes. Secrets are automatically redacted.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void onRefreshAudit()}
            className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.06] hover:bg-white/[0.12] px-3 py-1.5 text-xs text-slate-200 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Reload SQLite Audit</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/30 px-3 py-1.5 text-xs cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export JSON</span>
          </button>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-3.5 w-3.5 text-slate-500 absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by event type, correlation ID, or payload..."
            className="w-full rounded-lg bg-[#141923] border border-white/[0.08] ps-9 pe-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
          />
        </div>
        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          aria-label="Filter by event source"
          className="rounded-lg bg-[#141923] border border-white/[0.08] px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-cyan-400"
        >
          <option value="all">All Sources ({events.length})</option>
          <option value="ayat_runtime">ayat_runtime</option>
          <option value="gateway">gateway</option>
          <option value="voice_pipeline">voice_pipeline</option>
          <option value="provider_router">provider_router</option>
          <option value="permission_engine">permission_engine</option>
          <option value="studio_ui">studio_ui</option>
        </select>
      </div>

      <section className="rounded-xl bg-[#141923] border border-white/[0.08] overflow-hidden">
        <div className="max-h-[520px] overflow-y-auto divide-y divide-white/[0.06]">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No audit events match your current filter.
            </div>
          ) : (
            filtered.map((ev) => (
              <div key={ev.eventId} className="p-3.5 hover:bg-white/[0.02] space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                  <div className="flex items-center gap-2">
                    <span className="text-cyan-300 font-semibold">{ev.type}</span>
                    <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-slate-300">
                      {ev.source}
                    </span>
                    {ev.isSample ? (
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                        SAMPLE
                      </span>
                    ) : (
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                        LIVE
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500">
                    {new Date(ev.timestamp).toLocaleString()} · {ev.correlationId}
                  </span>
                </div>
                <pre className="text-[11px] font-mono text-slate-400 bg-[#0E1117] rounded p-2 overflow-x-auto">
                  {JSON.stringify(ev.payload)}
                </pre>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
