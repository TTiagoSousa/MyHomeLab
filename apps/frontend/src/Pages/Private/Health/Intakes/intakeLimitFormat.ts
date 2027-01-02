import type { TFunction } from 'i18next';
import type { IntakeLimit, IntakeLimitTarget } from '../../../../Hooks/Health/intakesTypes';
import { formatNumber, intakeName } from './intakesFormat';

export const limitLabel = (t: TFunction, limit: Pick<IntakeLimit, 'target' | 'ref' | 'label'>) =>
  limit.target === 'PRESET'
    ? intakeName(t, limit.ref, limit.label)
    : limit.target === 'ITEM'
      ? limit.label
      : t(`intakes.limits.targets.${limit.target}`);

export const limitAmount = (t: TFunction, target: IntakeLimitTarget, value: number) =>
  `${formatNumber(value, target === 'CAFFEINE' ? 0 : 1)} ${t(`intakes.limits.units.${target}`)}`;
