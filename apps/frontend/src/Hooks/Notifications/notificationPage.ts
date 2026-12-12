import { APP_PAGES } from '../../Constants/appPages';
import type { AppNotification } from './useNotifications';

export const SUMMARY_PREFIX = 'daily-summary:';
export const EMAIL_PROPOSALS_PREFIX = 'email-rule-proposals:';
const ASK_PREFIXES = ['update-waiting:', 'doc-proposal:', 'board-question:', EMAIL_PROPOSALS_PREFIX];

export const isAsk = (notification: AppNotification) => ASK_PREFIXES.some((prefix) => notification.subject?.startsWith(prefix));

export const isUpdateAsk = (notification: AppNotification) => Boolean(notification.subject?.startsWith('update-waiting:'));

export const isEmailProposals = (notification: AppNotification) => Boolean(notification.subject?.startsWith(EMAIL_PROPOSALS_PREFIX));

export const emailProposalsAccount = (notification: AppNotification) =>
  notification.subject?.slice(EMAIL_PROPOSALS_PREFIX.length) || null;

export const askPage = (notification: AppNotification) => {
  const [prefix, first, second] = notification.subject?.split(':') ?? [];
  const taskId = prefix === 'board-question' ? first : second;
  return taskId ? `/MyHomeLab/Projects/${taskId}` : '/MyHomeLab/Docs';
};

const RESULT_PREFIX = 'update-result:';

export const appPage = (notification: AppNotification) => {
  if (notification.subject?.startsWith(RESULT_PREFIX)) {
    const [, , taskId] = notification.subject.split(':');
    if (taskId) return `/MyHomeLab/Projects/${taskId}`;
  }
  if (notification.kind === 'APP_UPDATE' && notification.serverConnectionId) {
    return `/MyHomeLab/Apps/Proxmox/${notification.serverConnectionId}`;
  }
  const page = notification.connectedAccount && APP_PAGES[notification.connectedAccount.provider];
  if (!page) return null;
  return `${page}/${notification.connectedAccountId}`;
};
