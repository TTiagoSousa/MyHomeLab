import { emailRuleAutoName } from '@myhomelab/shared';
import { MailKind } from 'src/generated/prisma/client/client';

export interface RuleAutoNameFields {
  labelPaths?: { path: string }[];
  fromContains?: string[];
  subjectContains?: string[];
  mailKind?: MailKind;
}

/**
 * O nome que a regra tem quando ele não lhe dá um: o caminho das etiquetas, ou então a
 * condição, cortado ao tamanho máximo do nome. A lógica está no @myhomelab/shared para o
 * formulário do frontend reconhecer o mesmo nome.
 */
export function ruleAutoName(fields: RuleAutoNameFields): string {
  return emailRuleAutoName(fields);
}
