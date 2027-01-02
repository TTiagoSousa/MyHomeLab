/** Os minutos de uma sessão; a que ainda corre conta até agora. */
export function sessionMinutes(
  session: { startAt: Date; endAt: Date | null },
  now: Date,
): number {
  const end = session.endAt ?? now;
  return Math.max(0, (end.getTime() - session.startAt.getTime()) / 60_000);
}
