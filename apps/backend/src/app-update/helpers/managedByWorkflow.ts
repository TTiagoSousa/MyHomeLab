import { AppUpdate } from 'src/generated/prisma/client/client';
import { PrismaService } from 'src/prisma/prisma.service';

/**
 * As que um workflow ligado trata e ainda não passaram as validações dele: estas não se
 * instalam sozinhas (o passo "Instalar" do workflow é que as solta). Com o workflow
 * desligado ou apagado voltam ao caminho de sempre.
 */
export async function managedByWorkflow(
  prisma: PrismaService,
  updates: Pick<AppUpdate, 'id' | 'workflowId' | 'workflowCleared'>[],
): Promise<Set<string>> {
  const held = updates.filter(
    (update) => update.workflowId && !update.workflowCleared,
  );
  if (!held.length) return new Set();
  const enabled = await prisma.workflow.findMany({
    where: {
      id: { in: [...new Set(held.map((update) => update.workflowId!))] },
      enabled: true,
    },
    select: { id: true },
  });
  const on = new Set(enabled.map((workflow) => workflow.id));
  return new Set(
    held
      .filter((update) => on.has(update.workflowId!))
      .map((update) => update.id),
  );
}
