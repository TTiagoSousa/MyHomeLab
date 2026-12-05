import { PrismaService } from 'src/prisma/prisma.service';
import { NotificationService } from 'src/notification/notification.service';
import { NotificationKind } from 'src/generated/prisma/client/client';
import { lisbonToday } from 'src/utils/lisbonTime';
import { automaticBudgetBlocked } from './automaticBudgetBlocked';
import { AutomaticBudgetError } from './automaticBudgetError';
import { monthAiCost } from './monthAiCost';

/** A marca do aviso "parou aos 100%" no budgetWarnedAt (um por mês). */
export const budgetStopMark = (month: string) => `${month}:stop`;

/**
 * O travão do trabalho automático: com o limite do mês atingido e o "parar aos 100%"
 * ligado, lança AutomaticBudgetError (e avisa uma vez por mês). O chat não passa por aqui.
 * Chamam-no os disparos, os cron jobs com IA, os estudos das atualizações e os passos
 * de IA e de agente dos workflows, antes de gastar.
 */
export async function assertAutomaticBudget(
  prisma: PrismaService,
  notifications: NotificationService,
  userId: string,
): Promise<void> {
  const credential = await prisma.aiCredential.findFirst({
    where: { userId, isActive: true },
    select: {
      id: true,
      monthlyBudget: true,
      budgetHardStop: true,
      budgetWarnedAt: true,
    },
  });
  if (!credential?.monthlyBudget || !credential.budgetHardStop) return;
  const month = lisbonToday().slice(0, 7);
  const total = await monthAiCost(prisma, userId, month);
  if (
    !automaticBudgetBlocked({
      budget: credential.monthlyBudget,
      hardStop: credential.budgetHardStop,
      total,
    })
  ) {
    return;
  }
  const error = new AutomaticBudgetError(total, credential.monthlyBudget);
  if (credential.budgetWarnedAt !== budgetStopMark(month)) {
    await prisma.aiCredential.update({
      where: { id: credential.id },
      data: { budgetWarnedAt: budgetStopMark(month) },
    });
    await notifications
      .openUserSubject({
        userId,
        subject: `ai-budget:${month}`,
        kind: NotificationKind.AGENT_NOTICE,
        title: 'Limite da IA atingido: o trabalho automático parou',
        message: error.message,
      })
      .catch(() => undefined);
  }
  throw error;
}
