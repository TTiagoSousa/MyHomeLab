/**
 * As chaves dos cron jobs do Gmail (um de cada por conta). Correr as regras e escrevê-las
 * num documento já não são cron jobs: é um workflow (nó Gmail "rules.run" / "rules.doc").
 */
export const EMAIL_CRON_JOBS = {
  summary: 'gmail.summary',
  ruleProposals: 'gmail.rule_proposals',
} as const;

/** "Propostas de regras": implantar sozinho (`auto`) ou esperar que ele aceite (`approve`). */
export type RuleProposalsMode = 'auto' | 'approve';

export interface RuleProposalsOptions {
  mode: RuleProposalsMode;
}

/** Valida as opções; sem modo (ou com um que não existe), espera que ele aceite. */
export function ruleProposalsOptions(raw: unknown): RuleProposalsOptions {
  const value =
    typeof raw === 'object' && raw !== null
      ? (raw as Record<string, unknown>).mode
      : null;
  return { mode: value === 'auto' ? 'auto' : 'approve' };
}

/** O assunto do aviso "Precisa de ti" com as propostas pendentes de uma conta. */
export const proposalsSubject = (accountId: string) =>
  `email-rule-proposals:${accountId}`;
