export type ActivityMode = 'RANGE' | 'DURATION';
export type GoalPeriod = 'DAY' | 'WEEK' | 'MONTH';
export type GoalUnit = 'MINUTES' | 'TIMES';

export interface ActivitySession {
  id: string;
  activityId: string;
  startAt: string;
  endAt: string | null;
  timeZone: string | null;
  day: string;
  minutes: number;
  running: boolean;
  notes: string | null;
  heart?: { avg: number; max: number } | null;
}

export interface Activity {
  id: string;
  categoryId: string;
  name: string;
  mode: ActivityMode;
  archived: boolean;
  last: ActivitySession | null;
  week: { sessions: number; minutes: number };
}

export interface ActivityCategory {
  id: string;
  name: string;
  color: string | null;
  activities: Activity[];
}

export interface GoalPeriodState {
  start: string;
  end: string;
  value: number;
  met: boolean;
  required: boolean;
  current: boolean;
}

export interface ActivityGoal {
  id: string;
  activityId: string;
  activityName: string;
  period: GoalPeriod;
  unit: GoalUnit;
  target: number;
  weekdays: number[];
  remind: boolean;
  current: GoalPeriodState;
  remaining: number;
  history: GoalPeriodState[];
  rate: number | null;
  streak: number;
}

export interface ActivitiesData {
  today: string;
  week: { start: string; end: string; sessions: number; minutes: number };
  categories: ActivityCategory[];
  goals: ActivityGoal[];
  running: ActivitySession[];
  recent: ActivitySession[];
}

export interface ActivityCategoryPayload {
  name: string;
  color?: string | null;
}

export interface ActivityPayload {
  name: string;
  categoryId: string;
  mode: ActivityMode;
  archived?: boolean;
}

export interface ActivityGoalPayload {
  activityId: string;
  period: GoalPeriod;
  unit: GoalUnit;
  target: number;
  weekdays?: number[];
  remind?: boolean;
}

export interface ActivitySessionPayload {
  activityId: string;
  startAt: string;
  endAt?: string | null;
  durationMin?: number;
  timeZone: string;
  notes?: string | null;
}

export type HealthSeriesKey = 'heart' | 'stress' | 'hrv' | 'oxygen';

export interface PointStats {
  avg: number;
  min: number;
  max: number;
}

export interface ActivitySessionDetail {
  session: ActivitySession;
  activity: { id: string; name: string; mode: ActivityMode };
  health: {
    from: string;
    to: string;
    marginMin: number;
    series: Record<HealthSeriesKey, [number, number][]>;
    stats: {
      heart: PointStats | null;
      heartBefore: PointStats | null;
      hrv: PointStats | null;
      stress: PointStats | null;
      oxygen: PointStats | null;
    };
  };
}
