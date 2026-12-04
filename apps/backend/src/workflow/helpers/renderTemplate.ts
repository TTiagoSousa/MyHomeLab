/** Os dados de cada nó que já correu, por id do nó. */
export type RunOutputs = Record<string, Record<string, unknown>>;

const valueText = (value: unknown): string => {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  return JSON.stringify(value);
};

/**
 * Troca as fichas "{{no.campo}}" pelo que esse nó deu (ex.: "{{ler.count}}"). Um nó ou
 * campo que não existe (o ramo não correu) fica vazio.
 */
export function renderTemplate(template: unknown, outputs: RunOutputs): string {
  if (typeof template !== 'string') return '';
  return template.replace(
    /\{\{\s*([\w-]+)\.([\w.]+)\s*\}\}/g,
    (_, node: string, path: string) => {
      let value: unknown = outputs[node];
      for (const key of path.split('.')) {
        value =
          value && typeof value === 'object'
            ? (value as Record<string, unknown>)[key]
            : undefined;
      }
      return valueText(value);
    },
  );
}
