import { formatMinutes } from './formatMinutes';

const PERIOD_WORD: Record<string, string> = {
  DAY: 'hoje',
  WEEK: 'esta semana',
  MONTH: 'este mês',
};

/** "🎯 Piano: faltam 1h50 de 5h esta semana." */
export function goalReminderText(goal: {
  activityName: string;
  period: string;
  unit: string;
  target: number;
  remaining: number;
}): string {
  const amount = (value: number) =>
    goal.unit === 'TIMES'
      ? `${value} ${value === 1 ? 'vez' : 'vezes'}`
      : formatMinutes(value);
  return `🎯 ${goal.activityName}: ${goal.remaining === 1 && goal.unit === 'TIMES' ? 'falta' : 'faltam'} ${amount(goal.remaining)} de ${amount(goal.target)} ${PERIOD_WORD[goal.period] ?? ''}.`;
}
