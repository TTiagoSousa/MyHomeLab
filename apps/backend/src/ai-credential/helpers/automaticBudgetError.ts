/** O erro de quem tenta trabalho automático com o limite da IA do mês atingido. */
export class AutomaticBudgetError extends Error {
  constructor(spent: number, budget: number) {
    super(
      `Limite da IA deste mês atingido (${spent.toFixed(2)} € de ${budget.toFixed(2)} €): o trabalho automático está parado até ao próximo mês. O chat continua; podes subir o limite ou desligar "Parar aos 100%" em Definições → IA.`,
    );
    this.name = 'AutomaticBudgetError';
  }
}

export const isAutomaticBudgetError = (
  error: unknown,
): error is AutomaticBudgetError =>
  error instanceof Error && error.name === 'AutomaticBudgetError';
