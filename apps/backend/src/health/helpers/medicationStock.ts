import { Medication } from 'src/generated/prisma/client/client';
import { dosesPerDay } from './medicationSchedule';

/**
 * Para quantos dias chega o stock ao ritmo do horário (arredondado para baixo);
 * null sem stock contado ou nos SOS (não têm ritmo).
 */
export function stockDaysLeft(
  medication: Pick<
    Medication,
    | 'id'
    | 'times'
    | 'timesPerDay'
    | 'weekdays'
    | 'everyDays'
    | 'asNeeded'
    | 'startDate'
    | 'endDate'
    | 'unitsPerDose'
    | 'stockUnits'
  >,
): number | null {
  if (medication.stockUnits == null) return null;
  const perDay = dosesPerDay(medication) * medication.unitsPerDose;
  if (!perDay) return null;
  return Math.floor(medication.stockUnits / perDay);
}

/** O stock está a acabar: dá para menos dias do que o aviso pedido. */
export function stockIsLow(
  medication: Parameters<typeof stockDaysLeft>[0] &
    Pick<Medication, 'stockAlertDays'>,
): boolean {
  const days = stockDaysLeft(medication);
  return days != null && days < medication.stockAlertDays;
}
