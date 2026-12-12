import { NotificationKind } from 'src/generated/prisma/client/client';
import { PrismaService } from 'src/prisma/prisma.service';

/**
 * Um workflow (o passo Ping, ou um Notificar com "Um aviso por" = a conta) já tem aberta a
 * notificação de que esta app está em baixo: o vigia não abre outra igual.
 */
export async function workflowNoticeOpen(
  prisma: PrismaService,
  userId: string,
  accountId: string | null,
): Promise<boolean> {
  if (!accountId) return false;
  const found = await prisma.notification.findFirst({
    where: {
      userId,
      kind: NotificationKind.SERVICE_DOWN,
      resolvedAt: null,
      OR: [
        { subject: { startsWith: 'ping:' }, connectedAccountId: accountId },
        {
          subject: { startsWith: 'workflow:', endsWith: `:${accountId}` },
        },
      ],
    },
    select: { id: true },
  });
  return Boolean(found);
}
