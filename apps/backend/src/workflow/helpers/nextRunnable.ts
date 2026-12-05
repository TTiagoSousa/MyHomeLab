import { WorkflowGraph } from '../workflow.types';

/** Os passos a que se chega a partir destes (seguindo todas as ligações). */
function reachableFrom(graph: WorkflowGraph, starts: string[]) {
  const seen = new Set<string>();
  const queue = [...starts];
  while (queue.length) {
    const current = queue.shift()!;
    for (const edge of graph.edges) {
      if (edge.from !== current || seen.has(edge.to)) continue;
      seen.add(edge.to);
      queue.push(edge.to);
    }
  }
  return seen;
}

/**
 * O próximo passo da fila que pode correr. Um passo com vários "pais" espera enquanto
 * algum deles ainda pode correr (está na fila ou chega-se a ele a partir da fila): é a
 * junção — corre uma vez, com o que todos os ramos que correram deram (um "Juntar" em
 * modo "o primeiro" não espera). Se todos os da fila
 * estiverem à espera uns dos outros, corre o primeiro (nunca fica preso).
 */
export function nextRunnable(
  graph: WorkflowGraph,
  pending: string[],
  done: Set<string>,
): string {
  for (const nodeId of pending) {
    const node = graph.nodes.find((item) => item.id === nodeId);
    // O "Juntar" em modo "o primeiro" segue com o primeiro ramo que chegar.
    if (node?.type === 'merge' && node.config.mode === 'first') return nodeId;
    const parents = [
      ...new Set(
        graph.edges
          .filter((edge) => edge.to === nodeId)
          .map((edge) => edge.from),
      ),
    ];
    if (parents.length < 2) return nodeId;
    const others = pending.filter((id) => id !== nodeId);
    const possible = reachableFrom(graph, others);
    const waiting = parents.some(
      (parent) =>
        !done.has(parent) && (others.includes(parent) || possible.has(parent)),
    );
    if (!waiting) return nodeId;
  }
  return pending[0];
}
