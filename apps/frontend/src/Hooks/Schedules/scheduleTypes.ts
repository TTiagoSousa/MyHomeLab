import type { DocLinkType } from '../Docs/docTypes';

export type ScheduleRepeat = 'ONCE' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'TASK_ENTERS';
export type ScheduleRunStatus = 'RUNNING' | 'DONE' | 'FAILED';

export const SCHEDULE_REPEATS: ScheduleRepeat[] = ['ONCE', 'DAILY', 'WEEKLY', 'MONTHLY', 'TASK_ENTERS'];

export interface ScheduleTriggerState {
  id: string;
  name: string;
  project: { id: string; name: string };
}

export interface ScheduleRun {
  id: string;
  status: ScheduleRunStatus;
  summary: string | null;
  notice: string | null;
  tokensIn: number;
  tokensOut: number;
  docsUsed?: { id: string; title: string }[] | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface Schedule {
  id: string;
  agentKey: string;
  title: string;
  instruction: string;
  repeat: ScheduleRepeat;
  runAt: string | null;
  time: string | null;
  weekday: number | null;
  monthDay: number | null;
  enabled: boolean;
  notify: boolean;
  toChat: boolean;
  installs: boolean;
  tags: string[];
  nextRunAt: string | null;
  createdBy: string;
  linkType: DocLinkType | null;
  targetId: string | null;
  targetLabel: string | null;
  updateId: string | null;
  triggerStateId: string | null;
  triggerState: ScheduleTriggerState | null;
  sourceId: string | null;
  runs: ScheduleRun[];
}

export interface SchedulePayload {
  agentKey?: string;
  title?: string;
  instruction?: string;
  repeat?: ScheduleRepeat;
  runAt?: string | null;
  time?: string | null;
  weekday?: number | null;
  monthDay?: number | null;
  enabled?: boolean;
  notify?: boolean;
  toChat?: boolean;
  installs?: boolean;
  tags?: string[];
  linkType?: DocLinkType | null;
  targetId?: string | null;
  targetLabel?: string | null;
  triggerStateId?: string | null;
}

export interface ScheduleAgent {
  key: string;
  name: string;
  isActive: boolean;
  color?: number;
  tools?: string[];
  model?: string;
}

export interface ScheduleLink {
  linkType: DocLinkType;
  targetId: string;
  targetLabel: string;
}
