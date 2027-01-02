import {
  AppUpdateStatus,
  NotificationKind,
} from 'src/generated/prisma/client/client';
import { UpdateWithAccount } from '../app-update.types';
import { updateLabel } from './updateFields';

/** O aviso do fim de uma atualização (instalada ou falhada): "update-result:<atualização>:<tarefa>". */
export const resultSubject = (update: {
  id: string;
  boardTaskId: string | null;
}) => `update-result:${update.id}:${update.boardTaskId ?? ''}`;

/**
 * O aviso do fim de uma atualização: "Falhou: …" (vermelho) ou "Instalado: …"
 * (azul). Nada se ainda não acabou, ou se acabou sem nunca se ter instalado (ex.:
 * já estava instalada). Quem o abre é o passo "Instalar" do workflow.
 */
export function outcomeNotice(update: UpdateWithAccount) {
  const done = update.status === AppUpdateStatus.DONE;
  if (!done && update.status !== AppUpdateStatus.FAILED) return null;
  if (done && !update.installStartedAt && !update.verifyStartedAt) return null;
  const label = `${updateLabel(update)} ${update.toVersion}${update.boardTaskKey ? ` (${update.boardTaskKey})` : ''}`;
  return {
    subject: resultSubject(update),
    kind: done ? NotificationKind.AGENT_NOTICE : NotificationKind.APP_PROBLEM,
    title: done ? `Instalado: ${label}` : `Falhou: ${label}`,
    message: (
      (done
        ? `${updateLabel(update)} está na ${update.toVersion} e verificado.`
        : 'A instalação falhou; vê a tarefa.') +
      (update.result ? `\n\n${update.result.split('\n')[0]}` : '')
    ).slice(0, 1000),
  };
}
