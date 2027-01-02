/** O dia da semana de um dia ("2027-01-04"), com 0 = segunda … 6 = domingo. */
export function weekdayOf(day: string): number {
  return (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
}
