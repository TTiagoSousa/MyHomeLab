import { addDays } from 'src/health/helpers/addDays';
import { HEALTH_TIME_ZONE } from 'src/health/helpers/localToday';
import { localDay } from 'src/health/helpers/timeZone';
import { GoalPeriod, periodOf, PeriodRange } from './periodOf';
import { sessionDay } from './sessionDay';
import { sessionMinutes } from './sessionMinutes';
import { weekdayOf } from './weekdayOf';

export interface GoalLike {
  activityId: string;
  period: string;
  unit: string;
  target: number;
  weekdays: number[];
  createdAt: Date;
}

export interface SessionLike {
  activityId: string;
  startAt: Date;
  endAt: Date | null;
  timeZone: string | null;
}

/** Quantos períodos para trás se mostram no histórico (o atual incluído). */
export const GOAL_HISTORY: Record<GoalPeriod, number> = {
  DAY: 14,
  WEEK: 8,
  MONTH: 6,
};

/**
 * O estado de uma obrigação: o valor do período atual e o histórico dos
 * anteriores (feito ou falhado). Nas metas diárias com dias escolhidos, os
 * outros dias não contam nem como falha. A taxa conta só os períodos já
 * fechados; a sequência conta para trás a partir do último fechado (e soma o
 * atual, se já estiver cumprido). Os períodos que acabaram antes de a meta
 * existir não contam.
 */
export function goalProgress(
  goal: GoalLike,
  sessions: SessionLike[],
  today: string,
  now: Date,
) {
  const period = goal.period as GoalPeriod;
  const own = sessions
    .filter((session) => session.activityId === goal.activityId)
    .map((session) => ({
      day: sessionDay(session),
      minutes: sessionMinutes(session, now),
    }));
  const valueOf = (range: PeriodRange) => {
    const inside = own.filter(
      (session) => session.day >= range.start && session.day <= range.end,
    );
    return goal.unit === 'TIMES'
      ? inside.length
      : Math.round(inside.reduce((sum, session) => sum + session.minutes, 0));
  };
  const createdDay = localDay(goal.createdAt, HEALTH_TIME_ZONE);
  const requiredOn = (range: PeriodRange) =>
    range.end >= createdDay &&
    (period !== 'DAY' ||
      !goal.weekdays.length ||
      goal.weekdays.includes(weekdayOf(range.start)));

  const ranges: PeriodRange[] = [];
  let cursor = periodOf(period, today);
  for (let index = 0; index < GOAL_HISTORY[period]; index += 1) {
    ranges.unshift(cursor);
    cursor = periodOf(period, addDays(cursor.start, -1));
  }
  const history = ranges.map((range, index) => {
    const value = valueOf(range);
    return {
      ...range,
      value,
      met: value >= goal.target,
      required: requiredOn(range),
      current: index === ranges.length - 1,
    };
  });

  const current = history[history.length - 1];
  const closed = history.filter((item) => !item.current && item.required);
  const rate = closed.length
    ? Math.round(
        (closed.filter((item) => item.met).length / closed.length) * 100,
      )
    : null;
  let streak = current.required && current.met ? 1 : 0;
  for (const item of [...history].reverse()) {
    if (item.current || !item.required) continue;
    if (!item.met) break;
    streak += 1;
  }

  return {
    current,
    remaining: Math.max(0, Math.round((goal.target - current.value) * 10) / 10),
    history,
    rate,
    streak,
  };
}
