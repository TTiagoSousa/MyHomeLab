import { templateFilter } from './templateFilter';

/** Os dados de cada nó que já correu, por id do nó. */
export type RunOutputs = Record<string, Record<string, unknown>>;

/**
 * Uma ficha: "{{no.campo}}", com pontos para dentro ("{{ler.emails.0.subject}}") e
 * filtros opcionais separados por "|" ("{{ler.emails | count}}", "{{x.at | date:"dd/MM"}}").
 */
export const TOKEN_SOURCE = String.raw`\{\{\s*([\w-]+)\.([\w.]+)((?:\s*\|\s*[a-z]+(?:\s*:\s*(?:"[^"]*"|'[^']*'))?)*)\s*\}\}`;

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
        ? (value as Record<string, unknown>)[key]
        : undefined;
  }
  for (const match of filters.matchAll(FILTER)) {
    value = templateFilter(value, match[1], match[2] ?? match[3]);
  }
  return value;
}
