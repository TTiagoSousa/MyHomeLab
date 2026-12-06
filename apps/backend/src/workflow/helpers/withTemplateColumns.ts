/**
 * Troca o `stateKey` dos nós de um modelo (a ligação da coluna, ex.: "study") pela coluna
 * do projeto que a tem agora (`stateId`, com o `projectId` para o editor a mostrar). Sem coluna
 * com essa ligação, o campo fica vazio para ele escolher.
 */
export function withTemplateColumns(
  nodes: Record<string, unknown>[],
  project: { id: string; states: { id: string; key: string | null }[] } | null,
): Record<string, unknown>[] {
  return nodes.map((node) => {
    const config = node.config as Record<string, unknown> | undefined;
    if (!config || typeof config.stateKey !== 'string') return node;
    const { stateKey, ...rest } = config;
    const state = project?.states.find((item) => item.key === stateKey);
    return {
      ...node,
      config: {
        ...rest,
        projectId: project?.id ?? '',
        stateId: state?.id ?? '',
      },
    };
  });
}
