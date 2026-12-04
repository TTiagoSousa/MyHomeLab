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

function fullAutoName(fields: EmailRuleAutoNameFields): string {
  const path = (fields.labelPaths ?? [])
    .map((entry) => entry.path)
    .join('  •  ');
  if (path) return path;

  if (fields.fromContains?.length)
    return `De: ${fields.fromContains.join(', ')}`;
  if (fields.subjectContains?.length)
    return `Assunto: ${fields.subjectContains.join(', ')}`;
  if (fields.mailKind === 'BULK') return 'Publicidade e newsletters';

  return 'Nova regra';
}

/** Nunca passa do tamanho máximo do nome (o mesmo do DTO): corta e acaba em "…". */
export function emailRuleAutoName(fields: EmailRuleAutoNameFields): string {
  const name = fullAutoName(fields);
  return name.length > EMAIL_RULE_NAME_MAX_LENGTH
    ? `${name.slice(0, EMAIL_RULE_NAME_MAX_LENGTH - 1).trimEnd()}…`
    : name;
}
