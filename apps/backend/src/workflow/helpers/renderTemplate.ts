import {
  RunOutputs,
  TOKEN_FLAGS,
  TOKEN_SOURCE,
  resolveToken,
} from './templateToken';

export type { RunOutputs } from './templateToken';

const valueText = (value: unknown): string => {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  return JSON.stringify(value);
};

/**
 * Troca as fichas "{{no.campo}}" pelo que esse nó deu (ex.: "{{ler.count}}"), com os
 * filtros que tiverem ("{{ler.emails | count}}"). Um nó ou campo que não existe (o ramo
 * não correu) fica vazio. Com `wrap`, cada texto trocado passa por ele (ex.: a marca dos
 * dados de fora, quando o resultado vai para a IA); números e sim/não ficam como estão.
 */
export function renderTemplate(
  template: unknown,
  outputs: RunOutputs,
  wrap?: (text: string, node: string) => string,
): string {
  if (typeof template !== 'string') return '';
  return template.replace(
    new RegExp(TOKEN_SOURCE, TOKEN_FLAGS),
    (_, node: string, path: string, filters: string) => {
      const value = resolveToken(outputs, node, path, filters ?? '');
      const text = valueText(value);
      if (
        !wrap ||
        !text ||
        typeof value === 'number' ||
        typeof value === 'boolean'
      )
        return text;
      return wrap(text, node);
    },
  );
}
