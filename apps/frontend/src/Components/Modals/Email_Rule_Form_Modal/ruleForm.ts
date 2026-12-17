import { EMAIL_RULE_ARCHIVE_MINUTES, emailRuleAutoName, isEmailRuleArchiveMinutes } from '@myhomelab/shared';
import type { EmailRulePayload } from '../../../Hooks/EmailRule/useEmailRule';
import type {
  ConditionLogic,
  EmailRule,
  EmailRuleLabelPath,
  MailKind,
  MatchType,
} from '../../../Hooks/EmailRule/useEmailRules';

export type Attachment_Choice = 'any' | 'yes' | 'no';
export type Inbox_Timing = 'immediate' | 'after_days' | `${(typeof EMAIL_RULE_ARCHIVE_MINUTES)[number]}`;

export const INBOX_TIMINGS: Inbox_Timing[] = ['immediate', ...EMAIL_RULE_ARCHIVE_MINUTES.map((minutes) => `${minutes}` as const), 'after_days'];

const timingOf = (rule: EmailRule | null): Inbox_Timing =>
  isEmailRuleArchiveMinutes(rule?.removeFromInboxAfterMinutes)
    ? `${rule.removeFromInboxAfterMinutes}`
    : rule?.removeFromInboxAfterDays != null
      ? 'after_days'
      : 'immediate';

export const timingMinutes = (timing: Inbox_Timing): number | null =>
  timing === 'immediate' || timing === 'after_days' ? null : Number(timing);

export interface Rule_Form {
  name: string;
  conditionLogic: ConditionLogic;
  fromContains: string[];
  subjectContains: string[];
  keywords: string[];
  excludeKeywords: string[];
  matchType: MatchType;
  mailKind: MailKind;
  hasAttachment: Attachment_Choice;
  markAsRead: boolean;
  markAsImportant: boolean;
  markAsStarred: boolean;
  stopProcessing: boolean;
  removeFromInbox: boolean;
  inboxTiming: Inbox_Timing;
  removeAfterDays: string;
  removeOnlyIfRead: boolean;
  markAsReadOnRemove: boolean;
  starredExpiresAfterDays: string;
  importantExpiresAfterDays: string;
  importantExpiresOnStar: boolean;
  labelPaths: EmailRuleLabelPath[];
}

const days = (value: number | null | undefined) => (value === null || value === undefined ? '' : String(value));

const fromDays = (value: string): number | null => {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Math.round(Number(trimmed));
  return Number.isNaN(parsed) || parsed < 1 ? null : parsed;
};

export const emptyLabelPath = (): EmailRuleLabelPath => ({ path: '', labelMode: 'ALL_LEVELS' });

export const toRuleForm = (rule: EmailRule | null): Rule_Form => ({
  name: rule && rule.name !== emailRuleAutoName(rule) ? rule.name : '',
  conditionLogic: rule?.conditionLogic ?? 'ALL',
  fromContains: rule?.fromContains ?? [],
  subjectContains: rule?.subjectContains ?? [],
  keywords: rule?.keywords ?? [],
  excludeKeywords: rule?.excludeKeywords ?? [],
  matchType: rule?.matchType ?? 'CONTAINS',
  mailKind: rule?.mailKind ?? 'ANY',
  hasAttachment: rule?.hasAttachment === true ? 'yes' : rule?.hasAttachment === false ? 'no' : 'any',
  markAsRead: rule?.markAsRead ?? false,
  markAsImportant: rule?.markAsImportant ?? false,
  markAsStarred: rule?.markAsStarred ?? false,
  stopProcessing: rule?.stopProcessing ?? false,
  removeFromInbox: rule?.removeFromInbox ?? false,
  inboxTiming: timingOf(rule),
  removeAfterDays: days(rule?.removeFromInboxAfterDays),
  removeOnlyIfRead: rule?.removeOnlyIfRead ?? false,
  markAsReadOnRemove: rule?.markAsReadOnRemove ?? false,
  starredExpiresAfterDays: days(rule?.starredExpiresAfterDays),
  importantExpiresAfterDays: days(rule?.importantExpiresAfterDays),
  importantExpiresOnStar: rule?.importantExpiresOnStar ?? false,
  labelPaths: rule?.labelPaths?.length ? rule.labelPaths : [emptyLabelPath()],
});

export const toRulePayload = (form: Rule_Form): EmailRulePayload => ({
  name: form.name.trim(),
  conditionLogic: form.conditionLogic,
  fromContains: form.fromContains,
  subjectContains: form.subjectContains,
  keywords: form.keywords,
  excludeKeywords: form.excludeKeywords,
  matchType: form.matchType,
  mailKind: form.mailKind,
  hasAttachment: form.hasAttachment === 'any' ? null : form.hasAttachment === 'yes',
  markAsRead: form.markAsRead,
  markAsImportant: form.markAsImportant,
  markAsStarred: form.markAsStarred,
  stopProcessing: form.stopProcessing,
  removeFromInbox: form.removeFromInbox,
  removeFromInboxAfterDays: form.removeFromInbox && form.inboxTiming === 'after_days' ? fromDays(form.removeAfterDays) : null,
  removeFromInboxAfterMinutes: form.removeFromInbox ? timingMinutes(form.inboxTiming) : null,
  removeOnlyIfRead: form.removeOnlyIfRead,
  markAsReadOnRemove: form.markAsReadOnRemove,
  starredExpiresAfterDays: fromDays(form.starredExpiresAfterDays),
  importantExpiresAfterDays: fromDays(form.importantExpiresAfterDays),
  importantExpiresOnStar: form.importantExpiresOnStar,
  labelPaths: form.labelPaths
    .map((entry) => ({ path: entry.path.trim(), labelMode: entry.labelMode }))
    .filter((entry) => entry.path.length > 0),
});

export type Rule_Shortcut = 'archiveAndRead' | 'archiveOnly' | 'readOnly';

export const SHORTCUTS: Rule_Shortcut[] = ['archiveAndRead', 'archiveOnly', 'readOnly'];

export const activeShortcut = (form: Rule_Form): Rule_Shortcut | null =>
  form.removeFromInbox && form.markAsRead
    ? 'archiveAndRead'
    : form.removeFromInbox
      ? 'archiveOnly'
      : form.markAsRead
        ? 'readOnly'
        : null;

export const applyShortcut = (form: Rule_Form, shortcut: Rule_Shortcut): Partial<Rule_Form> => {
  if (activeShortcut(form) === shortcut) return { removeFromInbox: false, markAsRead: false };
  return {
    removeFromInbox: shortcut !== 'readOnly',
    markAsRead: shortcut !== 'archiveOnly',
  };
};

export const duplicateRules = (form: Rule_Form, others: EmailRule[]) => {
  const senders = form.fromContains.map((value) => value.toLowerCase());
  if (!senders.length) return [];
  return others
    .map((rule) => ({
      rule,
      senders: rule.fromContains.filter((value) => senders.includes(value.toLowerCase())),
    }))
    .filter((entry) => entry.senders.length > 0);
};
