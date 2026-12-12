/** O nome de uma etiqueta: sem espaços a mais, no máximo 40 caracteres. */
export const tagName = (value: unknown): string =>
  typeof value === 'string'
    ? value.trim().replace(/\s+/g, ' ').slice(0, 40)
    : '';

/** O ícone: o nome de um ícone Lucide (ex.: "shield", "hard-drive"); senão "tag". */
export const tagIcon = (value: unknown): string =>
  typeof value === 'string' &&
  /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value) &&
  value.length <= 40
    ? value
    : 'tag';
