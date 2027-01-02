import { STANDARD_DRINK_G } from './intakePresets';

export interface IntakeLimitRule {
  target: string;
  ref: string | null;
}

export interface IntakeAmountEntry {
  presetId: string | null;
  itemId: string | null;
  quantity: number;
  caffeineMg: number | null;
  alcoholG: number | null;
}

/** Quanto um registo conta para um limite: mg de cafeína, bebidas padrão ou doses do item. */
export function intakeLimitAmount(
  limit: IntakeLimitRule,
  entry: IntakeAmountEntry,
): number {
  if (limit.target === 'CAFFEINE') return entry.caffeineMg ?? 0;
  if (limit.target === 'ALCOHOL')
    return entry.alcoholG != null ? entry.alcoholG / STANDARD_DRINK_G : 0;
  if (limit.target === 'PRESET')
    return entry.presetId === limit.ref ? entry.quantity : 0;
  if (limit.target === 'ITEM')
    return entry.itemId === limit.ref ? entry.quantity : 0;
  return 0;
}
