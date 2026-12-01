import { BadRequestException } from '@nestjs/common';

// Nome com espaços à volta contaria como outro no @@unique([userId, name]);
// morada vazia guarda-se como null, para a interface não mostrar uma linha em branco.
export function normalizeHouseInput(input: {
  name?: string;
  address?: string | null;
}): { name?: string; address?: string | null } {
  const out: { name?: string; address?: string | null } = {};
  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name) throw new BadRequestException('Dá um nome à casa.');
    out.name = name;
  }
  if (input.address !== undefined) {
    const address = input.address?.trim() ?? '';
    out.address = address || null;
  }
  return out;
}
