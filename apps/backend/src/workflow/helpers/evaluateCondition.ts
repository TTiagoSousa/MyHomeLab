import { parseLooseDate } from './parseLooseDate';
import { parseLooseNumber } from './parseLooseNumber';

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

/**
 * Os dois lados como números ("1.234,56", "3,5") ou, se não forem, como datas ("11/12/2026",
 * ISO, a data de um email) — em milissegundos. Nenhum dos dois: null.
 */
const comparable = (
  value: string,
  compare: string,
): [number, number] | null => {
  const a = parseLooseNumber(value);
  const b = parseLooseNumber(compare);
  if (a !== null && b !== null) return [a, b];
  const dateA = parseLooseDate(value);
  const dateB = parseLooseDate(compare);
  return dateA && dateB ? [dateA.getTime(), dateB.getTime()] : null;
};

/**
 * O nó "Se": compara o valor (já com as fichas trocadas) com o que ele escreveu. Números
 * e datas comparam-se pelo valor; o resto como texto, sem maiúsculas nem acentos. "Contém"
 * um texto vazio é falso (uma ficha vazia não faz tudo passar).
 */
export function evaluateCondition(
  value: string,
  op: ConditionOp,
  compare: string,
): boolean {
  const left = plain(value);
  const right = plain(compare);
  const pair = comparable(value, compare);
  const numbers = pair !== null;
  const [a, b] = pair ?? [0, 0];
  switch (op) {
    case 'equals':
      return numbers ? a === b : left === right;
    case 'not_equals':
      return numbers ? a !== b : left !== right;
    case 'contains':
      return right !== '' && left.includes(right);
    case 'not_contains':
      return right === '' || !left.includes(right);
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
