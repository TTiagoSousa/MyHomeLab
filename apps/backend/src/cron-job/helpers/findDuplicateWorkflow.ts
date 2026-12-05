import { PrismaService } from 'src/prisma/prisma.service';
import { EMAIL_CRON_JOBS } from 'src/email-rule-proposal/emailCronOptions';

interface GraphNode {
  type?: unknown;
  config?: Record<string, unknown> | null;
}

const nodesOf = (value: unknown): GraphNode[] =>
  Array.isArray(value)
    ? value.filter(
        (node): node is GraphNode => typeof node === 'object' && node !== null,
      )
    : [];

/** O nó Gmail serve esta conta: sem contas escolhidas são todas. */
const coversAccount = (node: GraphNode, accountId: string | null) => {
  const ids = node.config?.accountIds;
  return (
    !accountId || !Array.isArray(ids) || !ids.length || ids.includes(accountId)
  );
};

/**
 * Um workflow ligado do utilizador que já faz o mesmo que este cron job (o resumo do email
 * da conta): o nome dele, ou null. Ligados os dois, corriam a dobrar. O resumo: um gatilho à
 * hora marcada (ou de x em x tempo), um nó Gmail e um nó de IA.
 */
export async function findDuplicateWorkflow(
  prisma: PrismaService,
  userId: string,
  key: string,
  accountId: string | null,
): Promise<string | null> {
  if (key !== EMAIL_CRON_JOBS.summary) return null;
  const workflows = await prisma.workflow.findMany({
    where: { userId, enabled: true },
    select: { name: true, nodes: true },
  });
  const same = workflows.find((workflow) => {
    const nodes = nodesOf(workflow.nodes);
    const gmail = nodes.filter(
      (node) => node.type === 'gmail' && coversAccount(node, accountId),
    );
    const scheduled = nodes.some(
      (node) =>
        node.type === 'trigger' &&
        (node.config?.mode === 'schedule' || node.config?.mode === 'interval'),
    );
    const ai = nodes.some(
      (node) => node.type === 'ai' || node.type === 'agent',
    );
    return scheduled && gmail.length > 0 && ai;
  });
  return same?.name ?? null;
}
