import { AppUpdateStatus } from 'src/generated/prisma/client/client';
import { columnFits, statusColumns } from './statusColumns';

describe('statusColumns — a coluna que a tarefa acompanha', () => {
  it('instalada, verificada ou falhada vai para a coluna do estado', () => {
    expect(
      statusColumns(AppUpdateStatus.VERIFYING, AppUpdateStatus.STUDIED),
    ).toEqual(['verifying']);
    expect(
      statusColumns(AppUpdateStatus.DONE, AppUpdateStatus.VERIFYING),
    ).toEqual(['done']);
    expect(
      statusColumns(AppUpdateStatus.FAILED, AppUpdateStatus.IN_PROGRESS),
    ).toEqual(['failed']);
  });

  it('adiada no estudo fica em "menos de 7 dias"; numa decisão, em "voltar a estudar"', () => {
    expect(
      statusColumns(AppUpdateStatus.LATER, AppUpdateStatus.STUDYING),
    ).toEqual(['later']);
    expect(
      statusColumns(AppUpdateStatus.LATER, AppUpdateStatus.WAITING),
    ).toEqual(['recheck', 'later']);
  });

  it('não mexe numa tarefa que já está numa coluna que serve', () => {
    expect(columnFits('later', AppUpdateStatus.LATER)).toBe(true);
    expect(columnFits('recheck', AppUpdateStatus.LATER)).toBe(true);
    expect(columnFits('in_progress', AppUpdateStatus.IN_PROGRESS)).toBe(true);
    expect(columnFits('in_progress', AppUpdateStatus.VERIFYING)).toBe(false);
    expect(columnFits(null, AppUpdateStatus.DONE)).toBe(false);
  });
});
