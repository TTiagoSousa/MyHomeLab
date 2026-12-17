/** Os tempos (minutos) que uma regra pode esperar antes de arquivar: 30 min, 1 h, 4 h e 6 h. */
export const EMAIL_RULE_ARCHIVE_MINUTES = [30, 60, 240, 360] as const;

export type EmailRuleArchiveMinutes = (typeof EMAIL_RULE_ARCHIVE_MINUTES)[number];

export const isEmailRuleArchiveMinutes = (value: unknown): value is EmailRuleArchiveMinutes =>
  EMAIL_RULE_ARCHIVE_MINUTES.includes(value as EmailRuleArchiveMinutes);
