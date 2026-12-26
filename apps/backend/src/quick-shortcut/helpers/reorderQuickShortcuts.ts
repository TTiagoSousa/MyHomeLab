import { BadRequestException } from '@nestjs/common';
import { QuickShortcutRepository } from '../repositories/quick-shortcut-repository';
import { toQuickShortcutView } from './toQuickShortcutView';

/**
 * A ordem nova tem de trazer todos os atalhos dele, cada um uma vez: uma lista
 * parcial (outro telemóvel acabou de criar um) deixava posições repetidas.
 */
export async function reorderQuickShortcuts(
  ids: string[],
  userId: string,
  repository: Pick<QuickShortcutRepository, 'findAllByUser' | 'setPositions'>,
) {
  const shortcuts = await repository.findAllByUser(userId);
  const owned = new Set(shortcuts.map((shortcut) => shortcut.id));
  const unique = new Set(ids);
  if (
    unique.size !== ids.length ||
    ids.length !== owned.size ||
    ids.some((id) => !owned.has(id))
  ) {
    throw new BadRequestException(
      'A lista mudou entretanto. Atualiza os atalhos e volta a ordenar.',
    );
  }
  await repository.setPositions(ids);
  const position = new Map(ids.map((id, index) => [id, index]));
  return shortcuts
    .map((shortcut) => ({ ...shortcut, position: position.get(shortcut.id)! }))
    .sort((a, b) => a.position - b.position)
    .map((shortcut) => toQuickShortcutView(shortcut));
}
