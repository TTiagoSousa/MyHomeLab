import { parseLooseDate } from './parseLooseDate';

const DATE_PARTS = /yyyy|yy|MM|dd|HH|mm|ss/g;

const isEmpty = (value: unknown) =>
  value === undefined ||
  value === null ||
  value === '' ||
  (Array.isArray(value) && value.length === 0);

const asString = (value: unknown): string => {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  return JSON.stringify(value);
};

/** A data na hora de Lisboa, com o formato ("dd/MM HH:mm", "yyyy-MM-dd"…). */
const formatDate = (value: unknown, format: string): string => {
  const date =
    typeof value === 'number'
      ? new Date(value)
      : typeof value === 'string'
        ? parseLooseDate(value)
        : null;
  if (!date || Number.isNaN(date.getTime())) return asString(value);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Lisbon',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  const tokens: Record<string, string> = {
    yyyy: parts.year,
    yy: parts.year.slice(-2),
    MM: parts.month,
    dd: parts.day,
    HH: parts.hour,
    mm: parts.minute,
    ss: parts.second,
  };
  return (format || 'dd/MM/yyyy HH:mm').replace(
    DATE_PARTS,
    (token) => tokens[token],
  );
};

/**
 * Um filtro de uma ficha ("{{ler.emails | count}}"): count, join:", ", default:"…",
 * json, date:"dd/MM HH:mm", first, upper e lower. Um filtro que não existe não muda nada.
 */
export function templateFilter(
  value: unknown,
  name: string,
  arg: string | undefined,
): unknown {
  switch (name) {
    case 'count':
      if (Array.isArray(value)) return value.length;
      if (typeof value === 'string') return value.length;
      if (typeof value === 'object' && value !== null)
        return Object.keys(value).length;
      return 0;
    case 'join':
      return Array.isArray(value)
        ? value.map(asString).join(arg ?? ', ')
        : asString(value);
    case 'default':
      return isEmpty(value) ? (arg ?? '') : value;
    case 'json':
      return JSON.stringify(value ?? null, null, 2);
    case 'date':
      return formatDate(value, arg ?? '');
    case 'first':
      return Array.isArray(value) ? value[0] : value;
    case 'upper':
      return asString(value).toUpperCase();
    case 'lower':
      return asString(value).toLowerCase();
    default:
      return value;
  }
}
