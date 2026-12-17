import { EmailRule } from 'src/generated/prisma/client/client';

type RetentionRule = Pick<
  EmailRule,
  | 'removeFromInboxAfterDays'
  | 'removeFromInboxAfterMinutes'
  | 'removeOnlyIfRead'
>;

/**
 * A pesquisa dos emails que a regra tira da caixa de entrada nesta volta. O `older_than:`
 * do Gmail s� conta dias, por isso os minutos v�o com `before:<segundos epoch>`: um email
 * s� sai quando j� tem essa idade, e a volta seguinte apanha os que entretanto l� chegarem.
 * Com in:inbox, um email j� arquivado n�o volta a contar.
 */
export function inboxRetentionQuery(rule: RetentionRule, now = new Date()) {
  let query = 'in:inbox';
  if (rule.removeFromInboxAfterMinutes != null) {
    const cutoff = Math.floor(
      (now.getTime() - rule.removeFromInboxAfterMinutes * 60_000) / 1000,
    );
    query += ` before:${cutoff}`;
  } else if (rule.removeFromInboxAfterDays != null) {
    query += ` older_than:${rule.removeFromInboxAfterDays}d`;
  }
  if (rule.removeOnlyIfRead) query += ' is:read';
  return query;
}

/** "30 min", "1 h", "4 h": como os minutos de espera aparecem no texto. */
export function archiveMinutesLabel(minutes: number) {
  return minutes < 60 ? `${minutes} min` : `${minutes / 60} h`;
}

/** Quando a regra arquiva, por extenso: "ao fim de 1 h", "ao fim de 3 dias" ou nada (logo). */
export function archiveDelayText(
  rule: Pick<
    EmailRule,
    'removeFromInboxAfterDays' | 'removeFromInboxAfterMinutes'
  >,
) {
  if (rule.removeFromInboxAfterMinutes != null)
    return `ao fim de ${archiveMinutesLabel(rule.removeFromInboxAfterMinutes)}`;
  if (rule.removeFromInboxAfterDays != null)
    return `ao fim de ${rule.removeFromInboxAfterDays} ${rule.removeFromInboxAfterDays === 1 ? 'dia' : 'dias'}`;
  return '';
}
