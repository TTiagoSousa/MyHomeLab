import { NodeRunner } from './nodeContext';

/**
 * "Juntar": espera pelos ramos que ligam a ele (em modo "all", todos os que ainda podem
 * chegar; em modo "first", o primeiro) e dá o que eles deram juntos — os campos de todos
 * (o último ramo ganha num nome repetido) e, em `inputs`, o de cada ramo pelo id.
 */
export const runMerge: NodeRunner = (context) => {
  const parents = [
    ...new Set(
      context.graph.edges
        .filter((edge) => edge.to === context.node.id)
        .map((edge) => edge.from),
    ),
  ];
  const arrived = parents.filter((id) => context.outputs[id] !== undefined);
  const inputs = Object.fromEntries(
    arrived.map((id) => [id, context.outputs[id]]),
  );
  return Promise.resolve({
    output: {
      ...arrived.reduce<Record<string, unknown>>(
        (merged, id) => ({ ...merged, ...context.outputs[id] }),
        {},
      ),
      inputs,
      arrived,
    },
    summary: `${arrived.length} de ${parents.length} ramos`,
  });
};
