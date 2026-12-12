import { PrismaService } from 'src/prisma/prisma.service';
import { lisbonInstant, lisbonToday } from 'src/utils/lisbonTime';

/** Os tokens (entrada + saída) que as execuções deste workflow gastaram hoje (dia de Lisboa). */
export async function tokensToday(
  prisma: PrismaService,
  workflowId: string,
  now = new Date(),
): Promise<number> {
  const totals = await prisma.workflowRun.aggregate({
    where: {
      workflowId,
      startedAt: { gte: lisbonInstant(lisbonToday(now), '00:00') },
    },
    _sum: { tokensIn: true, tokensOut: true },
  });
  return (totals._sum.tokensIn ?? 0) + (totals._sum.tokensOut ?? 0);
}
