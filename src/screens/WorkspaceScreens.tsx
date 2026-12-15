import type { Edge, Node } from '@xyflow/react';
import {
  AlertOctagon,
  AlertTriangle,
  Download,
  Monitor,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Sparkles,
  Square,
  Terminal,
  Wrench,
} from 'lucide-react';
import { useMemo, useState, lazy, Suspense } from 'react';
import { MonacoCodePanel } from '../components/MonacoCodePanel.tsx';
import {
  Button,
  EmptyState,
  Panel,
  PanelHeader,
  SegmentedTabs,
  SelectInput,
  StatusToneText,
  TextInput,
} from '../components/ui/Primitives.tsx';
import { runBoundedInference, searchWeb } from '../lib/ayatClient.ts';
import type {
  ApprovalRequest,
  CanonicalEventEnvelope,
  ComputerDiagnosticsPayload,
  McpServerRecord,
  TaskRecord,
  ToolExecutionHistoryItem,
  WorkerStatusPayload,
} from '../types/ayat.ts';

// --- Lazy heavy-dep wrappers (deferred from startup bundle) ---
const ReactFlowLazy = lazy(() =>
  import('@xyflow/react').then((m) => ({ default: m.ReactFlow })),
);
const BackgroundLazy = lazy(() =>
  import('@xyflow/react').then((m) => ({ default: m.Background })),
);
const ControlsLazy = lazy(() =>
  import('@xyflow/react').then((m) => ({ default: m.Controls })),
);

const AyatTerminalLazy = lazy(() =>
  import('../components/AyatTerminal.tsx').then((m) => ({ default: m.AyatTerminal })),
);

