import { DocKind, DocLinkType } from 'src/generated/prisma/client/client';
import { ensureDocFolder } from 'src/docs/helpers/ensureDocFolder';
import { PrismaService } from 'src/prisma/prisma.service';
import type { WorkflowTemplate } from '../workflow.templates';

/**
 * Os documentos que um modelo traz (ex.: o guia de cuidados do "Disco cheio"): se ele já
 * tem um com o mesmo título usa esse (pode tê-lo mudado), senão cria-o na pasta do modelo.
 * Devolve o id de cada um pelo `ref`.
 */
export async function ensureTemplateDocs(
  prisma: PrismaService,
  userId: string,
  docs: NonNullable<WorkflowTemplate['docs']>,
): Promise<Record<string, string>> {
  const ids: Record<string, string> = {};
  for (const doc of docs) {
    const existing = await prisma.doc.findFirst({
      where: { userId, title: doc.title, kind: { not: DocKind.LOG } },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    });
    if (existing) {
      ids[doc.ref] = existing.id;
      continue;
    }
    const parentId = await ensureDocFolder(prisma, userId, doc.folder);
    const servers = doc.linkServers
      ? await prisma.serverConnection.findMany({
          where: { userId },
          select: { id: true, name: true },
        })
      : [];
    const created = await prisma.doc.create({
      data: {
        userId,
        title: doc.title,
        kind: DocKind.RULES,
        content: doc.content,
        summary: doc.summary,
        tags: doc.tags,
        updatedBy: 'MyHomeLab',
        sectionId: parentId,
        ...(servers.length
          ? {
              links: {
                create: servers.map((server) => ({
                  type: DocLinkType.SERVER,
                  targetId: server.id,
                  label: server.name,
                })),
              },
            }
          : {}),
      },
      select: { id: true },
    });
    ids[doc.ref] = created.id;
  }
  return ids;
}
