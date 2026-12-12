/**
 * Um número escrito à portuguesa ou à inglesa: "1.234,56" e "1,234.56" dão 1234.56,
 * "3,5" dá 3.5, "1.234.567" e "1,234,567" dão 1234567. Com um só separador e sem mais
 * nada, a vírgula é decimal ("1,000" = 1, como em pt-PT) e o ponto também ("1.5").
 * Aceita espaços entre os milhares ("1 234,5"), sinal e "%" no fim. Não é número: null.
 */
export function parseLooseNumber(value: string): number | null {
  const text = value.trim().replace(/\s/g, '').replace(/%$/, '');
  if (!/^[-+]?(\d|[.,]\d)[\d.,]*$/.test(text)) return null;
  const lastComma = text.lastIndexOf(',');
  const lastDot = text.lastIndexOf('.');
  let normalized: string;
  if (lastComma >= 0 && lastDot >= 0) {
    const decimal = lastComma > lastDot ? ',' : '.';
    const thousands = decimal === ',' ? '.' : ',';
    normalized = text.split(thousands).join('').replace(decimal, '.');
  } else if (lastComma >= 0) {
    normalized =
      text.indexOf(',') !== lastComma
        ? text.split(',').join('')
        : text.replace(',', '.');
  } else if (lastDot >= 0 && text.indexOf('.') !== lastDot) {
    normalized = text.split('.').join('');
  } else {
    normalized = text;
  }
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(normalized)) return null;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}
