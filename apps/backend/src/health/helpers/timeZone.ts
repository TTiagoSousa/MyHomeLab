import { Logger } from '@nestjs/common';

const logger = new Logger('HealthTimeZone');
const warned = new Set<string>();

/** O desvio de um fuso IANA ("Europe/Lisbon") num instante, em minutos. */
const ianaOffset = (timeZone: string, at: number): number | null => {
  try {
    const name = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'longOffset',
    })
      .formatToParts(at)
      .find((part) => part.type === 'timeZoneName')?.value;
    if (name === 'GMT') return 0;
    const match = name?.match(/^GMT([+-])(\d{2}):(\d{2})$/);
    if (!match) return null;
    const minutes = Number(match[2]) * 60 + Number(match[3]);
    return match[1] === '-' ? -minutes : minutes;
  } catch {
    return null;
  }
};

/**
 * "+0100" → 60. A Huawei guarda o fuso de cada registo neste formato; aceita
 * também "+01:00", "+1", "UTC+0100", "Z" e, com o instante, um nome IANA. Um
 * formato desconhecido fica em UTC, mas com aviso no log (antes era em silêncio).
 */
export function offsetMinutes(
  timeZone: string | null | undefined,
  at: number = Date.now(),
): number {
  if (!timeZone) return 0;
  const value = timeZone.trim().replace(/^(UTC|GMT)(?=[+-]|$)/i, '');
  if (!value || value === 'Z') return 0;
  const match = value.match(/^([+-])(\d{1,2})(?::?(\d{2}))?$/);
  if (match) {
    const minutes = Number(match[2]) * 60 + Number(match[3] ?? 0);
    return match[1] === '-' ? -minutes : minutes;
  }
  const iana = ianaOffset(value, at);
  if (iana != null) return iana;
  if (!warned.has(timeZone)) {
    warned.add(timeZone);
    logger.warn(`Fuso desconhecido "${timeZone}": tratado como UTC.`);
  }
  return 0;
}

/** O instante na hora local do registo, para ler dia e hora com os getters UTC. */
export function toLocal(
  time: Date | number,
  timeZone: string | null | undefined,
): Date {
  const ms = typeof time === 'number' ? time : time.getTime();
  return new Date(ms + offsetMinutes(timeZone, ms) * 60_000);
}

/** O dia local de um instante, como "2026-09-22". */
export function localDay(
  time: Date | number,
  timeZone: string | null | undefined,
): string {
  return toLocal(time, timeZone).toISOString().slice(0, 10);
}

/** O minuto do dia (0–1439) de um instante, na hora local. */
export function localMinute(
  time: Date | number,
  timeZone: string | null | undefined,
): number {
  const local = toLocal(time, timeZone);
  return local.getUTCHours() * 60 + local.getUTCMinutes();
}
