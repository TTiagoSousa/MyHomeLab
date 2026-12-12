import type { TFunction } from 'i18next';
import type { Node_Status } from '../../../Hooks/Structure/useStructureStatus';
import { formatRelativeTime } from '../Apps/relativeTime';
import type { Flow_State } from './structureStatus';

export const statusText = (flow: Flow_State, status: Node_Status | undefined, t: TFunction) => {
  if (flow === 'cut' || !status) return `${t('flow.cut')}: ${t('flow.cutHint')}`;
  const parts: string[] = [t(`flow.${flow}`)];
  if (status.via === 'derived' && status.total) parts.push(t('flow.derived', { up: status.upCount ?? 0, total: status.total }));
  if (flow === 'down' && status.error) parts.push(status.error);
  if (flow === 'up' && status.latencyMs !== null) parts.push(t('flow.ms', { ms: status.latencyMs }));
  parts.push(formatRelativeTime(status.checkedAt, t));
  parts.push(t('flow.from', { workflow: status.workflowName, target: status.target }));
  return parts.join(' · ');
};
