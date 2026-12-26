import { NotFoundException } from '@nestjs/common';
import { QuickShortcutRepository } from '../repositories/quick-shortcut-repository';

export async function findQuickShortcut(
  id: string,
  userId: string,
  repository: Pick<QuickShortcutRepository, 'findById'>,
) {
  const shortcut = await repository.findById(id);
  if (!shortcut || shortcut.userId !== userId)
    throw new NotFoundException('Atalho não encontrado');
  return shortcut;
}
