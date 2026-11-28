import { BadRequestException } from '@nestjs/common';

/** As chaves dos cron jobs do Gmail (um de cada por conta). */
export const EMAIL_CRON_JOBS = {
  rulesDoc: 'gmail.rules_doc',
  summary: 'gmail.summary',
  ruleProposals: 'gmail.rule_proposals',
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
