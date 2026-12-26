import { PrismaService } from 'src/prisma/prisma.service';
import { ProjectKind } from 'src/generated/prisma/client/client';
import { UPDATE_STATES } from 'src/board/helpers/defaultStates';

/** As ligações de coluna (`stateKey`) que os nós de um modelo pedem. */
export function templateColumnKeys(nodes: Record<string, unknown>[]): string[] {
  const keys = nodes
    .map(
      (node) => (node.config as Record<string, unknown> | undefined)?.stateKey,
    )
    .filter((key): key is string => typeof key === 'string' && key !== '');
  return [...new Set(keys)];
}

/**
 * As colunas que um modelo usa e que o projeto das atualizações já não tem (apagadas, ou
 * de um projeto antigo): criam-se outra vez, com o nome e a cor de origem, no fim da
 * divisão (fase) a que pertencem. Só no projeto das atualizações; os outros ficam como estão.
 */
export async function ensureTemplateColumns(
  prisma: PrismaService,
  projectId: string,
  keys: string[],
) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      kind: true,
      states: {
        select: { id: true, key: true, phase: true, position: true },
        orderBy: { position: 'asc' },
      },
    },
  });
  if (!project || project.kind !== ProjectKind.UPDATES) return;
  const states = [...project.states];
  for (const key of keys) {
    if (states.some((state) => state.key === key)) continue;
    const seed = UPDATE_STATES.find((state) => state.key === key);
    if (!seed) continue;
    const samePhase = states.filter((state) => state.phase === seed.phase);
    const position = samePhase.length
      ? Math.max(...samePhase.map((state) => state.position)) + 1
      : states.length
        ? Math.max(...states.map((state) => state.position)) + 1
        : 0;
    await prisma.boardState.updateMany({
      where: { projectId, position: { gte: position } },
      data: { position: { increment: 1 } },
    });
    for (const state of states) {
      if (state.position >= position) state.position += 1;
    }
    const created = await prisma.boardState.create({
      data: {
        projectId,
        name: seed.name,
        group: seed.group,
        color: seed.color,
        key: seed.key,
        phase: seed.phase ?? null,
        position,
      },
      select: { id: true, key: true, phase: true, position: true },
    });
    states.push(created);
  }
}
