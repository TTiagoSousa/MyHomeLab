import { DocLinkType } from 'src/generated/prisma/client/client';
import { PrismaService } from 'src/prisma/prisma.service';

interface LinkLike {
  type: DocLinkType;
  targetId: string;
}

const ids = <T extends LinkLike>(links: T[], type: DocLinkType) => [
  ...new Set(
    links.filter((link) => link.type === type).map((link) => link.targetId),
  ),
];

/**
 * Só as ligações a coisas do próprio utilizador: um id de outra pessoa (servidor,
 * app, documento, tarefa…) fica de fora. A máquina (GUEST) vale pelo servidor do
 * id ("<servidor>:<vmid>").
 */
export async function ownedDocLinks<T extends LinkLike>(
  prisma: PrismaService,
  userId: string,
  links: T[],
): Promise<T[]> {
  if (!links.length) return links;
  const guestServers = ids(links, DocLinkType.GUEST).map(
    (targetId) => targetId.split(':')[0],
  );
  const [
    servers,
    accounts,
    monitors,
    agents,
    docs,
    projects,
    tasks,
    schedules,
  ] = await Promise.all([
    prisma.serverConnection.findMany({
      where: {
        userId,
        id: { in: [...ids(links, DocLinkType.SERVER), ...guestServers] },
      },
      select: { id: true },
    }),
    prisma.connectedAccount.findMany({
      where: { userId, id: { in: ids(links, DocLinkType.APP) } },
      select: { id: true },
    }),
    prisma.serviceMonitor.findMany({
      where: { userId, id: { in: ids(links, DocLinkType.MONITOR) } },
      select: { id: true },
    }),
    prisma.agent.findMany({
      where: { userId, key: { in: ids(links, DocLinkType.AGENT) } },
      select: { key: true },
    }),
    prisma.doc.findMany({
      where: { userId, id: { in: ids(links, DocLinkType.DOC) } },
      select: { id: true },
    }),
    prisma.project.findMany({
      where: { userId, id: { in: ids(links, DocLinkType.PROJECT) } },
      select: { id: true },
    }),
    prisma.boardTask.findMany({
      where: { userId, id: { in: ids(links, DocLinkType.TASK) } },
      select: { id: true },
    }),
    prisma.agentSchedule.findMany({
      where: { userId, id: { in: ids(links, DocLinkType.SCHEDULE) } },
      select: { id: true },
    }),
  ]);
  const serverIds = new Set(servers.map((row) => row.id));
  const known: Record<DocLinkType, Set<string>> = {
    [DocLinkType.SERVER]: serverIds,
    [DocLinkType.GUEST]: new Set(
      ids(links, DocLinkType.GUEST).filter((targetId) =>
        serverIds.has(targetId.split(':')[0]),
      ),
    ),
    [DocLinkType.APP]: new Set(accounts.map((row) => row.id)),
    [DocLinkType.MONITOR]: new Set(monitors.map((row) => row.id)),
    [DocLinkType.AGENT]: new Set(agents.map((row) => row.key)),
    [DocLinkType.DOC]: new Set(docs.map((row) => row.id)),
    [DocLinkType.PROJECT]: new Set(projects.map((row) => row.id)),
    [DocLinkType.TASK]: new Set(tasks.map((row) => row.id)),
    [DocLinkType.SCHEDULE]: new Set(schedules.map((row) => row.id)),
  };
  return links.filter((link) => known[link.type]?.has(link.targetId));
}
