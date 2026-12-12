import { templateFilter } from './templateFilter';

/** Os dados de cada nó que já correu, por id do nó. */
export type RunOutputs = Record<string, Record<string, unknown>>;

/**
 * Uma ficha: "{{no.campo}}", com pontos para dentro ("{{ler.emails.0.subject}}") e
 * filtros opcionais separados por "|" ("{{ler.emails | count}}", "{{x.at | date:"dd/MM"}}").
 * Os campos podem ter acentos, hífens e espaços ("{{extrair.Data de fim}}"). Usa-se
 * sempre com a flag `u` (`TOKEN_FLAGS`).
 */
export const TOKEN_SOURCE = String.raw`\{\{\s*([\w-]+)\.([\p{L}\p{N}_-]+(?:[. ][\p{L}\p{N}_-]+)*)((?:\s*\|\s*[a-z]+(?:\s*:\s*(?:"[^"]*"|'[^']*'))?)*)\s*\}\}`;
export const TOKEN_FLAGS = 'gu';

/** As marcas dos acentos depois do NFD (U+0300 a U+036F). */
const ACCENTS = new RegExp(
  `[${String.fromCharCode(0x300)}-${String.fromCharCode(0x36f)}]`,
  'g',
);

/** Um nome de campo sem acentos, maiúsculas, espaços nem hífens ("Data-de Fim" = "datadefim"). */
const plainKey = (key: string) =>
  key.normalize('NFD').replace(ACCENTS, '').replace(/[^\w]/g, '').toLowerCase();

/** O campo pelo nome exato, ou pelo nome sem acentos/espaços (o "Definir valores" tira-os). */
const field = (record: Record<string, unknown>, key: string): unknown => {
  if (key in record) return record[key];
  const wanted = plainKey(key);
  const found = Object.keys(record).find(
    (candidate) => plainKey(candidate) === wanted,
  );
  return found === undefined ? undefined : record[found];
};

const FILTER = /\|\s*([a-z]+)(?:\s*:\s*(?:"([^"]*)"|'([^']*)'))?/g;

/** O valor de uma ficha (antes de passar a texto): o campo do nó, depois dos filtros. */
export function resolveToken(
  outputs: RunOutputs,
  node: string,
  path: string,
  filters: string,
): unknown {
  let value: unknown = outputs[node];
  for (const key of path.split('.')) {
    value =
      value && typeof value === 'object'
        ? field(value as Record<string, unknown>, key.trim())
        : undefined;
  }
  for (const match of filters.matchAll(FILTER)) {
    value = templateFilter(value, match[1], match[2] ?? match[3]);
  }
  return value;
}
