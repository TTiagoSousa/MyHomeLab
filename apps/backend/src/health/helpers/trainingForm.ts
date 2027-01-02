import { addDays } from './addDays';
import { DayValue } from './readiness';

export interface TrainingForm {
  /** Minutos de treino dos últimos 7 dias. */
  acuteMin: number;
  /** Média semanal dos últimos 28 dias. */
  chronicMin: number;
  ratio: number;
  advice: 'BUILD' | 'KEEP' | 'REST';
}

const MIN_CHRONIC = 60;

/**
 * O cartão Forma: a carga dos últimos 7 dias contra a média semanal dos
 * últimos 28 (em minutos de treino). Abaixo de 0,8 dá para subir; acima de
 * 1,3 é muito de repente (descansar); no meio, manter. Com menos de 1 h por
 * semana na média não há base.
 */
export function trainingForm(
  workouts: DayValue[],
  today: string,
): TrainingForm | null {
  const sumSince = (days: number) => {
    const from = addDays(today, -(days - 1));
    return workouts
      .filter((entry) => entry.day >= from && entry.day <= today)
      .reduce((sum, entry) => sum + entry.value, 0);
  };
  const acuteMin = Math.round(sumSince(7));
  const chronicMin = Math.round(sumSince(28) / 4);
  if (chronicMin < MIN_CHRONIC) return null;
  const ratio = Math.round((acuteMin / chronicMin) * 100) / 100;
  return {
    acuteMin,
    chronicMin,
    ratio,
    advice: ratio < 0.8 ? 'BUILD' : ratio > 1.3 ? 'REST' : 'KEEP',
  };
}
