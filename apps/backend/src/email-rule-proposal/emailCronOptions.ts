import { BadRequestException } from '@nestjs/common';

/** As chaves dos cron jobs do Gmail (um de cada por conta). */
export const EMAIL_CRON_JOBS = {
  rulesDoc: 'gmail.rules_doc',
  summary: 'gmail.summary',
  ruleProposals: 'gmail.rule_proposals',
  rulesRun: 'gmail.rules_run',
} as const;

/** "Regras para um documento": o documento onde as regras da conta ficam escritas. */
export interface RulesDocOptions {
  docId: string | null;
}

/** Valida as opções; ao ligar, o documento é obrigatório. */
export function rulesDocOptions(
  raw: unknown,
  enabling: boolean,
): RulesDocOptions {
  const value =
    typeof raw === 'object' && raw !== null
      ? (raw as Record<string, unknown>).docId
      : null;
  const docId = typeof value === 'string' && value.trim() ? value.trim() : null;
  if (enabling && !docId)
    throw new BadRequestException('Escolhe o documento onde ficam as regras.');
  return { docId };
}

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
