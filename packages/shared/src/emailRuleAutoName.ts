/**
 * O nome que uma regra de email tem quando ele não lhe dá um: o caminho das etiquetas,
 * ou então a condição. Uma regra com este nome continua a segui-lo quando o caminho muda.
 *
 * O backend usa-o para dar e atualizar o nome; o frontend para esconder no formulário
 * um nome que é só o automático.
 */
export const EMAIL_RULE_NAME_MAX_LENGTH = 80;

export interface EmailRuleAutoNameFields {
  labelPaths?: { path: string }[];
  fromContains?: string[];
  subjectContains?: string[];
  mailKind?: string | null;
}

/**
 * Os textos fixos do nome automático. O nome guardado na base de dados usa sempre os
 * portugueses (o backend não sabe a língua da interface); o frontend reconhece-o e
 * mostra o equivalente na língua escolhida.
 */
export interface EmailRuleAutoNameTexts {
  from: string;
  subject: string;
  bulk: string;
  fallback: string;
}

export const EMAIL_RULE_AUTO_NAME_PT: EmailRuleAutoNameTexts = {
  from: 'De',
  subject: 'Assunto',
  bulk: 'Publicidade e newsletters',
  fallback: 'Nova regra',
};

function fullAutoName(
  fields: EmailRuleAutoNameFields,
  texts: EmailRuleAutoNameTexts,
): string {
  const path = (fields.labelPaths ?? [])
    .map((entry) => entry.path)
    .join('  •  ');
  if (path) return path;

  if (fields.fromContains?.length)
    return `${texts.from}: ${fields.fromContains.join(', ')}`;
  if (fields.subjectContains?.length)
    return `${texts.subject}: ${fields.subjectContains.join(', ')}`;
  if (fields.mailKind === 'BULK') return texts.bulk;

  return texts.fallback;
}

/** Nunca passa do tamanho máximo do nome (o mesmo do DTO): corta e acaba em "…". */
export function emailRuleAutoName(
  fields: EmailRuleAutoNameFields,
  texts: EmailRuleAutoNameTexts = EMAIL_RULE_AUTO_NAME_PT,
): string {
  const name = fullAutoName(fields, texts);
  return name.length > EMAIL_RULE_NAME_MAX_LENGTH
    ? `${name.slice(0, EMAIL_RULE_NAME_MAX_LENGTH - 1).trimEnd()}…`
    : name;
}
