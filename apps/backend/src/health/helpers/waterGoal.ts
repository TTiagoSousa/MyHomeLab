import { WATER_GOAL_ML } from './waterDays';

const ML_PER_KG = 33;

/**
 * A meta de água do dia: a que a pessoa escolheu nas Definições da Saúde ou,
 * sem ela, ~33 ml por kg do último peso (arredondada a 50 ml); sem peso, 2 l.
 */
export function waterGoal(
  chosenMl: number | null | undefined,
  weightKg: number | null | undefined,
): { ml: number; source: 'CHOSEN' | 'WEIGHT' | 'DEFAULT' } {
  if (chosenMl) return { ml: chosenMl, source: 'CHOSEN' };
  if (weightKg && weightKg > 20)
    return {
      ml: Math.round((weightKg * ML_PER_KG) / 50) * 50,
      source: 'WEIGHT',
    };
  return { ml: WATER_GOAL_ML, source: 'DEFAULT' };
}
