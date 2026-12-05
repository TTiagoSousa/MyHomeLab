/**
 * O trabalho automático (disparos, cron jobs com IA, workflows, estudos) para quando há
 * um limite mensal, o "parar aos 100%" está ligado e o gasto do mês já lá chegou.
 */
export function automaticBudgetBlocked(input: {
  budget: number | null;
  hardStop: boolean;
  total: number;
}): boolean {
  return Boolean(input.budget && input.hardStop && input.total >= input.budget);
}
