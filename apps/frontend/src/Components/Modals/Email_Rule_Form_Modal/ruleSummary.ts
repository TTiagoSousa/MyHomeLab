import type { TFunction } from 'i18next';
import { timingMinutes, type Rule_Form } from './ruleForm';

const quoted = (values: string[]) => values.map((value) => `"${value}"`).join(', ');

export const ruleSummary = (form: Rule_Form, t: TFunction): string => {
  const conditions = [
    form.fromContains.length ? t('summary.from', { values: quoted(form.fromContains) }) : null,
    form.subjectContains.length ? t('summary.subject', { values: quoted(form.subjectContains) }) : null,
    form.keywords.length ? t('summary.keywords', { values: quoted(form.keywords) }) : null,
  ].filter((part): part is string => Boolean(part));
  const filters = [
    form.excludeKeywords.length ? t('summary.exclude', { values: quoted(form.excludeKeywords) }) : null,
    form.hasAttachment === 'yes' ? t('summary.withAttachment') : form.hasAttachment === 'no' ? t('summary.withoutAttachment') : null,
    form.mailKind === 'BULK' ? t('summary.bulk') : form.mailKind === 'DIRECT' ? t('summary.direct') : null,
  ].filter((part): part is string => Boolean(part));

  const joiner = form.conditionLogic === 'ANY' ? t('summary.or') : t('summary.and');
  const when = [conditions.length ? conditions.join(joiner) : t('summary.everything'), ...filters].join(', ');

  const paths = form.labelPaths.map((entry) => entry.path.trim()).filter(Boolean);
  const actions = [
    paths.length ? t('summary.labels', { count: paths.length, values: paths.join(', ') }) : null,
    form.removeFromInbox
      ? timingMinutes(form.inboxTiming) !== null
        ? t('summary.archiveAfterTime', { time: t(`summary.archiveTimes.${form.inboxTiming}`) })
        : form.inboxTiming === 'after_days' && form.removeAfterDays.trim()
          ? t('summary.archiveAfter', { days: form.removeAfterDays.trim() })
          : t('summary.archive')
      : null,
    form.markAsRead ? t('summary.read') : null,
    form.markAsImportant ? t('summary.important') : null,
    form.markAsStarred ? t('summary.star') : null,
  ].filter((part): part is string => Boolean(part));
  const does = actions.length ? actions.join(', ') : t('summary.nothing');

  return t('summary.line', { when, does }) + (form.stopProcessing ? ` ${t('summary.stop')}` : '');
};
