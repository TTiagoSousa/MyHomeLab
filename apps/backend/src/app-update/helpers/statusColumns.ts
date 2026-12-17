import { AppUpdateStatus } from 'src/generated/prisma/client/client';
import { BOARD_STATUS, FROM_BOARD } from '../app-update.constants';
import { BoardStatus } from '../task-board/taskBoard';

const IN_STUDY: AppUpdateStatus[] = [
  AppUpdateStatus.NEW,
  AppUpdateStatus.STUDY,
  AppUpdateStatus.STUDYING,
];

/**
 * As colunas para onde vai a tarefa quando a atualização muda de estado, pela ordem de
 * preferência (a primeira que o projeto tiver). Adiada no estudo é a versão com menos de
 * 7 dias (`later`); adiada numa decisão vai para "Voltar a estudar mais tarde" (`recheck`).
 */
export function statusColumns(
  status: AppUpdateStatus,
  before: AppUpdateStatus,
): BoardStatus[] {
  if (status === AppUpdateStatus.LATER) {
    return IN_STUDY.includes(before) ? ['later'] : ['recheck', 'later'];
  }
  return [BOARD_STATUS[status]];
}

/**
 * A coluna onde a tarefa já está serve para este estado? Então não se mexe: foi ele (ou
 * um workflow) que a escolheu, ex.: arrastou para "Estudar mais tarde (menos de 7 dias)".
 */
export function columnFits(
  key: string | null | undefined,
  status: AppUpdateStatus,
): boolean {
  if (!key) return false;
  return (
    FROM_BOARD[key as BoardStatus] === status || BOARD_STATUS[status] === key
  );
}
