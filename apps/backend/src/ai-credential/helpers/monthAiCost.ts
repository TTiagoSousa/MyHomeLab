import { PrismaService } from 'src/prisma/prisma.service';
import { estimateCost } from './estimateCost';

/** O custo estimado (em euros) da IA de um utilizador num mês ("2026-11"). */
export async function monthAiCost(
  prisma: PrismaService,
  userId: string,
  month: string,
): Promise<number> {
  const rows = await prisma.aiUsage.findMany({
    where: { userId, day: { startsWith: month } },
  });
  return rows.reduce((sum, row) => sum + estimateCost(row.model, row), 0);
}
