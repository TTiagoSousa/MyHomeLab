import { lisbonInstant } from 'src/utils/lisbonTime';

/**
 * Uma data num texto: ISO ("2026-12-11", "2026-12-11T10:00:00Z"), à portuguesa
 * ("11/12/2026", "11-12-2026 10:30", sem fuso = hora de Lisboa) ou o formato dos emails
 * ("Thu, 11 Dec 2026 10:00:00 +0000"). Um número não é data (compara-se como número).
 * Não é data: null.
 */
export function parseLooseDate(value: string): Date | null {
  const text = value.trim();
  if (!text || /^[-+]?[\d.,\s]+$/.test(text)) return null;
  const local =
    /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ T,]+(\d{1,2}):(\d{2})(?::\d{2})?)?$/.exec(
      text,
    );
  if (local) {
    const [, day, month, year, hour = '0', minute = '00'] = local;
    if (Number(month) > 12 || Number(day) > 31) return null;
    return lisbonInstant(
      `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`,
      `${hour.padStart(2, '0')}:${minute}`,
    );
  }
  const isoLocal =
    /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?)?$/.exec(
      text,
    );
  if (isoLocal) return lisbonInstant(isoLocal[1], isoLocal[2] ?? '00:00');
  if (!/^\d{4}-\d{2}-\d{2}T/.test(text) && !/[a-z]{3}/i.test(text)) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}
