import { roundTo } from '../helpers/readings';
import type { RenphoMeasurement } from './renphoApi';

const measured = (value: number | null | undefined) =>
  value != null && Number.isFinite(value) && value > 0 ? value : null;

const share = (weight: number | null, pct: number | null) =>
  weight != null && pct != null ? roundTo((weight * pct) / 100, 2) : null;

const pctOf = (weight: number | null, kg: number | null) =>
  weight != null && kg != null ? roundTo((kg / weight) * 100, 1) : null;

/**
 * Os valores de uma pesagem a partir de uma medição da RENPHO. A API dá o músculo
 * esquelético em % ("muscle"), a massa muscular e o osso em kg ("sinew", "bone") e o
 * resto em %; as massas e as percentagens que faltam saem do peso, como na app.
 * Os zeros (pesagem só com o peso) ficam vazios.
 */
export function renphoWeighing(row: RenphoMeasurement) {
  const weightKg = measured(row.weight);
  const bodyFatPct = measured(row.bodyfat);
  const skeletalMusclePct = measured(row.muscle);
  const muscleKg = measured(row.sinew);
  const boneKg = measured(row.bone);
  const waterPct = measured(row.water);
  const proteinPct = measured(row.protein);
  return {
    weightKg,
    bmi: measured(row.bmi),
    bodyFatPct,
    fatMassKg: share(weightKg, bodyFatPct),
    subcutaneousFatPct: measured(row.subfat),
    visceralFat: measured(row.visfat),
    musclePct: pctOf(weightKg, muscleKg),
    muscleKg,
    skeletalMusclePct,
    skeletalMuscleKg: share(weightKg, skeletalMusclePct),
    bonePct: pctOf(weightKg, boneKg),
    boneKg,
    leanKg: measured(row.fatFreeWeight),
    bmrKcal: measured(row.bmr),
    waterPct,
    waterKg: share(weightKg, waterPct),
    proteinPct,
    proteinKg: share(weightKg, proteinPct),
  };
}
