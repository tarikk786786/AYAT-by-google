import '@xyflow/react/dist/style.css';
import { Background, Controls, ReactFlow, type Edge, type Node } from '@xyflow/react';
import {
  AlertOctagon,
  AlertTriangle,
  Download,
  ExternalLink,
  Monitor,
  Pause,
  Play,
  Plus,
  Search,
  Server,
  Square,
  Terminal,
  Wrench,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  ApprovalRequest,
  DesktopWindowItem,
  McpServerRecord,
  ResearchSession,
  TaskRecord,
  ToolManifest,
} from '../types/ayat.ts';

export function ToolsMcpScreen({
  tools,
  runtimeTools = [],
  mcpServers = [],
  onToggleTool,
  onExecuteRuntimeTool,
  onConnectMcpServer,
  onDisconnectMcpServer,
  sampleDataEnabled,
}: {
  tools: ToolManifest[];
  runtimeTools?: { name: string; description: string; riskTier: string; enabled: boolean }[];
  mcpServers?: McpServerRecord[];
  onToggleTool: (id: string) => void;
  onExecuteRuntimeTool?: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  onConnectMcpServer?: (payload: {
    name: string;
    transport: 'mcp_stdio' | 'mcp_http';
    endpoint: string;
  }) => Promise<void>;
  onDisconnectMcpServer?: (id: string) => Promise<void>;
  sampleDataEnabled: boolean;
}) {
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<string>('All');
  const [toolOutput, setToolOutput] = useState<string | null>(null);
  const [runningTool, setRunningTool] = useState<string | null>(null);
  const [mcpName, setMcpName] = useState('');
  const [mcpTransport, setMcpTransport] = useState<'mcp_stdio' | 'mcp_http'>('mcp_stdio');
  const [mcpEndpoint, setMcpEndpoint] = useState('');
  const categories = ['All', 'Core', 'Voice', 'Research', 'Desktop', 'MCP', 'Connector'];

  const filtered = tools.filter((t) => {
    if (cat !== 'All' && t.category !== cat) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return t.name.toLowerCase().includes(q) || t.description.toLowerCase().includes(q);
  });

  const handleRunLiveTool = async (name: string) => {
    if (!onExecuteRuntimeTool) return;
    setRunningTool(name);
    try {
      const args = name === 'memory.search' ? { query: 'AYAT' } : {};
      const out = await onExecuteRuntimeTool(name, args);
      setToolOutput(JSON.stringify(out, null, 2));
    } finally {
      setRunningTool(null);
    }
  };

  const handleAddMcp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onConnectMcpServer || !mcpName.trim() || !mcpEndpoint.trim()) return;
    await onConnectMcpServer({
      name: mcpName.trim(),
      transport: mcpTransport,
      endpoint: mcpEndpoint.trim(),
    });
    setMcpName('');
    setMcpEndpoint('');
  };

  return (
    <div className="space-y-5">
      {/* Live Python Runtime Tool Registry */}
      <section className="rounded-xl bg-[#141923] border border-cyan-400/25 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Terminal className="h-4 w-4 text-cyan-400" />
            <span>Live Python Runtime Tools (Permission-Gated &amp; SQLite Audited)</span>
          </div>
          <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-mono text-emerald-300">
            {runtimeTools.length} LIVE TOOLS
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {runtimeTools.map((rt) => (
            <div
              key={rt.name}
              className="rounded-lg bg-[#0E1117] border border-white/[0.08] p-3 flex flex-col justify-between gap-2.5"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono font-semibold text-cyan-300">{rt.name}</span>
                  <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-mono text-slate-300 uppercase">
                    {rt.riskTier}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">{rt.description}</p>
              </div>
              <button
                type="button"
                disabled={runningTool === rt.name}
                onClick={() => void handleRunLiveTool(rt.name)}
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 px-2.5 py-1.5 text-xs font-medium cursor-pointer"
              >
                <Play className="h-3 w-3" />
                <span>{runningTool === rt.name ? 'Executing...' : 'Execute Live'}</span>
              </button>
            </div>
          ))}
        </div>

        {toolOutput && (
          <pre className="rounded-lg bg-[#090B10] border border-white/[0.08] p-3 text-[11px] font-mono text-emerald-300 overflow-x-auto max-h-48">
            {toolOutput}
          </pre>
        )}
      </section>

      {/* Live SQLite MCP Server Registry */}
      <section className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Server className="h-4 w-4 text-violet-400" />
            <span>MCP Server Registry (SQLite Persisted)</span>
          </h3>
          <span className="text-[11px] font-mono text-slate-400">
            {mcpServers.length} registered
          </span>
        </div>

        <form onSubmit={handleAddMcp} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <input
            type="text"
            value={mcpName}
            onChange={(e) => setMcpName(e.target.value)}
            placeholder="Server name (e.g. Playwright MCP)"
            className="sm:col-span-3 rounded-md bg-[#0E1117] border border-white/[0.1] px-2.5 py-1.5 text-xs text-slate-100"
          />
          <select
            value={mcpTransport}
            onChange={(e) => setMcpTransport(e.target.value as 'mcp_stdio' | 'mcp_http')}
            className="sm:col-span-2 rounded-md bg-[#0E1117] border border-white/[0.1] px-2.5 py-1.5 text-xs text-slate-100"
          >
            <option value="mcp_stdio">mcp_stdio</option>
            <option value="mcp_http">mcp_http</option>
          </select>
          <input
            type="text"
            value={mcpEndpoint}
            onChange={(e) => setMcpEndpoint(e.target.value)}
            placeholder="npx @playwright/mcp or https://..."
            className="sm:col-span-5 rounded-md bg-[#0E1117] border border-white/[0.1] px-2.5 py-1.5 text-xs font-mono text-slate-100"
          />
          <button
            type="submit"
            className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-md bg-violet-500/20 hover:bg-violet-500/30 text-violet-200 px-3 py-1.5 text-xs font-medium cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Register</span>
          </button>
        </form>

        {mcpServers.length > 0 && (
          <div className="space-y-2">
            {mcpServers.map((srv) => (
              <div
                key={srv.id}
                className="rounded-lg bg-[#0E1117] border border-white/[0.06] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-slate-100">{srv.name}</span>
                  <span className="mx-2 text-slate-600">·</span>
                  <span className="font-mono text-cyan-300">{srv.transport}</span>
                  <span className="mx-2 text-slate-600">·</span>
                  <span className="font-mono text-slate-400">{srv.endpoint}</span>
                  <div className="text-[11px] text-slate-500 mt-0.5">{srv.lastMessage}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-white/[0.06] px-2 py-0.5 text-[10px] font-mono uppercase text-slate-300">
                    {srv.status}
                  </span>
                  {srv.status !== 'disconnected' && onDisconnectMcpServer && (
                    <button
                      type="button"
                      onClick={() => void onDisconnectMcpServer(srv.id)}
                      className="rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 px-2 py-0.5 text-[11px] cursor-pointer"
                    >
                      Disconnect
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Catalog Filter */}
      <div className="rounded-xl bg-[#141923] border border-white/[0.08] p-3.5 flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tools, MCP servers, or connectors..."
            className="w-full rounded-md bg-[#0E1117] border border-white/[0.1] pl-9 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCat(c)}
              className={`rounded-md px-2.5 py-1.5 text-xs cursor-pointer ${
                cat === c
                  ? 'bg-cyan-500/20 text-cyan-200'
                  : 'bg-[#0E1117] text-slate-400 hover:text-slate-200'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl bg-[#141923] border border-white/[0.08] p-8 text-center text-xs text-slate-400">
          {sampleDataEnabled
            ? 'No catalog tools match your filter.'
            : 'Enable SAMPLE preview to inspect additional Windows Mode A tool manifests, or use the Live Python Runtime Tools above.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filtered.map((tool) => (
            <div
              key={tool.id}
              className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Wrench className="h-4 w-4 text-cyan-400 shrink-0" />
                    <span className="text-sm font-mono font-medium text-slate-100 truncate">
                      {tool.name}
                    </span>
                  </div>
                  {tool.isSample && (
                    <span className="rounded px-1.5 py-0.5 text-[10px] font-mono bg-amber-500/15 text-amber-300">
                      SAMPLE
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">{tool.description}</p>
                <div className="text-[11px] font-mono text-slate-500">
                  {tool.protocol} · v{tool.version} · {tool.license} · {tool.compatibility} · tier:{' '}
                  <span className="text-slate-300">{tool.permissionTier}</span>
                </div>
                {tool.lastLog && (
                  <div className="rounded bg-[#0E1117] border border-white/[0.06] px-2.5 py-1.5 text-[11px] font-mono text-slate-400">
                    {tool.lastLog}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] font-mono text-slate-500 uppercase">
                  {tool.installState.replace(/_/g, ' ')}
                </span>
                <button
                  type="button"
                  onClick={() => onToggleTool(tool.id)}
                  className={`rounded-md px-3 py-1 text-xs font-medium cursor-pointer ${
                    tool.enabled
                      ? 'bg-cyan-500/15 text-cyan-200 ring-1 ring-cyan-400/30'
                      : 'bg-white/[0.05] text-slate-400'
                  }`}
                >
                  {tool.enabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function TaskCenterScreen({
  tasks,
  onCreateTask,
  onUpdateTaskState,
  onRequestApproval,
}: {
  tasks: TaskRecord[];
  onCreateTask?: (payload: { title: string; objective: string; assignedAgent: string }) => Promise<void>;
  onUpdateTaskState: (id: string, state: TaskRecord['state']) => void;
  onRequestApproval: (approvalId?: string) => void;
}) {
  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [agent, setAgent] = useState('AYAT Orchestrator');
  const [creating, setCreating] = useState(false);

  const { nodes, edges } = useMemo(() => {
    const baseNodes: Node[] = [
      {
        id: 'intent',
        position: { x: 20, y: 80 },
        data: { label: 'Owner Intent (Voice / Chat)' },
        style: {
          background: '#0E1117',
          color: '#E6ECF5',
          border: '1px solid rgba(34,211,238,0.45)',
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
          background: '#141923',
          color: '#67E8F9',
          border: '1px solid rgba(34,211,238,0.6)',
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
          background: '#0E1117',
          color: '#C4B5FD',
          border: '1px solid rgba(167,139,250,0.45)',
          borderRadius: 10,
          fontSize: 11,
          padding: 8,
        },
      },
      {
        id: 'guard',
        position: { x: 695, y: 80 },
        data: { label: 'Permission Gate + Audit SQLite' },
        style: {
          background: '#0E1117',
          color: '#FCD34D',
          border: '1px solid rgba(251,191,36,0.45)',
          borderRadius: 10,
          fontSize: 11,
          padding: 8,
        },
      },
    ];

    const baseEdges: Edge[] = [
      { id: 'e-intent-brain', source: 'intent', target: 'brain', animated: true, style: { stroke: '#22D3EE' } },
      { id: 'e-brain-memory', source: 'brain', target: 'memory', style: { stroke: '#A78BFA' } },
    ];

    const activeTasks = tasks.slice(0, 3);
    if (activeTasks.length === 0) {
      baseNodes.push({
        id: 'task-idle',
        position: { x: 435, y: 80 },
        data: { label: 'Task Queue (Idle)' },
        style: {
          background: '#0E1117',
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
        const y = 20 + idx * 72;
        const activeColor =
          t.state === 'running'
            ? '#34D399'
            : t.state === 'paused'
              ? '#FBBF24'
              : t.state === 'cancelled'
                ? '#F43F5E'
                : '#38BDF8';
        const shortTitle =
          t.title.length > 26 ? `${t.title.slice(0, 25).trimEnd()}…` : t.title;
        baseNodes.push({
          id: nodeId,
          position: { x: 435, y },
          data: { label: `${shortTitle} [${t.state}]` },
          style: {
            background: '#0E1117',
            color: '#E6ECF5',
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
  }, [tasks]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateTask || !title.trim()) return;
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
      {/* Interactive Visual Agent & Workflow Node Graph (@xyflow/react) */}
      <section className="rounded-xl bg-[#141923] border border-white/[0.08] overflow-hidden">
        <div className="px-4 py-3 border-b border-white/[0.08] bg-[#0E1117] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Visual Agent &amp; Workflow Execution Graph
            </h2>
            <p className="text-[11px] text-slate-400">
              Interactive node topology reflecting live SQLite task states and permission boundaries.
            </p>
          </div>
          <span className="rounded bg-cyan-500/15 px-2 py-0.5 text-[10px] font-mono text-cyan-300">
            XYFLOW LIVE
          </span>
        </div>
        <div className="h-[260px] w-full bg-[#090B10]">
          <ReactFlow nodes={nodes} edges={edges} fitView>
            <Background color="#1E293B" gap={18} />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
      </section>

      {/* Create New Live SQLite Task */}
      {onCreateTask && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center"
        >
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="New task title (persisted to SQLite)..."
            className="md:col-span-4 rounded-md bg-[#0E1117] border border-white/[0.1] px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
          />
          <input
            type="text"
            value={objective}
            onChange={(e) => setObjective(e.target.value)}
            placeholder="Objective / acceptance goal..."
            className="md:col-span-4 rounded-md bg-[#0E1117] border border-white/[0.1] px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
          />
          <select
            value={agent}
            onChange={(e) => setAgent(e.target.value)}
            className="md:col-span-2 rounded-md bg-[#0E1117] border border-white/[0.1] px-2.5 py-2 text-xs text-slate-100"
          >
            <option value="AYAT Orchestrator">AYAT Orchestrator</option>
            <option value="Research Specialist">Research Specialist</option>
            <option value="Voice Systems">Voice Systems</option>
            <option value="Desktop Controller">Desktop Controller</option>
          </select>
          <button
            type="submit"
            disabled={creating || !title.trim()}
            className="md:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-md bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-[#090B10] px-3 py-2 text-xs font-semibold cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{creating ? 'Queueing...' : 'Queue Task'}</span>
          </button>
        </form>
      )}

      {tasks.length === 0 ? (
        <div className="rounded-xl bg-[#141923] border border-white/[0.08] p-8 text-center text-xs text-slate-400">
          No autonomous tasks stored in SQLite yet. Create one above to test real checkpoint &amp; lifecycle persistence.
        </div>
      ) : (
        <div className="space-y-4">
          {tasks.map((task) => (
            <div
              key={task.id}
              className="rounded-xl bg-[#141923] border border-white/[0.08] p-4 space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-slate-100">{task.title}</h2>
                    {task.isSample ? (
                      <span className="rounded px-1.5 py-0.5 text-[10px] font-mono bg-amber-500/15 text-amber-300">
                        SAMPLE
                      </span>
                    ) : (
                      <span className="rounded px-1.5 py-0.5 text-[10px] font-mono bg-emerald-500/15 text-emerald-300">
                        LIVE SQLITE
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">{task.objective}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="rounded px-2 py-0.5 text-[11px] font-mono uppercase bg-cyan-500/15 text-cyan-200">
                    {task.state.replace('_', ' ')}
                  </span>
                  {task.state === 'waiting_permission' && (
                    <button
                      type="button"
                      onClick={() => onRequestApproval(task.requiresApprovalAction)}
                      className="rounded-md bg-amber-500/20 text-amber-200 px-2.5 py-1 text-xs cursor-pointer"
                    >
                      Open Approval
                    </button>
                  )}
                  {task.state === 'running' ? (
                    <button
                      type="button"
                      onClick={() => onUpdateTaskState(task.id, 'paused')}
                      className="inline-flex items-center gap-1 rounded-md bg-white/[0.07] px-2.5 py-1 text-xs text-slate-200 cursor-pointer"
                    >
                      <Pause className="h-3 w-3" />
                      Pause
                    </button>
                  ) : (
                    task.state !== 'cancelled' &&
                    task.state !== 'completed' && (
                      <button
                        type="button"
                        onClick={() => onUpdateTaskState(task.id, 'running')}
                        className="inline-flex items-center gap-1 rounded-md bg-white/[0.07] px-2.5 py-1 text-xs text-slate-200 cursor-pointer"
                      >
                        <Play className="h-3 w-3" />
                        Resume
                      </button>
                    )
                  )}
                  {task.state !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => onUpdateTaskState(task.id, 'cancelled')}
                      className="inline-flex items-center gap-1 rounded-md bg-rose-500/15 text-rose-200 px-2.5 py-1 text-xs cursor-pointer"
                    >
                      <Square className="h-3 w-3" />
                      Cancel
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-mono text-slate-400">
                  <span>{task.checkpoint}</span>
                  <span className="tabular-nums">{task.progress}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                  <div className="h-full bg-cyan-400" style={{ width: `${task.progress}%` }} />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] font-mono">
                <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-2.5 space-y-1 text-slate-400">
                  <div className="text-slate-500 uppercase">Checkpoint Logs</div>
                  {task.logs.map((line, idx) => (
                    <div key={idx}>{line}</div>
                  ))}
                </div>
                <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-2.5 space-y-1 text-slate-400">
                  <div className="text-slate-500 uppercase">Artifacts &amp; Ownership</div>
                  <div>Specialist: {task.assignedAgent}</div>
                  <div>Artifacts: {task.artifacts.length > 0 ? task.artifacts.join(', ') : 'None yet'}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ResearchCenterScreen({ sessions }: { sessions: ResearchSession[] }) {
  if (sessions.length === 0) {
    return (
      <div className="rounded-xl bg-[#141923] border border-white/[0.08] p-8 text-center text-xs text-slate-400">
        No research briefs loaded in disconnected mode. Enable SAMPLE preview to inspect source
        credibility, quotations, and contradiction detection.
      </div>
    );
  }

  const exportMarkdown = (s: ResearchSession) => {
    const md = [
      `# ${s.objective}`,
      `Date: ${s.createdAt}`,
      '',
      '## Synthesis',
      s.synthesis,
      '',
      '## Contradictions',
      ...s.contradictions.map((c) => `- ${c}`),
      '',
      '## Sources',
      ...s.sources.map((src) => `- **${src.title}** (${src.domain}, ${src.publishedDate}, credibility: ${src.credibility}): "${src.quotation}"`),
    ].join('\n');
    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${s.id}-research-report.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {sessions.map((s) => (
        <article
          key={s.id}
          className="rounded-xl bg-[#141923] border border-white/[0.08] p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                {s.isSample && (
                  <span className="rounded px-1.5 py-0.5 text-[10px] font-mono bg-amber-500/15 text-amber-300">
                    SAMPLE BRIEF
                  </span>
                )}
                <span className="text-[11px] font-mono text-cyan-300 uppercase">
                  {s.status.replace('_', ' ')}
                </span>
              </div>
              <h2 className="text-base font-semibold text-slate-100">{s.objective}</h2>
            </div>
            <button
              type="button"
              onClick={() => exportMarkdown(s)}
              className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.07] hover:bg-white/[0.12] px-3 py-1.5 text-xs text-slate-100 cursor-pointer shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-cyan-400" />
              <span>Export Markdown</span>
            </button>
          </div>

          <div className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3.5 text-xs text-slate-200 leading-relaxed">
            <div className="text-[11px] font-mono uppercase text-slate-500 mb-1">Synthesis</div>
            {s.synthesis}
          </div>

          {s.contradictions.length > 0 && (
            <div className="rounded-lg bg-amber-500/10 border border-amber-400/25 p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
                <AlertTriangle className="h-4 w-4 text-amber-300" />
                <span>Contradiction / Trade-Off Detected</span>
              </div>
              {s.contradictions.map((c, idx) => (
                <p key={idx} className="text-xs text-amber-100/90 leading-relaxed">
                  {c}
                </p>
              ))}
            </div>
          )}

          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-200">Evidence &amp; Quotations</div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {s.sources.map((src) => (
                <div
                  key={src.id}
                  className="rounded-lg bg-[#0E1117] border border-white/[0.06] p-3 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="text-cyan-300 uppercase">Credibility: {src.credibility}</span>
                    <span className="text-slate-500">{src.publishedDate}</span>
                  </div>
                  <div className="font-medium text-slate-100">{src.title}</div>
                  <div className="text-[11px] font-mono text-slate-500 flex items-center gap-1 truncate">
                    <ExternalLink className="h-3 w-3 shrink-0" />
                    <span className="truncate">{src.domain}</span>
                  </div>
                  <blockquote className="text-slate-400 italic leading-relaxed pt-1">
                    &ldquo;{src.quotation}&rdquo;
                  </blockquote>
                </div>
              ))}
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

export function DesktopControlScreen({
  windows,
  onTriggerApproval,
  onEmergencyStop,
}: {
  windows: DesktopWindowItem[];
  onTriggerApproval: (req: ApprovalRequest) => void;
  onEmergencyStop: () => void;
}) {
  return (
    <div className="space-y-5">
      <div className="rounded-xl bg-[#141923] border border-rose-500/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="text-xs font-mono uppercase text-rose-300">
            Guarded Desktop Automation · Mode A Local Windows Host Only
          </div>
          <p className="text-xs text-slate-300">
            All window focus, app launch, and UIA desktop actions execute exclusively on your
            authenticated local Windows host. Cloud preview never executes OS commands.
          </p>
        </div>
        <button
          type="button"
          onClick={onEmergencyStop}
          className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 ring-1 ring-rose-400/40 px-4 py-2 text-xs font-semibold cursor-pointer"
        >
          <AlertOctagon className="h-4 w-4" />
          <span>Emergency Stop</span>
        </button>
      </div>

      {windows.length === 0 ? (
        <div className="rounded-xl bg-[#141923] border border-white/[0.08] p-8 text-center text-xs text-slate-400">
          No open desktop windows reported (AYAT host disconnected).
        </div>
      ) : (
        <div className="rounded-xl bg-[#141923] border border-white/[0.08] overflow-hidden">
          <div className="px-4 py-3 border-b border-white/[0.08] bg-[#0E1117] flex items-center justify-between text-xs">
            <span className="font-medium text-slate-200 flex items-center gap-2">
              <Monitor className="h-4 w-4 text-cyan-400" />
              <span>Detected Windows &amp; Monitor Layout</span>
            </span>
            <span className="font-mono text-amber-300 text-[11px]">SAMPLE LAYOUT</span>
          </div>
          <div className="divide-y divide-white/[0.06]">
            {windows.map((win) => (
              <div
                key={win.id}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="font-medium text-slate-100 truncate">{win.appName}</div>
                  <div className="text-slate-400 truncate font-mono text-[11px]">
                    {win.title} · {win.displayId} · PID {win.pid} · {win.state}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {(['Focus', 'Snap Left', 'Move Display 2'] as const).map((action) => (
                    <button
                      key={action}
                      type="button"
                      onClick={() =>
                        onTriggerApproval({
                          id: `apr-desk-${win.id}-${Date.now()}`,
                          actionType: 'desktop_control',
                          title: `${action}: ${win.appName}`,
                          description: `Request AYAT host to ${action.toLowerCase()} window "${win.title}" (PID ${win.pid}).`,
                          target: `${win.displayId} · ${win.appName}`,
                          riskTier: 'external',
                          requestedBy: 'Desktop Control Center',
                          requestedAt: new Date().toISOString(),
                          status: 'pending',
                          isSample: win.isSample,
                        })
                      }
                      className="rounded-md bg-white/[0.06] hover:bg-white/[0.12] px-2.5 py-1 text-[11px] text-slate-200 cursor-pointer"
                    >
                      {action}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
