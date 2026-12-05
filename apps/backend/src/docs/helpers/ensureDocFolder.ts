import { PrismaService } from 'src/prisma/prisma.service';

const MAX_DEPTH = 6;
const NAME_MAX = 120;

/** Os registos de um servidor: "Servidores/<servidor>/Logs e registos/<tópico>/…". */
export const serverLogFolder = (server: string, ...topic: string[]) => [
  'Servidores',
  server,
  'Logs e registos',
  ...topic,
];

/**
 * A pasta dos Documentos pelo caminho (["Servidores", "Homelab", …]); cria as que faltam
 * e devolve o id da última (null sem nomes).
 */
export async function ensureDocFolder(
  prisma: PrismaService,
  userId: string,
  path: string[],
): Promise<string | null> {
  const names = path
    .map((name) => name.trim().slice(0, NAME_MAX))
    .filter(Boolean)
    .slice(0, MAX_DEPTH);
  let parentId: string | null = null;
  for (const name of names) {
    const found: { id: string } | null = await prisma.docSection.findFirst({
      where: { userId, name, parentId },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    });
    const section: { id: string } =
      found ??
      (await prisma.docSection.create({
        data: { userId, name, parentId },
        select: { id: true },
      }));
    parentId = section.id;
  }
  return parentId;
}
