import '@xyflow/react/dist/style.css';
import { Background, Controls, ReactFlow, type Edge, type Node } from '@xyflow/react';

export default function TaskWorkflowGraph({ nodes, edges }: { nodes: Node[]; edges: Edge[] }) {
  return (
    <ReactFlow nodes={nodes} edges={edges} fitView>
      <Background color="#1D2B29" gap={18} />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}
