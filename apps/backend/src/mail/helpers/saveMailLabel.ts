import { BadRequestException } from '@nestjs/common';
import { createLabelFull, patchLabelFull } from '../gmail/mailbox.client';
import { MailAccount } from './gmailAccountsFor';

/** As cores que o Gmail aceita nas etiquetas (fora desta lista ele recusa com 400). */
export const MAIL_LABEL_COLORS = [
  '#fb4c2f',
  '#ffad47',
  '#fad165',
  '#16a766',
  '#43d692',
  '#4a86e8',
  '#a479e2',
  '#f691b3',
];

/** Cria (sem labelId) ou muda o nome e a cor de uma etiqueta dele. */
export async function saveMailLabel(
  account: MailAccount,
  changes: { name?: string; color?: string | null },
  labelId?: string,
): Promise<{ id: string; name: string }> {
  const name = changes.name?.trim();
  if (changes.name !== undefined && !name) {
    throw new BadRequestException('A etiqueta precisa de um nome.');
  }
  if (!labelId && !name) {
    throw new BadRequestException('A etiqueta precisa de um nome.');
  }
  if (changes.color && !MAIL_LABEL_COLORS.includes(changes.color)) {
    throw new BadRequestException('Essa cor não existe no Gmail.');
  }
  const token = await account.token();
  try {
    const label = labelId
      ? await patchLabelFull(token, labelId, { name, color: changes.color })
      : await createLabelFull(token, name ?? '', changes.color ?? null);
    return { id: label.id, name: label.name };
  } catch (error) {
    throw new BadRequestException(
      error instanceof Error ? error.message : String(error),
    );
  }
}
