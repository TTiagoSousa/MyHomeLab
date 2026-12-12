import { CheckResult } from 'src/service-monitor/helpers/checkTarget';
import { NodeContext } from '../nodes/nodeContext';
import { PingTarget } from './pingTargets';
import { targetHost } from './targetHost';

/**
 * Guarda o último resultado de cada alvo deste passo (para o diagrama da Estrutura) e
 * apaga os alvos que já não estão no passo (a lista mudou, a app saiu do servidor).
 */
export async function savePingResults(
  context: NodeContext,
  targets: PingTarget[],
  results: CheckResult[],
) {
  const prisma = context.deps.prisma;
  const checkedAt = new Date();
  const workflowId = context.workflow.id;
  const nodeId = context.node.id;
  await prisma.pingResult.deleteMany({
    where: {
      workflowId,
      nodeId,
      key: { notIn: targets.map((target) => target.key) },
    },
  });
  for (const [index, target] of targets.entries()) {
    const result = results[index];
    const data = {
      userId: context.userId,
      name: target.name.slice(0, 200),
      url: target.url.slice(0, 500),
      host: targetHost(target.url).slice(0, 255),
      accountId: target.accountId,
      serverConnectionId: target.serverConnectionId,
      vmid: target.vmid,
      up: result.up,
      latencyMs: result.latencyMs,
      error: result.error?.slice(0, 500) ?? null,
      checkedAt,
    };
    await prisma.pingResult.upsert({
      where: {
        workflowId_nodeId_key: { workflowId, nodeId, key: target.key },
      },
      create: { workflowId, nodeId, key: target.key, ...data },
      update: data,
    });
  }
}
