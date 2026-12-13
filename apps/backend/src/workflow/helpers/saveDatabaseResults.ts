import { ConnectedAccount } from 'src/generated/prisma/client/client';
import { NodeContext } from '../nodes/nodeContext';
import { targetHost } from './targetHost';

/** O resultado do ping a uma base de dados, para guardar. */
export interface DatabaseResult {
  key: string;
  name: string;
  latencyMs: number | null;
  error: string | null;
}

/**
 * Guarda o último resultado de cada base deste passo no PingResult, como o passo "Ping" faz
 * com as apps (o diagrama da Estrutura desenha e pinta as bases daqui), e apaga as bases que
 * saíram do passo. Fica sem app (accountId) para não se misturar com o estado da própria app;
 * o servidor e o CT/VM são os da app, e a base liga-se a ela pela chave ("db:<app>:<base>").
 */
export async function saveDatabaseResults(
  context: NodeContext,
  account: ConnectedAccount,
  results: DatabaseResult[],
) {
  const prisma = context.deps.prisma;
  const checkedAt = new Date();
  const workflowId = context.workflow.id;
  const nodeId = context.node.id;
  const base = account.baseUrl ?? '';
  const host = targetHost(base).slice(0, 255);
  await prisma.pingResult.deleteMany({
    where: {
      workflowId,
      nodeId,
      key: { notIn: results.map((result) => result.key) },
    },
  });
  for (const result of results) {
    const data = {
      userId: context.userId,
      name: result.name.slice(0, 200),
      url: `${base.replace(/\/+$/, '')}/${encodeURIComponent(result.name)}`.slice(
        0,
        500,
      ),
      host,
      accountId: null,
      serverConnectionId: account.serverConnectionId,
      vmid: account.guestVmid,
      up: !result.error,
      latencyMs: result.latencyMs,
      error: result.error?.slice(0, 500) ?? null,
      checkedAt,
    };
    await prisma.pingResult.upsert({
      where: {
        workflowId_nodeId_key: { workflowId, nodeId, key: result.key },
      },
      create: { workflowId, nodeId, key: result.key, ...data },
      update: data,
    });
  }
}
