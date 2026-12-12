/** O fuso da casa: o "hoje" e os dias da Saúde contam-se na hora de Portugal. */
export const HEALTH_TIME_ZONE = 'Europe/Lisbon';

/** O dia (AAAA-MM-DD) de um instante na hora de Portugal; por omissão, hoje. */
export function localToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: HEALTH_TIME_ZONE,
  }).format(now);
}
