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
import { useEffect, useMemo, useState } from 'react';
import { fetchScheduleLastRun } from '../lib/ayatClient.ts';
import { LiveEventActivityChart } from '../components/TelemetryCharts.tsx';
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
import type {
  ApprovalRequest,
  CanonicalEventEnvelope,
  ComputerDiagnosticsPayload,
  McpServerRecord,
  ScheduleDraft,
  ScheduleRecord,
  ScheduleRunReport,
  SystemMetricsSnapshot,
} from '../types/ayat.ts';

// =========================================================================
// 1. BROWSER AUTOMATION SCREEN (Playwright MCP Control Panel)
// =========================================================================
interface BrowserAutomationScreenProps {
  connectionStatus: 'connected' | 'disconnected' | 'reconnecting' | 'error';
  computerDiag: ComputerDiagnosticsPayload | null;
  mcpServers: McpServerRecord[];
  browserTasks: import('../types/ayat.ts').TaskRecord[];
  onCreateTask: (payload: {
    title: string;
    objective: string;
    assignedAgent?: string;
  }) => Promise<void>;
  onTriggerApproval: (req: ApprovalRequest) => void;
  onEmergencyStop: () => void;
}

export function BrowserAutomationScreen({
  connectionStatus,
  computerDiag,
  mcpServers,
  browserTasks,
  onCreateTask,
  onTriggerApproval,
  onEmergencyStop,
}: BrowserAutomationScreenProps) {
  const [targetUrl, setTargetUrl] = useState('https://github.com/tarikk786786/ayat');
  const [permissionScope, setPermissionScope] = useState<'read_only' | 'form_draft' | 'interactive'>('read_only');
  const [queuing, setQueuing] = useState(false);

  const playwrightAvailable = Boolean(computerDiag?.computerControl?.libraries?.playwright);
  const browserMcpServers = mcpServers.filter(
    (s) => s.name.toLowerCase().includes('playwright') || s.endpoint.toLowerCase().includes('playwright'),
  );

  const handleQueueBrowserStep = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = targetUrl.trim();
    if (!cleanUrl || queuing) return;
    setQueuing(true);
    try {
      if (permissionScope === 'interactive') {
        onTriggerApproval({
          id: `apr-browser-${Date.now()}`,
          actionType: 'desktop_control',
          title: 'Approve Interactive Playwright Browser Session',
          description: `Allow Playwright MCP to interact with ${cleanUrl} (click/fill scope). Sensitive password/payment fields stay blocked by AYAT policy.`,
          target: cleanUrl,
          riskTier: 'external',
          requestedBy: 'Browser Automation Panel',
          requestedAt: new Date().toISOString(),
          status: 'pending',
        });
      }
      const stepLabel =
        permissionScope === 'read_only'
          ? 'Read-only accessibility inspection'
          : permissionScope === 'form_draft'
            ? 'Form draft preparation (no auto-submit)'
            : 'Interactive click/navigation (approval gated)';
      await onCreateTask({
        title: `Browser (${permissionScope}): ${cleanUrl}`,
        objective: `${stepLabel} · Target URL: ${cleanUrl}`,
        assignedAgent: 'Browser Automation Agent',
      });
    } finally {
      setQueuing(false);
    }
  };

  return (
    <div className="space-y-5">
      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Globe className="h-4 w-4 text-gold-champagne" />
              <span>Playwright MCP Browser Automation</span>
            </span>
          }
          subtitle="Structured accessibility-tree browser control persisted to SQLite tasks and executed only on authenticated Mode A host with zero credential scraping."
          action={
            <div className="flex items-center gap-2">
              <StatusToneText tone={playwrightAvailable ? 'healthy' : 'warning'}>
                Playwright Lib: {playwrightAvailable ? 'AVAILABLE' : 'NOT INSTALLED IN CONTAINER'}
              </StatusToneText>
              <Button size="sm" variant="danger" onClick={onEmergencyStop}>
                <AlertOctagon className="h-3.5 w-3.5" />
                <span>Emergency Stop</span>
              </Button>
            </div>
          }
        />
      </Panel>

      {connectionStatus !== 'connected' && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 px-4 py-3 text-xs text-amber-200 flex items-start gap-2.5">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-300" />
          <span>
            <strong>Mode A Local Host Required for Live Browser Control:</strong> In Cloud Gateway
            mode, Playwright commands are persisted to SQLite and permission-checked without
            launching a remote headless session against personal accounts. Browser MCP servers
            registered: {browserMcpServers.length}.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Panel className="lg:col-span-5">
          <PanelHeader title="Configure Controlled Browser Task" />
          <form onSubmit={(e) => void handleQueueBrowserStep(e)} className="p-4 space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs text-slate-300 block" htmlFor="browser-url">
                Target HTTPS URL
              </label>
              <TextInput
                id="browser-url"
                type="url"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://example.com"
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
                        ? 'bg-emerald-deep/55 border-gold-champagne/50 text-ivory-warm'
                        : 'bg-[#0E1315] border-white/[0.08] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <Button type="submit" variant="primary" className="w-full" disabled={queuing}>
              <Play className="h-3.5 w-3.5" />
              <span>{queuing ? 'Persisting Task...' : 'Queue Browser Task (SQLite)'}</span>
            </Button>
          </form>
        </Panel>

        <Panel className="lg:col-span-7">
          <PanelHeader
            title="Persisted Browser Automation Tasks (SQLite)"
            action={
              <span className="text-[11px] font-mono text-slate-500">
                {browserTasks.length} task{browserTasks.length === 1 ? '' : 's'}
              </span>
            }
          />
          <div className="p-4">
            {browserTasks.length === 0 ? (
              <EmptyState
                title="No browser automation tasks persisted yet"
                description="Configure a target URL and permission scope on the left to persist a structured browser task into SQLite."
              />
            ) : (
              <div className="space-y-2">
                {browserTasks.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-lg bg-[#0E1315] border border-white/[0.07] p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-ivory-warm truncate">{item.title}</div>
                      <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                        {item.objective} · {item.checkpoint}
                      </div>
                    </div>
                    <StatusToneText
                      tone={item.state === 'waiting_permission' ? 'warning' : 'healthy'}
                    >
                      {item.state.replace(/_/g, ' ')}
                    </StatusToneText>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}

// =========================================================================
// 2. NOTIFICATIONS & SCHEDULING SCREEN (Live SQLite Persisted)
// =========================================================================
interface NotificationsSchedulerScreenProps {
  schedules: ScheduleRecord[];
  onCreateSchedule: (payload: ScheduleDraft) => Promise<void>;
  onToggleSchedule: (id: string) => Promise<void>;
  onDeleteSchedule: (id: string) => Promise<void>;
  onRefresh: () => Promise<void>;
}

function ScheduleReport({ scheduleId }: { scheduleId: string }) {
  const [result, setResult] = useState<{ report?: ScheduleRunReport | null; error?: string } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void fetchScheduleLastRun(scheduleId, controller.signal).then((payload) => {
      if (controller.signal.aborted) return;
      setResult(payload.ok ? { report: payload.run } : { error: payload.error || 'Could not load the run.' });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ error: 'Could not load the run.' });
    });
    return () => controller.abort();
  }, [scheduleId]);

  if (!result) return <p role="status" className="text-xs text-slate-400">Loading report…</p>;
  if (result.error) return <p role="alert" className="text-xs text-rose-300">{result.error}</p>;
  if (!result.report?.tools.length) return <p className="text-xs text-slate-400">No tool output was recorded for this run.</p>;

  return (
    <div className="space-y-2 pt-1">
      {result.report.tools.map((tool) => (
        <div key={tool.executionId}>
          <p className="text-xs text-slate-300">{tool.tool} · {tool.verified ? 'Verified' : tool.status}</p>
          {typeof tool.output.headline === 'string' && <p className="text-sm">{tool.output.headline}</p>}
          {tool.error && <p className="text-xs text-rose-300">{tool.error}</p>}
          <details className="text-xs text-slate-400">
            <summary className="cursor-pointer">Tool output</summary>
            <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-all">{JSON.stringify(tool.output, null, 2)}</pre>
          </details>
        </div>
      ))}
    </div>
  );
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
  const [mode, setMode] = useState<'routine' | 'reminder'>('routine');
  const [remindAt, setRemindAt] = useState('');
  const [openReportId, setOpenReportId] = useState<string | null>(null);
  const [scheduleError, setScheduleError] = useState('');
  const [saving, setSaving] = useState(false);

  const updateSchedule = async (update: () => Promise<void>) => {
    setScheduleError('');
    try {
      await update();
    } catch (error) {
      setScheduleError(error instanceof Error ? error.message : 'Could not update schedules.');
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !action.trim() || saving) return;
    const date = mode === 'reminder' ? new Date(remindAt) : null;
    if (date && (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now())) {
      setScheduleError('Choose a future reminder time.');
      return;
    }
    setSaving(true);
    try {
      await updateSchedule(async () => {
        await onCreateSchedule({
          name: name.trim(),
          action: action.trim(),
          channel: 'desktop',
          ...(date ? { remindAt: date.toISOString() } : { cronExpr: cronExpr.trim() }),
        });
        setName('');
        setAction('');
        setRemindAt('');
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Bell className="h-4 w-4 text-gold-champagne" />
              <span>Reminders &amp; Routines</span>
            </span>
          }
          subtitle="One-time reminders appear in AYAT Studio. Routines run read-only tasks on a UTC schedule."
          action={
            <Button size="sm" variant="secondary" onClick={() => void updateSchedule(onRefresh)}>
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Refresh</span>
            </Button>
          }
        />
      </Panel>

      {scheduleError && <p role="alert" className="text-sm text-rose-300">{scheduleError}</p>}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Panel className="lg:col-span-5">
          <PanelHeader title="New Schedule" />
          <form onSubmit={handleSubmit} className="p-4 space-y-3.5">
            <div>
              <label htmlFor="sched-name" className="text-xs text-slate-300 block mb-1">
                Name
              </label>
              <TextInput
                id="sched-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={mode === 'reminder' ? 'Renew laptop warranty' : 'Morning briefing'}
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="sched-mode" className="text-xs text-slate-300 block mb-1">Type</label>
                <SelectInput id="sched-mode" value={mode} onChange={(e) => {
                  setMode(e.target.value === 'reminder' ? 'reminder' : 'routine');
                  setScheduleError('');
                }}>
                  <option value="routine">Recurring routine</option>
                  <option value="reminder">One-time reminder</option>
                </SelectInput>
              </div>
              {mode === 'reminder' ? (
                <div>
                  <label htmlFor="sched-date" className="text-xs text-slate-300 block mb-1">Local date and time</label>
                  <TextInput id="sched-date" type="datetime-local" required value={remindAt}
                    onChange={(e) => setRemindAt(e.target.value)} />
                </div>
              ) : (
                <div>
                  <label htmlFor="sched-cron" className="text-xs text-slate-300 block mb-1">Cron expression (UTC)</label>
                  <TextInput id="sched-cron" required value={cronExpr}
                    onChange={(e) => setCronExpr(e.target.value)} className="font-mono" />
                </div>
              )}
            </div>
            <div>
              <label htmlFor="sched-action" className="text-xs text-slate-300 block mb-1">
                {mode === 'reminder' ? 'Reminder message' : 'Routine action'}
              </label>
              <TextArea
                id="sched-action"
                rows={2}
                value={action}
                onChange={(e) => setAction(e.target.value)}
                placeholder={mode === 'reminder' ? undefined : 'Generate a daily brief'}
              />
            </div>
            <Button
              type="submit"
              variant="primary"
              className="w-full"
              disabled={saving || !name.trim() || !action.trim()}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{saving ? 'Saving…' : mode === 'reminder' ? 'Create reminder' : 'Create routine'}</span>
            </Button>
          </form>
        </Panel>

        <Panel className="lg:col-span-7">
          <PanelHeader
            title="Schedules"
            action={<StatusToneText tone="healthy">{schedules.length} saved</StatusToneText>}
          />
          <div className="p-4">
            {schedules.length === 0 ? (
              <EmptyState
                title="No reminders or routines"
                description="Create a one-time reminder or a recurring routine."
              />
            ) : (
              <div className="space-y-2.5">
                {schedules.map((sch) => (
                  <div
                    key={sch.id}
                    className="rounded-lg bg-[#0E1315] border border-white/[0.08] p-3.5 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-ivory-warm">{sch.name}</span>
                        <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-mono text-gold-champagne">
                          {sch.cronExpr === '@once' ? 'One-time reminder' : sch.cronExpr}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500 uppercase">
                          {sch.channel === 'desktop' ? 'AYAT Studio' : sch.channel}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">{sch.action}</p>
                      <div className="text-[10px] font-mono text-slate-500 flex items-center gap-1.5">
                        <Clock className="h-3 w-3" />
                        <span>{sch.enabled && sch.nextRunAt
                          ? `Next run ${new Date(sch.nextRunAt).toLocaleString()}`
                          : sch.lastStatus === 'reminder_due' && sch.lastRunAt
                            ? `Reminder due ${new Date(sch.lastRunAt).toLocaleString()}`
                            : 'Disabled'}</span>
                      </div>
                      {sch.lastStatus && sch.cronExpr !== '@once' && (
                        <div>
                          <p className={sch.lastError ? 'text-xs text-rose-300' : 'text-xs text-slate-400'}>
                            Last run {sch.lastStatus.replaceAll('_', ' ')}{sch.lastError ? ` · ${sch.lastError}` : ''}
                          </p>
                          <Button size="sm" variant="secondary" aria-expanded={openReportId === sch.id}
                            onClick={() => setOpenReportId(openReportId === sch.id ? null : sch.id)}>
                            {openReportId === sch.id ? 'Hide last run' : 'View last run'}
                          </Button>
                          {openReportId === sch.id && <ScheduleReport key={sch.lastRunAt} scheduleId={sch.id} />}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void updateSchedule(() => onToggleSchedule(sch.id))}
                        disabled={sch.lastStatus === 'reminder_due'}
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
                        onClick={() => void updateSchedule(() => onDeleteSchedule(sch.id))}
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
          </div>
        </Panel>
      </div>
    </div>
  );
}

// =========================================================================
// 3. MULTI-DISPLAY MANAGEMENT SCREEN (Truthful Host Telemetry Separation)
// =========================================================================
export function MultiDisplayScreen({
  systemMetrics,
  computerDiag,
}: {
  systemMetrics: SystemMetricsSnapshot | null;
  computerDiag: ComputerDiagnosticsPayload | null;
}) {
  const isWindowsHost = Boolean(
    systemMetrics?.windowsDesktopConnected || computerDiag?.computerControl?.windowsHost,
  );

  return (
    <div className="space-y-5">
      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Monitor className="h-4 w-4 text-gold-champagne" />
              <span>Multi-Display Spatial Topology &amp; Routing</span>
            </span>
          }
          subtitle="Assign AYAT Studio HUD, VXE Orb overlay, and cinema playback across physical Windows monitors."
          action={
            <StatusToneText tone={isWindowsHost ? 'healthy' : 'warning'}>
              {isWindowsHost ? 'WINDOWS HOST LIVE' : 'MODE A WINDOWS HOST REQUIRED'}
            </StatusToneText>
          }
        />
        <div className="p-4">
          {!isWindowsHost ? (
            <EmptyState
              icon={<Monitor className="h-7 w-7" />}
              title="No local Windows monitor topology reported in cloud container"
              description={`Gateway currently runs on ${systemMetrics?.platform ?? 'Linux container'}/${systemMetrics?.arch ?? 'x64'}. Run AYAT host natively on Windows (Mode A) to enumerate physical displays via Win32 EnumDisplayMonitors and route HUD windows across screens.`}
            />
          ) : (
            <EmptyState
              icon={<Monitor className="h-7 w-7 text-gold-champagne" />}
              title="Windows host connected"
              description="Run desktop display enumeration tool via Tools & MCP or Desktop Control to inspect connected monitors."
            />
          )}
        </div>
      </Panel>
    </div>
  );
}

// =========================================================================
// 4. AUDIT & EVENT LOGS SCREEN (Live SQLite + WS/SSE + Recharts Volume)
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
    const blob = new Blob(
      [JSON.stringify({ exportedAt: new Date().toISOString(), events: filtered }, null, 2)],
      { type: 'application/json' },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ayat-audit-logs-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <FileText className="h-4 w-4 text-gold-champagne" />
              <span>Canonical Audit &amp; Real-Time Event Log</span>
            </span>
          }
          subtitle="Persisted Python SQLite audit_events combined with live WebSocket & SSE gateway envelopes (secrets automatically redacted)."
          action={
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => void onRefreshAudit()}>
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Reload SQLite Audit</span>
              </Button>
              <Button size="sm" variant="primary" onClick={handleExportJson}>
                <Download className="h-3.5 w-3.5" />
                <span>Export JSON</span>
              </Button>
            </div>
          }
        />
      </Panel>

      <LiveEventActivityChart events={events} />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-3.5 w-3.5 text-slate-500 absolute start-3 top-1/2 -translate-y-1/2" />
          <TextInput
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by event type, correlation ID, or payload..."
            className="ps-9"
          />
        </div>
        <SelectInput
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          aria-label="Filter by event source"
          className="w-auto min-w-[200px]"
        >
          <option value="all">All Sources ({events.length})</option>
          <option value="ayat_runtime">ayat_runtime</option>
          <option value="gateway">gateway</option>
          <option value="voice_pipeline">voice_pipeline</option>
          <option value="provider_router">provider_router</option>
          <option value="permission_engine">permission_engine</option>
          <option value="studio_ui">studio_ui</option>
        </SelectInput>
      </div>

      <Panel className="overflow-hidden">
        <div className="max-h-[520px] overflow-y-auto divide-y divide-white/[0.06]">
          {filtered.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No audit events match your current filter"
                description="Clear the search filter or interact with live runtime endpoints to stream new events."
              />
            </div>
          ) : (
            filtered.map((ev) => (
              <div key={ev.eventId} className="p-3.5 hover:bg-white/[0.02] space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                  <div className="flex items-center gap-2">
                    <span className="text-gold-champagne font-semibold">{ev.type}</span>
                    <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-slate-300">
                      {ev.source}
                    </span>
                    <StatusToneText tone="healthy">LIVE</StatusToneText>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    {new Date(ev.timestamp).toLocaleString()} · {ev.correlationId}
                  </span>
                </div>
                <pre className="text-[11px] font-mono text-slate-400 bg-[#0E1315] rounded p-2 overflow-x-auto">
                  {JSON.stringify(ev.payload)}
                </pre>
              </div>
            ))
          )}
        </div>
      </Panel>
    </div>
  );
}
