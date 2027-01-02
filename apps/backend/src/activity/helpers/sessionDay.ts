import { HEALTH_TIME_ZONE } from 'src/health/helpers/localToday';
import { localDay } from 'src/health/helpers/timeZone';

/** O dia local em que uma sessão começou (é por aí que conta para as metas). */
export function sessionDay(session: {
  startAt: Date;
  timeZone: string | null;
}): string {
  return localDay(session.startAt, session.timeZone ?? HEALTH_TIME_ZONE);
}
