import type { Diagram_Edge, Diagram_Node } from '../../../Hooks/Structure/useStructure';
import type { Structure_Status } from '../../../Hooks/Structure/useStructureStatus';

export type Flow_State = 'up' | 'down' | 'stale' | 'cut';

export const nodeFlowStates = (nodes: Diagram_Node[], edges: Diagram_Edge[], status: Structure_Status | null) => {
  const states = new Map<string, Flow_State>();
  if (!status) return states;
  for (const node of nodes) {
    const own = status.nodes[node.id]?.state;
    if (own) states.set(node.id, own);
  }
  const queue = nodes.filter((node) => states.get(node.id) === 'down').map((node) => node.id);
  while (queue.length) {
    const from = queue.shift() as string;
    for (const edge of edges) {
      if (edge.source !== from) continue;
      const current = states.get(edge.target);
      if (current === 'up' || current === 'down' || current === 'cut') continue;
      states.set(edge.target, 'cut');
      queue.push(edge.target);
    }
  }
  return states;
};

export const edgeFlowState = (edge: Diagram_Edge, states: Map<string, Flow_State>): Flow_State | null => {
  const source = states.get(edge.source);
  const target = states.get(edge.target);
  if (target === 'cut') return 'cut';
  if (target === 'down' || source === 'down') return 'down';
  if (source === 'cut') return 'cut';
  if (target === 'up') return 'up';
  if (target === 'stale' || source === 'stale') return 'stale';
  return null;
};
