/** Troca os "@<ref>" do `docIds` dos nós de um modelo pelos ids dos documentos criados. */
export function withTemplateDocs(
  nodes: Record<string, unknown>[],
  ids: Record<string, string>,
): Record<string, unknown>[] {
  return nodes.map((node) => {
    const config = node.config as Record<string, unknown> | undefined;
    if (!config || !Array.isArray(config.docIds)) return node;
    const docIds = (config.docIds as unknown[]).flatMap((value) => {
      if (typeof value !== 'string') return [];
      if (!value.startsWith('@')) return [value];
      const id = ids[value.slice(1)];
      return id ? [id] : [];
    });
    return { ...node, config: { ...config, docIds } };
  });
}
