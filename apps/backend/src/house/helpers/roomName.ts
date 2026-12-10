import { BadRequestException } from '@nestjs/common';

// Nome com espaços à volta contaria como outro no @@unique([houseId, name]).
export function roomName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw new BadRequestException('Dá um nome à divisão.');
  return trimmed;
}
