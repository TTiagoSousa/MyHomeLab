import { EmailRuleFields } from '../repositories/email-rule-repository';

type RuleActions = Partial<
  Pick<
    EmailRuleFields,
    | 'markAsRead'
    | 'markAsImportant'
    | 'markAsStarred'
    | 'stopProcessing'
    | 'removeFromInbox'
    | 'starredExpiresAfterDays'
    | 'importantExpiresAfterDays'
    | 'importantExpiresOnStar'
  >
> & { labelPaths?: { path: string }[] | null };

/**
 * Se a regra faz alguma coisa aos emails que apanha. "Parar aqui" conta: é a regra que
 * deixa uns emails de fora das seguintes. Uma regra sem nada disto corria "sem erro" e
 * não mudava nenhum email.
 */
export function ruleHasAction(rule: RuleActions): boolean {
  return Boolean(
    rule.markAsRead ||
    rule.markAsImportant ||
    rule.markAsStarred ||
    rule.stopProcessing ||
    rule.removeFromInbox ||
    rule.starredExpiresAfterDays != null ||
    rule.importantExpiresAfterDays != null ||
    rule.importantExpiresOnStar ||
    rule.labelPaths?.some((entry) => entry.path.trim()),
  );
}
