import type { Connection, Edge, Node } from '@xyflow/react';
import { useEdgesState, useNodesState } from '@xyflow/react';
import type { ComponentType } from 'react';
import { Play, Plus, Save } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { executeWorkflow, fetchWorkflows, saveWorkflow } from '../lib/ayatClient.ts';
import type { WorkflowDefinition, WorkflowNodeSpec } from '../types/ayat.ts';

// @xyflow/react is heavy (~200 KiB raw + workers): this entire screen is
// route-lazy-loaded in App.tsx, so none of it joins the startup bundle.
const ReactFlowLazy = lazy<ComponentType<any>>(() =>
  import('@xyflow/react').then((m) => ({ default: m.ReactFlow as ComponentType<any> })),
);
const BackgroundLazy = lazy<ComponentType<any>>(() =>
  import('@xyflow/react').then((m) => ({ default: m.Background as ComponentType<any> })),
);
const ControlsLazy = lazy<ComponentType<any>>(() =>
  import('@xyflow/react').then((m) => ({ default: m.Controls as ComponentType<any> })),
);
const MiniMapLazy = lazy<ComponentType<any>>(() =>
  import('@xyflow/react').then((m) => ({ default: m.MiniMap as ComponentType<any> })),
);

function toFlowNodes(specs: WorkflowNodeSpec[]): Node[] {
  return specs.map((n) => ({
    id: n.id,
    position: { x: n.x, y: n.y },
    data: { label: `${n.type.toUpperCase()}: ${n.label}`, nodeType: n.type, rawLabel: n.label },
    style: {
      background: '#0d1518',
      color: '#f5efe6',
      border: '1px solid rgba(197, 164, 109, 0.45)',
      borderRadius: '12px',
      padding: '8px 12px',
      fontSize: '12px',
    },
  }));
}

export function AutomationWorkflowScreen() {
  const [workflows, setWorkflows] = useState<WorkflowDefinition[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [busy, setBusy] = useState(false);

  const loadWorkflow = useCallback(
    (wf: WorkflowDefinition) => {
      setSelectedId(wf.id);
      setNodes(toFlowNodes(wf.nodes || []));
      setEdges(
        (wf.edges || []).map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          animated: true,
          style: { stroke: '#c5a46d' },
        })),
      );
    },
    [setEdges, setNodes],
  );

  useEffect(() => {
    void (async () => {
      const res = await fetchWorkflows();
      if (res.ok && res.workflows.length > 0) {
        setWorkflows(res.workflows);
        loadWorkflow(res.workflows[0]);
      }
    })();
  }, [loadWorkflow]);

  const onConnect = useCallback(
    (connection: Connection) => {
      // addEdge lives in the lazy @xyflow module; pull it in on first connect.
      void import('@xyflow/react').then(({ addEdge }) => {
        setEdges((eds) => addEdge({ ...connection, animated: true, style: { stroke: '#c5a46d' } }, eds));
      });
    },
    [setEdges],
  );

  const addNode = (nodeType: WorkflowNodeSpec['type']) => {
    const id = `n-${Date.now()}`;
    setNodes((prev) => [
      ...prev,
      {
        id,
        position: { x: 160 + (prev.length % 4) * 180, y: 100 + Math.floor(prev.length / 4) * 110 },
        data: { label: `${nodeType.toUpperCase()}: New ${nodeType}`, nodeType, rawLabel: `New ${nodeType}` },
        style: {
          background: '#0d1518',
          color: '#f5efe6',
          border: '1px solid rgba(52, 211, 153, 0.45)',
          borderRadius: '12px',
          padding: '8px 12px',
          fontSize: '12px',
        },
      },
    ]);
  };

  const handleSave = async () => {
    const current = workflows.find((w) => w.id === selectedId);
    if (!current) return;
    setBusy(true);
    setStatusMsg('');
    try {
      const nodeSpecs: WorkflowNodeSpec[] = nodes.map((n) => ({
        id: n.id,
        type: ((n.data as { nodeType?: WorkflowNodeSpec['type'] }).nodeType || 'tool'),
        label: String((n.data as { rawLabel?: string; label?: string }).rawLabel || (n.data as { label?: string }).label || n.id),
        x: Math.round(n.position.x),
        y: Math.round(n.position.y),
      }));
      const edgeSpecs = edges.map((e) => ({ id: e.id, source: e.source, target: e.target }));
      const res = await saveWorkflow({ ...current, nodes: nodeSpecs, edges: edgeSpecs });
      if (res.ok && res.workflows) {
        setWorkflows(res.workflows);
        setStatusMsg('Workflow saved to AYAT runtime.');
      } else {
        setStatusMsg(res.error || 'Save failed.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRun = async () => {
    if (!selectedId) return;
    setBusy(true);
    setStatusMsg('');
    try {
      const res = await executeWorkflow(selectedId);
      setStatusMsg(res.ok ? `Queued execution in AYAT Python worker (${selectedId}).` : res.error || 'Execution failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-editorial font-bold text-ivory-warm">Automation & Workflow Center</h2>
          <p className="text-sm text-[#9aa5b1]">
            Visual node orchestration powered by XYFlow, executed by AYAT&apos;s Python task worker.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(['trigger', 'agent', 'tool', 'condition', 'approval'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => addNode(t)}
              className="inline-flex items-center gap-1 rounded-xl border border-ivory-warm/15 bg-white/[0.04] px-2.5 py-1.5 text-xs text-ivory-warm hover:border-gold-champagne/40"
            >
              <Plus className="h-3 w-3 text-gold-champagne" />
              {t}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl border border-gold-champagne/40 bg-emerald-deep/40 px-3 py-1.5 text-xs font-medium text-ivory-warm hover:bg-emerald-deep/60"
          >
            <Save className="h-3.5 w-3.5" />
            Save
          </button>
          <button
            type="button"
            onClick={() => void handleRun()}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gold-champagne px-3 py-1.5 text-xs font-semibold text-[#0a0d0f] hover:opacity-90"
          >
            <Play className="h-3.5 w-3.5" />
            Run in AYAT
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-gold-champagne/30 bg-emerald-deep/25 px-3 py-2 text-xs text-ivory-warm">
          {statusMsg}
        </div>
      )}

      <div className="h-[520px] w-full rounded-2xl border border-ivory-warm/10 bg-[#080c0e] overflow-hidden">
        <Suspense fallback={<div className="h-[520px] flex items-center justify-center text-xs text-slate-400">Loading graph…</div>}>
          <ReactFlowLazy
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            fitView
          >
            <BackgroundLazy color="#1d2b2e" gap={20} />
            <ControlsLazy />
            <MiniMapLazy nodeColor="#c5a46d" maskColor="rgba(8, 12, 14, 0.75)" />
          </ReactFlowLazy>
        </Suspense>
      </div>
    </div>
  );
}
