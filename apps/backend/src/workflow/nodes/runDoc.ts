import { DocKind, DocOwner } from 'src/generated/prisma/client/client';
import { lisbonStamp } from 'src/utils/lisbonTime';
import { ensureDocFolder } from 'src/docs/helpers/ensureDocFolder';
import { renderTemplate } from '../helpers/renderTemplate';
import { NodeResult } from '../workflow.types';
import { NodeContext, NodeRunner, configText } from './nodeContext';

/**
 * O nó "Escrever registo": um documento de registo (LOG) numa pasta dos Documentos, ex.:
 * "Servidores/{{cada.item.server}}/Logs e registos/Disco cheio". As pastas que faltam criam-se. Em
 * "Acrescentar" junta uma entrada com a hora ao registo com o mesmo título nessa pasta.
 */

const MAX_CONTENT = 100_000;

const render = (context: NodeContext, key: string) =>
  renderTemplate(configText(context, key), context.outputs).trim();

/** A pasta pelo caminho "A/B/C" (cria as que faltarem); devolve o id da última. */
const folderFor = (context: NodeContext, path: string) =>
  ensureDocFolder(context.deps.prisma, context.userId, path.split('/'));

export const runDoc: NodeRunner = async (context): Promise<NodeResult> => {
  const folder = render(context, 'folder');
  const title = render(context, 'title').slice(0, 200);
  const content = render(context, 'content').slice(0, MAX_CONTENT);
  if (!title) throw new Error('Escreve o título do registo.');
  if (!content) throw new Error('Escreve o que fica no registo.');
  const append = context.node.config.mode === 'append';
  const sectionId = folder ? await folderFor(context, folder) : null;
  const prisma = context.deps.prisma;
  const stamp = lisbonStamp(new Date());

  const existing = append
    ? await prisma.doc.findFirst({
        where: { userId: context.userId, title, sectionId, kind: DocKind.LOG },
        orderBy: { createdAt: 'asc' },
        select: { id: true, content: true },
      })
    : null;
  if (existing) {
    await prisma.doc.update({
      where: { id: existing.id },
      data: {
        content: `${existing.content}\n\n## ${stamp}\n\n${content}`.slice(
          -MAX_CONTENT,
        ),
        updatedBy: 'workflow',
      },
    });
    return {
      output: { docId: existing.id, title, folder, appended: true },
      summary: `acrescentado a «${title}»${folder ? ` em ${folder}` : ''}`,
    };
  }
  const doc = await prisma.doc.create({
    data: {
      userId: context.userId,
      title,
      kind: DocKind.LOG,
      owner: DocOwner.AGENT,
      content: append ? `## ${stamp}\n\n${content}` : content,
      summary: `Registo do workflow «${context.workflow.name}».`,
      tags: ['workflow'],
      updatedBy: 'workflow',
      sectionId,
    },
    select: { id: true },
  });
  return {
    output: { docId: doc.id, title, folder, appended: false },
    summary: `registo «${title}»${folder ? ` em ${folder}` : ''}`,
  };
};
