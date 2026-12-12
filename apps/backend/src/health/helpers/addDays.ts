const DAY_MS = 24 * 60 * 60 * 1000;

/** Soma (ou tira) dias a um dia AAAA-MM-DD, sem passar pela hora local. */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}
