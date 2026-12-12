import { ITEM_PORT, WorkflowGraph } from '../workflow.types';
import { TOKEN_FLAGS, TOKEN_SOURCE } from './templateToken';

/** Todos os textos da config de um nó (também dentro de listas e objetos). */
const textsOf = (value: unknown): string[] => {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(textsOf);
  if (typeof value === 'object' && value !== null)
    return Object.values(value).flatMap(textsOf);
  return [];
};

/**
 * Os avisos de um desenho que se pode guardar mas que não vai fazer o que parece: um
 * "Para cada" sem nada na saída "para cada", ou uma ficha "{{passo.campo}}" de um passo
 * que não vem antes deste (fica sempre vazia).
 */
export function graphWarnings(graph: WorkflowGraph): string[] {
  const warnings: string[] = [];
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  for (const node of graph.nodes) {
    if (
      node.type === 'forEach' &&
      !graph.edges.some(
        (edge) => edge.from === node.id && edge.port === ITEM_PORT,
      )
    ) {
      warnings.push(
        `«${node.name}»: nada está ligado à saída "para cada", por isso as voltas não fazem nada.`,
      );
    }
    const upstream = new Set<string>();
    const queue = [node.id];
    while (queue.length) {
      const current = queue.shift()!;
      for (const edge of graph.edges) {
        if (edge.to !== current || upstream.has(edge.from)) continue;
        upstream.add(edge.from);
        queue.push(edge.from);
      }
    }
    const seen = new Set<string>();
    for (const text of textsOf(node.config)) {
      for (const match of text.matchAll(
        new RegExp(TOKEN_SOURCE, TOKEN_FLAGS),
      )) {
        const ref = match[1];
        if (upstream.has(ref) || seen.has(ref)) continue;
        seen.add(ref);
        const target = byId.get(ref);
        warnings.push(
          target
            ? `«${node.name}» usa {{${ref}.${match[2]}}}, mas «${target.name}» não vem antes deste passo: fica vazio.`
            : `«${node.name}» usa {{${ref}.${match[2]}}}, mas não há nenhum passo "${ref}": fica vazio.`,
        );
      }
    }
  }
  return warnings;
}
