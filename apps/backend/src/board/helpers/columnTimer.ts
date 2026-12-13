const DAY_MS = 24 * 60 * 60_000;

/** O timer de uma coluna (para onde vai cada tarefa que entra, e quando). */
export interface ColumnTimerRule {
  timerStateId: string | null;
  timerDays: number | null;
}

/** O timer de uma tarefa como se mostra: o dela ou o da coluna (na data de fim da tarefa). */
export interface TaskTimer {
  at: Date;
  stateId: string;
  by: string | null;
  /** task = posto na tarefa (ou pela coluna em N dias); column = a data de fim da tarefa. */
  source: 'task' | 'column';
}

/**
 * O timer que a coluna dá a uma tarefa que entra: com dias, fica guardado na tarefa (agora + N
 * dias); na data de fim (sem dias) não se guarda — vê-se na data de fim de cada vez.
 */
export function timerOnEntry(
  rule: ColumnTimerRule,
  now: Date,
): {
  timerAt: Date | null;
  timerStateId: string | null;
  timerBy: string | null;
} {
  if (!rule.timerStateId || !rule.timerDays) {
    return { timerAt: null, timerStateId: null, timerBy: null };
  }
  return {
    timerAt: new Date(now.getTime() + rule.timerDays * DAY_MS),
    timerStateId: rule.timerStateId,
    timerBy: 'coluna',
  };
}

/** O timer em vigor: o da tarefa, senão o da coluna na data de fim. Null = nenhum. */
export function effectiveTimer(
  task: {
    timerAt: Date | null;
    timerStateId: string | null;
    timerBy: string | null;
    dueDate: Date | null;
  },
  rule: ColumnTimerRule,
): TaskTimer | null {
  if (task.timerAt && task.timerStateId) {
    return {
      at: task.timerAt,
      stateId: task.timerStateId,
      by: task.timerBy,
      source: 'task',
    };
  }
  if (rule.timerStateId && !rule.timerDays && task.dueDate) {
    return {
      at: task.dueDate,
      stateId: rule.timerStateId,
      by: 'coluna',
      source: 'column',
    };
  }
  return null;
}
