import type { TFunction } from 'i18next';
import type { EmailRulePayload } from '../../../Hooks/EmailRule/useEmailRule';

export const proposalConditions = (rule: EmailRulePayload, t: TFunction) =>
  [
    rule.fromContains?.length ? t('email:proposals.conditions.from', { values: rule.fromContains.join(', ') }) : null,
    rule.subjectContains?.length ? t('email:proposals.conditions.subject', { values: rule.subjectContains.join(', ') }) : null,
    rule.keywords?.length ? t('email:proposals.conditions.keywords', { values: rule.keywords.join(', ') }) : null,
    rule.mailKind && rule.mailKind !== 'ANY' ? t(`email:rules.mailKindTag.${rule.mailKind}`) : null,
  ].filter(Boolean);

export const proposalActions = (rule: EmailRulePayload, t: TFunction) => {
  const afterDays = rule.removeFromInboxAfterDays ?? null;
  const afterMinutes = rule.removeFromInboxAfterMinutes ?? null;
  return [
    ...(rule.labelPaths ?? []).map((entry) => t('email:proposals.actions.label', { path: entry.path })),
    rule.markAsRead ? t('email:proposals.actions.markAsRead') : null,
    rule.markAsImportant ? t('email:proposals.actions.markAsImportant') : null,
    rule.markAsStarred ? t('email:proposals.actions.markAsStarred') : null,
    rule.removeFromInbox
      ? afterMinutes != null
        ? t('email:proposals.actions.archiveAfterTime', { time: t(`email:summary.archiveTimes.${afterMinutes}`) })
        : afterDays != null
        ? t('email:proposals.actions.archiveAfter', { count: afterDays })
        : t('email:proposals.actions.archiveNow')
      : null,
    rule.removeFromInbox && rule.removeOnlyIfRead ? t('email:proposals.actions.onlyIfRead') : null,
    rule.markAsReadOnRemove ? t('email:proposals.actions.readOnArchive') : null,
    rule.starredExpiresAfterDays != null ? t('email:proposals.actions.starExpires', { count: rule.starredExpiresAfterDays }) : null,
    rule.importantExpiresAfterDays != null ? t('email:proposals.actions.importantExpires', { count: rule.importantExpiresAfterDays }) : null,
    rule.stopProcessing ? t('email:proposals.actions.stop') : null,
  ].filter(Boolean);
};
