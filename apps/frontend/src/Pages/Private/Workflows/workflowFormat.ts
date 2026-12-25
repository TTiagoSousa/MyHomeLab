import i18n, { dateLocale } from '../../../i18n';
import type { WorkflowNode } from '../../../Hooks/Workflows/workflowTypes';
import { configString } from './nodeCatalog';

export const formatDateTime = (value: string | null | undefined) =>
  value ? new Date(value).toLocaleString(dateLocale(), { dateStyle: 'short', timeStyle: 'short' }) : '';

export const formatDuration = (start: string, end: string | null) => {
  const seconds = Math.max(0, Math.round(((end ? new Date(end).getTime() : Date.now()) - new Date(start).getTime()) / 1000));
  if (seconds < 60) return i18n.t('workflows:duration.seconds', { count: seconds });
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return i18n.t('workflows:duration.minutes', { count: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 48) return i18n.t('workflows:duration.hours', { count: hours });
  return i18n.t('workflows:duration.days', { count: Math.round(hours / 24) });
};

export const triggerLabel = (nodes: WorkflowNode[] | null | undefined) => {
  const trigger = nodes?.find((node) => node.type === 'trigger');
  if (!trigger) return '';
  const config = trigger.config;
  if (config.mode === 'gmail') return i18n.t('workflows:trigger.gmail');
  if (config.mode === 'github') return i18n.t('workflows:trigger.github');
  if (config.mode === 'interval') {
    const minutes = Number(config.everyMinutes) || 30;
    return minutes < 60 ? i18n.t('workflows:trigger.everyMinutes', { count: minutes }) : i18n.t('workflows:trigger.everyHours', { count: minutes / 60 });
  }
  if (config.mode === 'called') return i18n.t('workflows:trigger.called');
  if (config.mode === 'column') return i18n.t('workflows:trigger.column');
  if (config.mode !== 'schedule') return i18n.t('workflows:trigger.manualOnly');
  const time = configString(config, 'time') || '—';
  switch (config.repeat) {
    case 'WEEKLY':
      return i18n.t('schedules:when.weekly', { day: i18n.t(`schedules:weekdays.${config.weekday ?? 1}`), time });
    case 'MONTHLY':
      return i18n.t('schedules:when.monthly', { day: config.monthDay ?? 1, time });
    case 'ONCE':
      return i18n.t('schedules:when.once', { date: formatDateTime(configString(config, 'runAt')) });
    default:
      return i18n.t('schedules:when.daily', { time });
  }
};

export const RUN_FILTERS: { key: string; status: string }[] = [
  { key: 'all', status: '' },
  { key: 'active', status: 'QUEUED,RUNNING,WAITING' },
  { key: 'done', status: 'DONE' },
  { key: 'failed', status: 'FAILED' },
  { key: 'cancelled', status: 'CANCELLED' },
];