// =========================================================================
// 1. TOOLS & MCP WORKSPACE (Live Python Tools + Monaco Args + History + Probe)
// =========================================================================
export function ToolsMcpScreen({
  runtimeTools = [],
  toolHistory = [],
  mcpServers = [],
  onExecuteRuntimeTool,
  onRefreshToolHistory,
  onConnectMcpServer,
  onProbeMcpServer,
  onDisconnectMcpServer,
}: {
  runtimeTools: { name: string; description: string; riskTier: string; enabled: boolean }[];
  toolHistory: ToolExecutionHistoryItem[];
  mcpServers: McpServerRecord[];
  onExecuteRuntimeTool: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  onRefreshToolHistory: () => Promise<void>;
  onConnectMcpServer: (payload: {
    name: string;
    transport: 'mcp_stdio' | 'mcp_http';
    endpoint: string;
  }) => Promise<void>;
  onProbeMcpServer: (id: string) => Promise<{
    ok: boolean;
    status?: string;
    discoveredTools?: string[];
    error?: string;
  }>;
  onDisconnectMcpServer: (id: string) => Promise<void>;
}) {
  const [query, setQuery] = useState('');
  const [selectedTool, setSelectedTool] = useState<string>('system.health');
  const [argsJson, setArgsJson] = useState<string>('{\n  \n}');
  const [argsError, setArgsError] = useState<string | null>(null);
  const [toolOutput, setToolOutput] = useState<string | null>(null);
  const [runningTool, setRunningTool] = useState<string | null>(null);

  const [mcpName, setMcpName] = useState('');
  const [mcpTransport, setMcpTransport] = useState<'mcp_stdio' | 'mcp_http'>('mcp_stdio');
  const [mcpEndpoint, setMcpEndpoint] = useState('');
  const [probingMcpId, setProbingMcpId] = useState<string | null>(null);
  const [mcpFeedback, setMcpFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return runtimeTools;
    return runtimeTools.filter(
      (t) => t.name.toLowerCase().includes(q) || t.description.toLowerCase().includes(q),
    );
  }, [runtimeTools, query]);

  const selectToolPreset = (toolName: string) => {
    setSelectedTool(toolName);
    if (toolName === 'memory.search') {
      setArgsJson('{\n  "query": "AYAT"\n}');
    } else if (toolName === 'system.health') {
      setArgsJson('{}');
    } else {
      setArgsJson('{}');
    }
    setArgsError(null);
  };

  const handleRunLiveTool = async (nameOverride?: string) => {
    const toolName = nameOverride || selectedTool;
    if (!toolName) return;
    let parsedArgs: Record<string, unknown> = {};
    if (!nameOverride) {
      try {
        parsedArgs = JSON.parse(argsJson.trim() || '{}') as Record<string, unknown>;
        setArgsError(null);
      } catch (err) {
        setArgsError(err instanceof Error ? `Invalid JSON arguments: ${err.message}` : 'Invalid JSON');
        return;
      }
    } else if (toolName === 'memory.search') {
      parsedArgs = { query: 'AYAT' };
    }

    setRunningTool(toolName);
    try {
      const out = await onExecuteRuntimeTool(toolName, parsedArgs);
      setToolOutput(JSON.stringify(out, null, 2));
    } finally {
      setRunningTool(null);
    }
  };

  const handleAddMcp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mcpName.trim() || !mcpEndpoint.trim()) return;
    setMcpFeedback(null);
    await onConnectMcpServer({
      name: mcpName.trim(),
      transport: mcpTransport,
      endpoint: mcpEndpoint.trim(),
    });
    setMcpName('');
    setMcpEndpoint('');
  };

  const handleProbe = async (srv: McpServerRecord) => {
    setProbingMcpId(srv.id);
    setMcpFeedback(null);
    try {
      const res = await onProbeMcpServer(srv.id);
      if (res.ok) {
        setMcpFeedback({
          ok: true,
          text: `MCP "${srv.name}" handshake ${res.status ?? 'ok'}: discovered ${res.discoveredTools?.length ?? 0} tool(s).`,
        });
      } else {
        setMcpFeedback({
          ok: false,
          text: res.error ?? `Probe failed for "${srv.name}" (unlock Owner Vault if 401 protected).`,
        });
      }
    } finally {
      setProbingMcpId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Live Python Runtime Tool Registry */}
      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Terminal className="h-4 w-4 text-gold-champagne" />
              <span>Python Runtime Tool Registry</span>
            </span>
          }
          subtitle="Permission-gated tools executed directly inside the persistent Python daemon and audited to SQLite"
          action={
            <StatusToneText tone="healthy">{runtimeTools.length} LIVE TOOLS</StatusToneText>
          }
        />
        <div className="p-4 space-y-4">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-500 absolute start-3 top-2.5" />
            <TextInput
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter live Python runtime tools..."
              className="ps-9"
            />
          </div>

          {filteredTools.length === 0 ? (
            <EmptyState
              icon={<Wrench className="h-6 w-6" />}
              title="No Python runtime tools match"
              description="Clear the filter or inspect daemon health if runtime tools failed to register."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {filteredTools.map((rt) => {
                const isSelected = selectedTool === rt.name;
                return (
                  <div
                    key={rt.name}
                    className={`rounded-lg p-3 flex flex-col justify-between gap-2.5 border transition-colors ${
                      isSelected
                        ? 'bg-emerald-deep/55 border-gold-champagne/50'
                        : 'bg-[#0E1315] border-white/[0.08] hover:border-white/[0.18]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => selectToolPreset(rt.name)}
                      className="text-start cursor-pointer focus:outline-none focus:ring-1 focus:ring-gold-champagne/60 rounded"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono font-semibold text-gold-champagne">{rt.name}</span>
                        <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-mono text-slate-300 uppercase">
                          {rt.riskTier}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                        {rt.description}
                      </p>
                    </button>
                    {rt.enabled === false ? (
                      <span className="text-[11px] font-mono text-amber-300">
                        Disabled in registry — not executable
                      </span>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={runningTool === rt.name}
                        onClick={() => {
                          selectToolPreset(rt.name);
                          void handleRunLiveTool(rt.name);
                        }}
                      >
                        <Play className="h-3 w-3 text-gold-champagne" />
                        <span>{runningTool === rt.name ? 'Executing...' : 'Quick Execute'}</span>
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Panel>

      {/* Monaco Argument Payload Editor + Live Output */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 space-y-2">
          <MonacoCodePanel
            title={`Tool Payload Inspector · ${selectedTool || 'Select tool'}`}
            subtitle="Edit JSON arguments before executing on Python daemon"
            value={argsJson}
            onChange={(val) => {
              setArgsJson(val);
              setArgsError(null);
            }}
            language="json"
            height={210}
            headerAction={
              <Button
                size="sm"
                variant="primary"
                disabled={!selectedTool || runningTool !== null}
                onClick={() => void handleRunLiveTool()}
              >
                <Play className="h-3 w-3" />
                <span>{runningTool ? 'Running...' : 'Execute Payload'}</span>
              </Button>
            }
          />
          {argsError && (
            <div className="rounded-lg bg-rose-500/10 border border-rose-500/25 px-3 py-2 text-xs font-mono text-rose-200">
              {argsError}
            </div>
          )}
        </div>

        <div className="lg:col-span-6">
          <MonacoCodePanel
            title="Live Tool Execution Result"
            subtitle="Raw verified output returned by POST /api/tools/:id/execute"
            value={toolOutput ?? '// Click Quick Execute or Execute Payload to inspect live runtime output'}
            language="json"
            readOnly
            height={210}
          />
        </div>
      </div>

      {/* SQLite Tool Execution History Audit Table */}
      <Panel>
        <PanelHeader
          title="SQLite Tool Execution History (`GET /api/tools/history`)"
          subtitle="Persisted execution ledger with latency, verification status, and arguments"
          action={
            <Button size="sm" variant="secondary" onClick={() => void onRefreshToolHistory()}>
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Refresh History</span>
            </Button>
          }
        />
        {toolHistory.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title="No tool executions recorded yet"
              description="Execute any live Python runtime tool above to record a verified SQLite execution row."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0E1315] text-[11px] font-mono text-slate-400 border-b border-white/[0.06]">
                <tr>
                  <th className="px-4 py-2.5">Tool</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Verified</th>
                  <th className="px-4 py-2.5">Latency</th>
                  <th className="px-4 py-2.5">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {toolHistory.slice(0, 20).map((row) => (
                  <tr key={row.executionId} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-2 font-mono text-gold-champagne">{row.toolName}</td>
                    <td className="px-4 py-2">
                      <StatusToneText
                        tone={row.status === 'completed' || row.status === 'ok' ? 'healthy' : 'warning'}
                      >
                        {row.status}
                      </StatusToneText>
                    </td>
                    <td className="px-4 py-2 font-mono text-slate-300">
                      {row.verified ? 'verified' : 'unverified'}
                    </td>
                    <td className="px-4 py-2 font-mono text-slate-300 tabular-nums">
                      {row.latencyMs} ms
                    </td>
                    <td className="px-4 py-2 font-mono text-slate-500">
                      {new Date(row.createdAt).toLocaleTimeString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Live SQLite MCP Server Registry */}
      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Server className="h-4 w-4 text-emerald-300" />
              <span>MCP Server Registry (SQLite + Live JSON-RPC Probe)</span>
            </span>
          }
          action={
            <span className="text-[11px] font-mono text-slate-400">
              {mcpServers.length} registered
            </span>
          }
        />
        <div className="p-4 space-y-3">
          <form onSubmit={handleAddMcp} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <TextInput
              value={mcpName}
              onChange={(e) => setMcpName(e.target.value)}
              placeholder="Server name (e.g. Playwright MCP)"
              className="sm:col-span-3"
            />
            <SelectInput
              value={mcpTransport}
              onChange={(e) => setMcpTransport(e.target.value as 'mcp_stdio' | 'mcp_http')}
              className="sm:col-span-2"
            >
              <option value="mcp_stdio">mcp_stdio</option>
              <option value="mcp_http">mcp_http</option>
            </SelectInput>
            <TextInput
              value={mcpEndpoint}
              onChange={(e) => setMcpEndpoint(e.target.value)}
              placeholder="npx @playwright/mcp or https://..."
              className="sm:col-span-5 font-mono"
            />
            <Button type="submit" variant="primary" className="sm:col-span-2">
              <Plus className="h-3.5 w-3.5" />
              <span>Register</span>
            </Button>
          </form>

          {mcpFeedback && (
            <div
              className={`rounded-lg border px-3 py-2 text-xs font-mono ${
                mcpFeedback.ok
                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
                  : 'bg-amber-500/10 border-amber-500/25 text-amber-200'
              }`}
            >
              {mcpFeedback.text}
            </div>
          )}

          {mcpServers.length === 0 ? (
            <EmptyState
              title="No MCP servers registered"
              description="Register an mcp_stdio or mcp_http server above to persist it in SQLite and run JSON-RPC handshake probes."
            />
          ) : (
            <div className="space-y-2">
              {mcpServers.map((srv) => (
                <div
                  key={srv.id}
                  className="rounded-lg bg-[#0E1315] border border-white/[0.06] px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-100">{srv.name}</span>
                    <span className="mx-2 text-slate-600">·</span>
                    <span className="font-mono text-gold-champagne">{srv.transport}</span>
                    <span className="mx-2 text-slate-600">·</span>
                    <span className="font-mono text-slate-400">{srv.endpoint}</span>
                    <div className="text-[11px] text-slate-500 mt-0.5">{srv.lastMessage}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusToneText tone={srv.status === 'connected' ? 'healthy' : 'warning'}>
                      {srv.status}
                    </StatusToneText>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={probingMcpId === srv.id}
                      onClick={() => void handleProbe(srv)}
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${probingMcpId === srv.id ? 'animate-spin' : ''}`}
                      />
                      <span>Probe MCP</span>
                    </Button>
                    {srv.status !== 'disconnected' && (
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => void onDisconnectMcpServer(srv.id)}
                      >
                        Disconnect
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

// =========================================================================
// 2. TASK CENTER & WORKFLOW ORCHESTRATION + XTERM RUNTIME TERMINAL
// =========================================================================
export function TaskCenterScreen({
  tasks,
  workerStatus,
  events,
  onCreateTask,
  onUpdateTaskState,
  onRequestApproval,
}: {
  tasks: TaskRecord[];
  workerStatus: WorkerStatusPayload | null;
  events: CanonicalEventEnvelope[];
  onCreateTask: (payload: {
    title: string;
    objective: string;
    assignedAgent: string;
  }) => Promise<void>;
  onUpdateTaskState: (id: string, state: TaskRecord['state']) => void;
  onRequestApproval: (approvalId?: string) => void;
}) {
  const [tab, setTab] = useState<'workflow' | 'kanban' | 'terminal'>('workflow');
  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [agent, setAgent] = useState('AYAT Orchestrator');
  const [creating, setCreating] = useState(false);

  const worker = workerStatus?.worker;

  const { nodes, edges } = useMemo(() => {
    const baseNodes: Node[] = [
      {
        id: 'intent',
        position: { x: 20, y: 80 },
        data: { label: 'Owner Intent (Voice / Chat)' },
        style: {
          background: '#0E1315',
          color: '#F7F2E7',
          border: '1px solid rgba(197,164,109,0.45)',
          borderRadius: 10,
          fontSize: 11,
          padding: 8,
        },
      },
      {
        id: 'brain',
        position: { x: 225, y: 80 },
        data: { label: 'AYAT Unified Brain' },
        style: {
          background: '#103B36',
          color: '#F7F2E7',
          border: '1px solid rgba(197,164,109,0.75)',
          borderRadius: 10,
          fontSize: 11,
          fontWeight: 600,
          padding: 8,
        },
      },
      {
        id: 'memory',
        position: { x: 225, y: 175 },
        data: { label: 'SQLite FTS5 Memory' },
        style: {
          background: '#0E1315',
          color: '#C5A46D',
          border: '1px solid rgba(16,59,54,0.85)',
          borderRadius: 10,
          fontSize: 11,
          padding: 8,
        },
      },
      {
        id: 'worker',
        position: { x: 435, y: 185 },
        data: {
          label: `TaskWorker [${worker?.running ? 'ACTIVE' : 'IDLE'} · ${worker?.ticks ?? 0}t]`,
        },
        style: {
          background: '#0E1315',
          color: worker?.running ? '#34D399' : '#94A3B8',
          border: `1px solid ${worker?.running ? 'rgba(52,211,153,0.5)' : 'rgba(255,255,255,0.16)'}`,
          borderRadius: 10,
          fontSize: 11,
          padding: 8,
          width: 215,
        },
      },
      {
        id: 'guard',
        position: { x: 695, y: 80 },
        data: { label: 'Permission Gate + Audit SQLite' },
        style: {
          background: '#0E1315',
          color: '#FCD34D',
          border: '1px solid rgba(251,191,36,0.45)',
          borderRadius: 10,
          fontSize: 11,
          padding: 8,
        },
      },
    ];

    const baseEdges: Edge[] = [
      { id: 'e-intent-brain', source: 'intent', target: 'brain', animated: true, style: { stroke: '#C5A46D' } },
      { id: 'e-brain-memory', source: 'brain', target: 'memory', style: { stroke: '#2DD4BF' } },
      { id: 'e-memory-worker', source: 'memory', target: 'worker', style: { stroke: '#34D399' } },
    ];

    const activeTasks = tasks.slice(0, 3);
    if (activeTasks.length === 0) {
      baseNodes.push({
        id: 'task-idle',
        position: { x: 435, y: 80 },
        data: { label: 'Task Queue (Empty)' },
        style: {
          background: '#0E1315',
          color: '#94A3B8',
          border: '1px solid rgba(255,255,255,0.14)',
          borderRadius: 10,
          fontSize: 11,
          padding: 8,
        },
      });
      baseEdges.push(
        { id: 'e-brain-idle', source: 'brain', target: 'task-idle', style: { stroke: '#64748B' } },
        { id: 'e-idle-guard', source: 'task-idle', target: 'guard', style: { stroke: '#64748B' } },
      );
    } else {
      activeTasks.forEach((t, idx) => {
        const nodeId = `task-${t.id}`;
        const y = 16 + idx * 54;
        const activeColor =
          t.state === 'running'
            ? '#34D399'
            : t.state === 'paused'
              ? '#FBBF24'
              : t.state === 'cancelled'
                ? '#F43F5E'
                : '#C5A46D';
        const shortTitle = t.title.length > 26 ? `${t.title.slice(0, 25).trimEnd()}…` : t.title;
        baseNodes.push({
          id: nodeId,
          position: { x: 435, y },
          data: { label: `${shortTitle} [${t.state}]` },
          style: {
            background: '#0E1315',
            color: '#F7F2E7',
            border: `1px solid ${activeColor}`,
            borderRadius: 10,
            fontSize: 11,
            padding: 8,
            width: 215,
          },
        });
        baseEdges.push(
          {
            id: `e-brain-${nodeId}`,
            source: 'brain',
            target: nodeId,
            animated: t.state === 'running',
            style: { stroke: activeColor },
          },
          {
            id: `e-${nodeId}-guard`,
            source: nodeId,
            target: 'guard',
            style: { stroke: activeColor },
          },
        );
      });
    }

    return { nodes: baseNodes, edges: baseEdges };
  }, [tasks, worker]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setCreating(true);
    try {
      await onCreateTask({
        title: title.trim(),
        objective: objective.trim() || 'Autonomous workflow tracked in SQLite',
        assignedAgent: agent,
      });
      setTitle('');
      setObjective('');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs
          value={tab}
          onChange={setTab}
          options={[
            { id: 'workflow', label: 'Workflow & SQLite Tasks' },
            { id: 'kanban', label: 'Task Kanban Board' },
            { id: 'terminal', label: 'Runtime Terminal (xterm.js)' },
          ]}
        />
        <div className="flex items-center gap-3 text-xs font-mono text-slate-400">
          <span>
            Worker:{' '}
            <strong className={worker?.running ? 'text-emerald-300' : 'text-amber-300'}>
              {worker?.running ? 'ACTIVE' : 'IDLE'}
            </strong>
          </span>
          <span>Ticks: {worker?.ticks ?? 0}</span>
          <span>Processed: {worker?.processed ?? 0}</span>
        </div>
      </div>

      {tab === 'terminal' ? (
        <Suspense fallback={<div className="p-4 text-xs font-mono text-slate-400">Loading terminal…</div>}>
          <AyatTerminalLazy events={events} height={420} />
        </Suspense>
      ) : tab === 'kanban' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {(
            [
              {
                key: 'queued',
                title: 'Queued / Planning',
                match: (s: string) => s === 'queued' || s === 'planning',
                accent: 'border-slate-500/30',
              },
              {
                key: 'running',
                title: 'Running',
                match: (s: string) => s === 'running',
                accent: 'border-emerald-500/40',
              },
              {
                key: 'approval',
                title: 'Approval / Paused',
                match: (s: string) => s === 'waiting_permission' || s === 'paused',
                accent: 'border-amber-400/40',
              },
              {
                key: 'done',
                title: 'Completed / Failed',
                match: (s: string) => s === 'completed' || s === 'failed' || s === 'cancelled',
                accent: 'border-gold-champagne/30',
              },
            ] as const
          ).map((col) => {
            const colTasks = tasks.filter((t) => col.match(String(t.state || 'queued')));
            return (
              <Panel key={col.key} className={`p-3.5 border ${col.accent} space-y-3`}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-ivory-warm">{col.title}</span>
                  <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] font-mono text-gold-champagne">
                    {colTasks.length}
                  </span>
                </div>
                <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                  {colTasks.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-slate-500">
                      No tasks in {col.title.toLowerCase()}
                    </div>
                  ) : (
                    colTasks.map((t) => (
                      <div key={t.id} className="rounded-xl border border-white/10 bg-[#0b1012] p-3 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-xs font-medium text-ivory-warm line-clamp-2">{t.title}</div>
                          <span className="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-mono text-slate-300">
                            {t.state}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 line-clamp-2">{t.objective}</div>
                        <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
                          <span>{t.assignedAgent}</span>
                          <span>{t.progress ?? 0}%</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {t.state === 'waiting_permission' && (
                            <Button size="sm" variant="primary" onClick={() => onRequestApproval()}>
                              Review
                            </Button>
                          )}
                          {(t.state === 'queued' || t.state === 'paused') && (
                            <Button size="sm" variant="secondary" onClick={() => onUpdateTaskState(t.id, 'running')}>
                              Run
                            </Button>
                          )}
                          {t.state === 'running' && (
                            <Button size="sm" variant="ghost" onClick={() => onUpdateTaskState(t.id, 'paused')}>
                              Pause
                            </Button>
                          )}
                          {t.state !== 'completed' && t.state !== 'cancelled' && (
                            <Button size="sm" variant="ghost" onClick={() => onUpdateTaskState(t.id, 'cancelled')}>
                              Cancel
                            </Button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </Panel>
            );
          })}
        </div>
      ) : (
        <>
          <Panel className="overflow-hidden">
            <PanelHeader
              title="Visual Agent & Workflow Execution Graph"
              subtitle="Interactive @xyflow/react topology driven by live SQLite tasks & Python PersistentTaskWorker"
              action={<StatusToneText tone="info">XYFLOW LIVE</StatusToneText>}
            />
            <div className="h-[265px] w-full bg-[#0B0F10]">
              <Suspense fallback={<div className="h-[265px] flex items-center justify-center text-xs text-slate-400">Loading graph…</div>}>
                <ReactFlowLazy
                  nodes={nodes}
                  edges={edges}
                  fitView
                >
                  <BackgroundLazy />
                  <ControlsLazy showInteractive={false} />
                </ReactFlowLazy>
              </Suspense>
            </div>
          </Panel>

          <Panel>
            <div className="p-4">
              <form
                onSubmit={handleSubmit}
                className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center"
              >
                <TextInput
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="New task title (persisted to SQLite)..."
                  className="md:col-span-4"
                />
                <TextInput
                  value={objective}
                  onChange={(e) => setObjective(e.target.value)}
                  placeholder="Objective / acceptance goal..."
                  className="md:col-span-4"
                />
                <SelectInput
                  value={agent}
                  onChange={(e) => setAgent(e.target.value)}
                  className="md:col-span-2"
                >
                  <option value="AYAT Orchestrator">AYAT Orchestrator</option>
                  <option value="Research Specialist">Research Specialist</option>
                  <option value="Voice Systems">Voice Systems</option>
                  <option value="Desktop Controller">Desktop Controller</option>
                </SelectInput>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={creating || !title.trim()}
                  className="md:col-span-2"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{creating ? 'Queueing...' : 'Queue Task'}</span>
                </Button>
              </form>
            </div>
          </Panel>

          {tasks.length === 0 ? (
            <EmptyState
              title="No autonomous tasks stored in SQLite yet"
              description="Queue a task above to observe live Python PersistentTaskWorker checkpoints and lifecycle state transitions."
            />
          ) : (
            <div className="space-y-4">
              {tasks.map((task) => (
                <Panel key={task.id} className="p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm font-semibold text-slate-100">{task.title}</h2>
                        <StatusToneText tone="healthy">LIVE SQLITE</StatusToneText>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">{task.objective}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <StatusToneText tone="info">{task.state.replace('_', ' ')}</StatusToneText>
                      {task.state === 'waiting_permission' && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => onRequestApproval(task.requiresApprovalAction)}
                        >
                          Open Approval
                        </Button>
                      )}
                      {task.state === 'running' ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => onUpdateTaskState(task.id, 'paused')}
                        >
                          <Pause className="h-3 w-3" />
                          <span>Pause</span>
                        </Button>
                      ) : (
                        task.state !== 'cancelled' &&
                        task.state !== 'completed' && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => onUpdateTaskState(task.id, 'running')}
                          >
                            <Play className="h-3 w-3" />
                            <span>Resume</span>
                          </Button>
                        )
                      )}
                      {task.state !== 'cancelled' && (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => onUpdateTaskState(task.id, 'cancelled')}
                        >
                          <Square className="h-3 w-3" />
                          <span>Cancel</span>
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-mono text-slate-400">
                      <span>{task.checkpoint}</span>
                      <span className="tabular-nums">{task.progress}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-emerald-deep via-emerald-400 to-gold-champagne"
                        style={{ width: `${task.progress}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] font-mono">
                    <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-2.5 space-y-1 text-slate-400">
                      <div className="text-slate-500 uppercase">Checkpoint Logs</div>
                      {task.logs.map((line, idx) => (
                        <div key={idx}>{line}</div>
                      ))}
                    </div>
                    <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-2.5 space-y-1 text-slate-400">
                      <div className="text-slate-500 uppercase">Artifacts &amp; Ownership</div>
                      <div>Specialist: {task.assignedAgent}</div>
                      <div>
                        Artifacts: {task.artifacts.length > 0 ? task.artifacts.join(', ') : 'None yet'}
                      </div>
                    </div>
                  </div>
                </Panel>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// =========================================================================
// 3. RESEARCH CENTER (Live Multi-Provider Structured Research Briefs)
// =========================================================================
interface LiveResearchBrief {
  id: string;
  objective: string;
  createdAt: string;
  providerName: string;
  model: string;
  latencyMs: number;
  synthesis: string;
}

export function ResearchCenterScreen({
  selectedProviderId,
  onAuditEvent,
}: {
  selectedProviderId?: string;
  onAuditEvent?: (type: string, payload: Record<string, unknown>) => void;
}) {
  const [query, setQuery] = useState('');
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [briefs, setBriefs] = useState<LiveResearchBrief[]>([]);
  const [webQuery, setWebQuery] = useState('');
  const [webResults, setWebResults] = useState<{ ok?: boolean; query?: string; results?: unknown[]; count?: number; error?: string } | null>(null);
  const [webSearching, setWebSearching] = useState(false);

  const handleRunResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const objective = query.trim();
    if (!objective || running) return;
    setRunning(true);
    setErrorMsg(null);
    try {
      const prompt = [
        `Prepare a concise, structured technical research brief for AYAT on: ${objective}.`,
        'Include: (1) Executive Synthesis, (2) Trade-offs & Contradictions to Verify, (3) Recommended Next Engineering Actions.',
      ].join('\n');
      const res = await runBoundedInference({
        prompt,
        task: 'research',
        manualProviderId: selectedProviderId || null,
        language: 'hinglish',
        maxTokens: 700,
      });
      if (res.ok && res.output) {
        const next: LiveResearchBrief = {
          id: `res-${Date.now()}`,
          objective,
          createdAt: new Date().toISOString(),
          providerName: res.providerName ?? res.providerId ?? 'Provider Router',
          model: res.model ?? 'default',
          latencyMs: res.latencyMs ?? 0,
          synthesis: res.output,
        };
        setBriefs((prev) => [next, ...prev]);
        setQuery('');
        onAuditEvent?.('research.brief_generated', {
          provider: next.providerName,
          latencyMs: next.latencyMs,
        });
      } else {
        setErrorMsg(res.error ?? 'No configured cloud research provider responded.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Research request failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleWebSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = webQuery.trim();
    if (!q || webSearching) return;
    setWebSearching(true);
    setErrorMsg(null);
    try {
      const res = await searchWeb({ query: q });
      setWebResults(res);
      if (res.ok) {
        onAuditEvent?.('research.web_search', { query: q, count: res.count ?? 0 });
      } else {
        setErrorMsg(res.error ?? 'Web search returned no results.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Web search request failed.');
    } finally {
      setWebSearching(false);
    }
  };

  const exportMarkdown = (b: LiveResearchBrief) => {
    const md = [
      `# ${b.objective}`,
      `Generated: ${b.createdAt} · Provider: ${b.providerName} (${b.model}, ${b.latencyMs}ms)`,
      '',
      b.synthesis,
    ].join('\n');
    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${b.id}-research-report.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-gold-champagne" />
              <span>Live Research Synthesis Workbench</span>
            </span>
          }
          subtitle="Runs structured synthesis through the live Provider Router (/api/providers/infer, task=research) with failover"
        />
        <div className="p-4 space-y-3">
          <form onSubmit={handleRunResearch} className="flex flex-col sm:flex-row gap-2.5">
            <TextInput
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter research topic (e.g. Compare Silero VAD v5 vs WebRTC VAD on Windows WASAPI)..."
            />
            <Button type="submit" variant="primary" disabled={running || !query.trim()}>
              <Play className="h-3.5 w-3.5" />
              <span>{running ? 'Synthesizing...' : 'Generate Brief'}</span>
            </Button>
          </form>

          {errorMsg && (
            <div className="rounded-lg bg-rose-500/10 border border-rose-500/25 px-3 py-2 text-xs text-rose-200 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>
      </Panel>

      <Panel>
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Search className="h-4 w-4 text-gold-champagne" />
              <span>Live Web Search (POST /api/research/search_web)</span>
            </span>
          }
          subtitle="Run a live web search through the Python daemon research bridge"
        />
        <div className="p-4 space-y-3">
          <form onSubmit={handleWebSearch} className="flex flex-col sm:flex-row gap-2.5">
            <TextInput
              value={webQuery}
              onChange={(e) => setWebQuery(e.target.value)}
              placeholder="Search the live web (e.g. Silero VAD latest release)..."
            />
            <Button type="submit" variant="primary" disabled={webSearching || !webQuery.trim()}>
              <Play className="h-3.5 w-3.5" />
              <span>{webSearching ? 'Searching...' : 'Search Web'}</span>
            </Button>
          </form>

          {webResults && (
            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3 space-y-3">
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
                <span>Query: "{webResults.query ?? ''}"</span>
                <span>{webResults.count ?? 0} result(s)</span>
                <StatusToneText tone={webResults.ok ? 'healthy' : 'warning'}>
                  {webResults.ok ? 'OK' : webResults.error ?? 'EMPTY'}
                </StatusToneText>
              </div>
              {webResults.results ? (
                <div className="space-y-2">
                  {webResults.results.map((r, i) => (
                    <div key={i} className="rounded bg-white/[0.04] p-2 text-xs text-slate-200">
                      {String(r)}
                    </div>
                  ))}
                </div>
              ) : webResults.error ? (
                <div className="rounded bg-rose-500/10 p-2 text-xs text-rose-200">
                  {webResults.error}
                </div>
              ) : (
                <div className="text-xs text-slate-500 italic">No results returned.</div>
              )}
            </div>
          )}
        </div>
      </Panel>

      {briefs.length === 0 ? (
        <EmptyState
          title="No live research briefs generated in this session"
          description="Submit a topic above to run live inference via /api/providers/infer and export verified Markdown reports."
        />
      ) : (
        <div className="space-y-4">
          {briefs.map((b) => (
            <Panel key={b.id} className="p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-[11px] font-mono">
                    <StatusToneText tone="healthy">LIVE SYNTHESIS</StatusToneText>
                    <span className="text-slate-400">
                      {b.providerName} · {b.model} · {b.latencyMs}ms
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-100">{b.objective}</h3>
                </div>
                <Button size="sm" variant="secondary" onClick={() => exportMarkdown(b)}>
                  <Download className="h-3.5 w-3.5 text-gold-champagne" />
                  <span>Export Markdown</span>
                </Button>
              </div>
              <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3.5 text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
                {b.synthesis}
              </div>
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}

// =========================================================================
// 4. DESKTOP CONTROL (Live Computer Control Diagnostics + Emergency Stop/Resume)
// =========================================================================
export function DesktopControlScreen({
  computerDiag,
  computerControlDiagnostics,
  computerControlWindows,
  onTriggerApproval,
  onEmergencyStop,
  onExecuteAction,
  onResumeControl,
  onRefreshDiagnostics,
}: {
  computerDiag: ComputerDiagnosticsPayload | null;
  computerControlDiagnostics?: {
    ok?: boolean;
    computerControl?: {
      platform: string;
      windowsHost: boolean;
      emergencyStopped: boolean;
      libraries?: { pywinauto: boolean; playwright: boolean; pyautogui: boolean };
      status: string;
      historyCount: number;
    } | null;
  } | null;
  computerControlWindows?: {
    ok?: boolean;
    windows?: { id: string; appName: string; title: string; displayId: string; state: string; pid: number }[];
    count?: number;
    error?: string;
  } | null;
  onTriggerApproval: (req: ApprovalRequest) => void;
  onEmergencyStop: () => void;
  onExecuteAction: (payload: {
    actionId: string;
    targetSurface: string;
    operation: string;
    parameters?: Record<string, unknown>;
    approvalToken?: string;
  }) => Promise<{ ok?: boolean; status?: string; error?: string }>;
  onResumeControl: () => Promise<{ ok: boolean; error?: string }>;
  onRefreshDiagnostics: () => Promise<void>;
}) {
  const [resumeMsg, setResumeMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [targetApp, setTargetApp] = useState('Visual Studio Code');
  const [execMsg, setExecMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [actionId, setActionId] = useState('desktop-focus-1');
  const [targetSurface, setTargetSurface] = useState('windows_host');
  const [operation, setOperation] = useState('focus_window');
  const [executing, setExecuting] = useState(false);

  const cc = computerDiag?.computerControl ?? computerControlDiagnostics?.computerControl ?? null;

  const handleResume = async () => {
    setResumeMsg(null);
    const res = await onResumeControl();
    if (res.ok) {
      setResumeMsg({ ok: true, text: 'Computer control emergency stop cleared on backend.' });
      await onRefreshDiagnostics();
    } else {
      setResumeMsg({
        ok: false,
        text: res.error ?? 'Failed to resume control (unlock Owner Vault session if 401 protected).',
      });
    }
  };

  const handleExecute = async () => {
    setExecMsg(null);
    setExecuting(true);
    try {
      const res = await onExecuteAction({
        actionId,
        targetSurface,
        operation,
        parameters: { app: targetApp },
      });
      if (res.ok || res.status === 'approval_required') {
        setExecMsg({
          ok: true,
          text: `Action "${operation}" on "${targetApp}" → ${res.status ?? 'completed'}. Refreshing windows list...`,
        });
        await onRefreshDiagnostics();
      } else {
        setExecMsg({
          ok: false,
          text: res.error ?? `Action "${operation}" failed (status ${res.status ?? 'unknown'}).`,
        });
      }
    } catch (err) {
      setExecMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Execute action failed.',
      });
    } finally {
      setExecuting(false);
    }
  };

  return (
    <div className="space-y-5">
      <Panel className="border-rose-500/25">
        <PanelHeader
          title={
            <span className="inline-flex items-center gap-2">
              <Monitor className="h-4 w-4 text-gold-champagne" />
              <span>Guarded Desktop &amp; OS Automation Diagnostics</span>
            </span>
          }
          subtitle="Live diagnostics from GET /api/computer/diagnostics and GET /api/computer_control/diagnostics. Physical UIA mouse/keyboard execution runs strictly on authenticated Mode A Windows host."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => void onRefreshDiagnostics()}>
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Probe Host</span>
              </Button>
              {cc?.emergencyStopped && (
                <Button size="sm" variant="primary" onClick={() => void handleResume()}>
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Resume Control</span>
                </Button>
              )}
              <Button size="sm" variant="danger" onClick={onEmergencyStop}>
                <AlertOctagon className="h-3.5 w-3.5" />
                <span>Emergency Stop</span>
              </Button>
            </div>
          }
        />

        <div className="p-4 space-y-4">
          {resumeMsg && (
            <div
              className={`rounded-lg border px-3 py-2 text-xs font-mono ${
                resumeMsg.ok
                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
                  : 'bg-amber-500/10 border-amber-500/25 text-amber-200'
              }`}
            >
              {resumeMsg.text}
            </div>
          )}
          {execMsg && (
            <div
              className={`rounded-lg border px-3 py-2 text-xs font-mono ${
                execMsg.ok
                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
                  : 'bg-amber-500/10 border-amber-500/25 text-amber-200'
              }`}
            >
              {execMsg.text}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
              <div className="text-slate-500">Runtime Platform</div>
              <div className="text-sm font-mono text-slate-100 mt-1">{cc?.platform ?? 'probing'}</div>
              <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                Windows Host: {String(cc?.windowsHost ?? false)}
              </div>
            </div>
            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
              <div className="text-slate-500">Safety Gate State</div>
              <div className="mt-1">
                <StatusToneText tone={cc?.emergencyStopped ? 'danger' : 'healthy'}>
                  {cc?.emergencyStopped ? 'EMERGENCY STOPPED' : cc?.status ?? 'READY'}
                </StatusToneText>
              </div>
              <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                Actions logged: {cc?.historyCount ?? 0}
              </div>
            </div>
            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
              <div className="text-slate-500">UIA / PyAutoGUI</div>
              <div className="text-sm font-mono text-slate-100 mt-1">
                pywinauto={String(cc?.libraries?.pywinauto ?? false)}
              </div>
              <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                pyautogui={String(cc?.libraries?.pyautogui ?? false)}
              </div>
            </div>
            <div className="rounded-lg bg-[#0E1315] border border-white/[0.06] p-3">
              <div className="text-slate-500">Browser Engine</div>
              <div className="text-sm font-mono text-slate-100 mt-1">
                playwright={String(cc?.libraries?.playwright ?? false)}
              </div>
              <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                Explicit approval enforced
              </div>
            </div>
          </div>

          {computerControlWindows?.windows?.length && (
            <Panel>
              <PanelHeader
                title="Detected Windows (POST /api/computer_control/list_windows)"
                subtitle="Live enumerated windows on the Windows host, refreshed on every host probe"
              />
              <div className="p-3 space-y-2">
                {computerControlWindows.windows.map((w) => (
                  <div
                    key={w.id}
                    className="rounded-lg bg-[#0E1315] border border-white/[0.06] px-3 py-2 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-100 truncate">{w.title}</div>
                      <div className="text-[10px] text-slate-400 font-mono truncate">
                        {w.appName} · {w.displayId} · pid {w.pid}
                      </div>
                    </div>
                    <StatusToneText
                      tone={w.state === 'focused' ? 'healthy' : w.state === 'minimized' ? 'warning' : 'info'}
                    >
                      {w.state}
                    </StatusToneText>
                  </div>
                ))}
              </div>
            </Panel>
          )}
        </div>
      </Panel>

      <Panel>
        <PanelHeader
          title="Approval-Gated Window Action Dispatcher"
          subtitle="Dispatch a guarded desktop control action through POST /api/computer_control/execute"
        />
        <div className="p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <TextInput
              value={actionId}
              onChange={(e) => setActionId(e.target.value)}
              placeholder="Action ID (e.g. desktop-focus-1)"
              className="font-mono"
            />
            <TextInput
              value={targetSurface}
              onChange={(e) => setTargetSurface(e.target.value)}
              placeholder="targetSurface (e.g. windows_host)"
              className="font-mono"
            />
            <TextInput
              value={operation}
              onChange={(e) => setOperation(e.target.value)}
              placeholder="operation (e.g. focus_window)"
              className="font-mono"
            />
          </div>
          <div className="flex items-center gap-2">
            <TextInput
              value={targetApp}
              onChange={(e) => setTargetApp(e.target.value)}
              placeholder="Target app / window name (passed as parameter)..."
              className="flex-1"
            />
            <Button
              variant="secondary"
              disabled={executing || !targetApp.trim() || Boolean(cc?.emergencyStopped)}
              onClick={handleExecute}
            >
              <Play className="h-3 w-3 text-gold-champagne" />
              <span>{executing ? 'Executing...' : 'Execute Action'}</span>
            </Button>
          </div>
          <p className="text-[10px] text-slate-500 mt-1">
            Actions are gated behind explicit owner approval and route through the live Python daemon via
            POST /api/computer_control/execute.
          </p>
        </div>
      </Panel>

      <Panel>
        <PanelHeader
          title="Manual Approval Request"
          subtitle="Queue an explicit approval modal before dispatching any desktop control action"
        />
        <div className="p-4 flex flex-col sm:flex-row gap-2.5 items-center">
          <TextInput
            value={targetApp}
            onChange={(e) => setTargetApp(e.target.value)}
            placeholder="Target window or application name..."
            className="flex-1"
          />
          <Button
            variant="secondary"
            disabled={!targetApp.trim() || Boolean(cc?.emergencyStopped)}
            onClick={() =>
              onTriggerApproval({
                id: `apr-desk-${Date.now()}`,
                actionType: 'desktop_control',
                title: `Focus Window: ${targetApp.trim()}`,
                description: `Request Mode A local Windows host to locate and focus "${targetApp.trim()}" after verification.`,
                target: targetApp.trim(),
                riskTier: 'external',
                requestedBy: 'Desktop Control Center',
                requestedAt: new Date().toISOString(),
                status: 'pending',
              })
            }
          >
            Queue Approval Request
          </Button>
        </div>
      </Panel>
    </div>
  );
}
