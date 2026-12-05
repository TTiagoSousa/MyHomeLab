export const CONDITION_OPS = [
  'equals',
  'not_equals',
  'contains',
  'not_contains',
  'gt',
  'gte',
  'lt',
  'lte',
  'empty',
  'not_empty',
] as const;

export type ConditionOp = (typeof CONDITION_OPS)[number];

/** As marcas dos acentos depois do NFD (U+0300 a U+036F). */
const ACCENTS = new RegExp(
  `[${String.fromCharCode(0x300)}-${String.fromCharCode(0x36f)}]`,
  'g',
);

/** Sem maiúsculas nem acentos: "Não", "nao" e "NÃO" são o mesmo. */
const plain = (value: string) =>
  value.normalize('NFD').replace(ACCENTS, '').trim().toLowerCase();

/** Vazio: sem texto, lista vazia ou objeto vazio (um "0" é um valor, não vazio). */
const EMPTY_VALUES = ['', '[]', '{}'];

/** O nó "Se": compara o valor (já com as fichas trocadas) com o que ele escreveu. */
export function evaluateCondition(
  value: string,
  op: ConditionOp,
  compare: string,
): boolean {
  const left = plain(value);
  const right = plain(compare);
  const a = Number(left.replace(',', '.'));
  const b = Number(right.replace(',', '.'));
  const numbers =
    left !== '' && right !== '' && Number.isFinite(a) && Number.isFinite(b);
  switch (op) {
    case 'equals':
      return numbers ? a === b : left === right;
    case 'not_equals':
      return numbers ? a !== b : left !== right;
    case 'contains':
      return left.includes(right);
    case 'not_contains':
      return !left.includes(right);
    case 'gt':
      return numbers && a > b;
    case 'gte':
      return numbers && a >= b;
    case 'lt':
      return numbers && a < b;
    case 'lte':
      return numbers && a <= b;
    case 'empty':
      return EMPTY_VALUES.includes(left);
    case 'not_empty':
      return !EMPTY_VALUES.includes(left);
  }
}
