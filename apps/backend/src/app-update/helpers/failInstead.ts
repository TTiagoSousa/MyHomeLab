import {
  AppUpdate,
  AppUpdateStatus,
  Prisma,
} from 'src/generated/prisma/client/client';
import { now } from './updateDates';

/** As fases da instalação: de soltada pelo workflow até verificada. */
const INSTALL_PHASE: AppUpdateStatus[] = [
  AppUpdateStatus.READY,
  AppUpdateStatus.IN_PROGRESS,
  AppUpdateStatus.VERIFYING,
];

/**
 * "Se falhar: Failed" (o passo "Instalar e verificar"): uma pergunta durante a instalação
 * (o snapshot falhou, a instalação não avançou, a verificação achou um problema) não fica
 * em Waiting for reply: fica Failed, com a pergunta como motivo. Sem a opção, nada muda.
 */
export function failInstead(
  update: Pick<AppUpdate, 'status' | 'failOnProblem' | 'workflowCleared'>,
  data: Prisma.AppUpdateUncheckedUpdateInput,
): Prisma.AppUpdateUncheckedUpdateInput {
  if (
    !update.failOnProblem ||
    !update.workflowCleared ||
    data.status !== AppUpdateStatus.WAITING ||
    !INSTALL_PHASE.includes(update.status)
  ) {
    return data;
  }
  const reason =
    typeof data.question === 'string' && data.question.trim()
      ? data.question.trim()
      : 'A instalação precisava de uma resposta tua.';
  return {
    ...data,
    status: AppUpdateStatus.FAILED,
    finishedAt: now(),
    result: reason.slice(0, 1000),
    question: null,
    questionOptions: Prisma.DbNull,
    workflowCleared: false,
    failOnProblem: false,
  };
}
