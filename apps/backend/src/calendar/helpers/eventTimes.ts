import { BadRequestException } from '@nestjs/common';

const DAY_MS = 86_400_000;

/** O dia de um texto ISO ou AAAA-MM-DD, à meia-noite UTC. */
const dayOf = (value: string | Date) => {
  const text = value instanceof Date ? value.toISOString() : value;
  const day = text.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day))
    throw new BadRequestException('Data inválida.');
  return new Date(`${day}T00:00:00.000Z`);
};

/**
 * O início e o fim como ficam guardados. De dia inteiro: dias à meia-noite UTC, o fim
 * exclusivo e pelo menos um dia depois do início. Com hora: o fim não fica antes do início.
 */
export function eventTimes(
  start: string | Date,
  end: string | Date,
  allDay: boolean,
): { startAt: Date; endAt: Date } {
  if (allDay) {
    const startAt = dayOf(start);
    let endAt = dayOf(end);
    if (endAt <= startAt) endAt = new Date(startAt.getTime() + DAY_MS);
    return { startAt, endAt };
  }
  const startAt = new Date(start);
  const endAt = new Date(end);
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime()))
    throw new BadRequestException('Data inválida.');
  if (endAt < startAt)
    throw new BadRequestException('O fim não pode ser antes do início.');
  return { startAt, endAt };
}
