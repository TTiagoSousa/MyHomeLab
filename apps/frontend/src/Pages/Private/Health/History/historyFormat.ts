import type { HealthHistoryItem, HealthHistoryKind } from '../../../../Hooks/Health/healthTypes';

export const HISTORY_GROUPS = ['appointments', 'exams', 'labs', 'illnesses', 'vaccines', 'medication', 'documents', 'conditions'] as const;

export type HistoryGroup = (typeof HISTORY_GROUPS)[number];

const GROUP_OF: Record<HealthHistoryKind, HistoryGroup> = {
  APPOINTMENT: 'appointments',
  EXAM: 'exams',
  LAB: 'labs',
  ILLNESS: 'illnesses',
  VACCINE: 'vaccines',
  MEDICATION_START: 'medication',
  MEDICATION_END: 'medication',
  DOCUMENT: 'documents',
  CONDITION_START: 'conditions',
  CONDITION_END: 'conditions',
};

export const groupOf = (kind: HealthHistoryKind) => GROUP_OF[kind];

export const historyPath = (item: HealthHistoryItem) => {
  switch (item.kind) {
    case 'LAB':
      return `/MyHomeLab/Health/Labs/${item.id}`;
    case 'EXAM':
    case 'DOCUMENT':
      return '/MyHomeLab/Health/Documents';
    case 'MEDICATION_START':
    case 'MEDICATION_END':
      return '/MyHomeLab/Health/Medication';
    case 'CONDITION_START':
    case 'CONDITION_END':
      return `/MyHomeLab/Health/Problems/${item.id}`;
    default:
      return '/MyHomeLab/Health/Medical';
  }
};
