import { PrismaService } from 'src/prisma/prisma.service';
import { lisbonToday } from 'src/utils/lisbonTime';

/**
 * Reserva um envio no contador do dia (Lisboa) deste workflow, de forma atómica: só sobe
 * se ainda estiver abaixo do limite, por isso dois passos ao mesmo tempo nunca passam o
 * limite. Devolve null quando já não há envios, ou a função que devolve a vaga (o envio
 * falhou e não saiu nada).
 */
export async function reserveSend(
  prisma: PrismaService,
  workflowId: string,
  limit: number,
): Promise<(() => Promise<void>) | null> {
  const day = lisbonToday();
  const rows = await prisma.$queryRaw<{ sends: number }[]>`
    INSERT INTO "WorkflowSendCount" ("workflowId", "day", "sends")
    VALUES (${workflowId}, ${day}, 1)
    ON CONFLICT ("workflowId", "day")
    DO UPDATE SET "sends" = "WorkflowSendCount"."sends" + 1
    WHERE "WorkflowSendCount"."sends" < ${limit}
    RETURNING "sends"`;
  if (!rows.length) return null;
  return async () => {
    await prisma.$executeRaw`
      UPDATE "WorkflowSendCount" SET "sends" = GREATEST("sends" - 1, 0)
      WHERE "workflowId" = ${workflowId} AND "day" = ${day}`;
  };
}
