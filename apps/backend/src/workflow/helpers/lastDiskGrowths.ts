import { WorkflowStepStatus } from 'src/generated/prisma/client/client';
import { PrismaService } from 'src/prisma/prisma.service';

/**
 * Quando foi o último "Aumentar disco" de cada disco (de qualquer workflow deste
 * utilizador), pela chave "<servidor>:<vmid>". Só vê os últimos dias: chega para as regras
 * "aumentado nas últimas X horas" e para o travão de uma hora.
 */
export async function lastDiskGrowths(
  prisma: PrismaService,
  userId: string,
  days = 7,
): Promise<Map<string, Date>> {
  const steps = await prisma.workflowRunStep.findMany({
    where: {
      nodeType: 'proxmox',
      status: WorkflowStepStatus.DONE,
      startedAt: { gte: new Date(Date.now() - days * 86_400_000) },
      run: { userId },
    },
    select: { output: true, startedAt: true },
    orderBy: { startedAt: 'desc' },
  });
  const last = new Map<string, Date>();
  for (const step of steps) {
    const output = (step.output ?? {}) as Record<string, unknown>;
    if (!(Number(output.grown) > 0) || typeof output.serverId !== 'string') {
      continue;
    }
    const key = `${output.serverId}:${Number(output.vmid)}`;
    if (!last.has(key)) last.set(key, step.startedAt);
  }
  return last;
}
