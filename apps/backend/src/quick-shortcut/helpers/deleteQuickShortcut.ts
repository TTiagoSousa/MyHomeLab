import { QuickShortcutRepository } from '../repositories/quick-shortcut-repository';
import { findQuickShortcut } from './findQuickShortcut';

/** Apaga o atalho; o que já se registou com ele fica. */
export async function deleteQuickShortcut(
  id: string,
  userId: string,
  repository: Pick<QuickShortcutRepository, 'findById' | 'delete'>,
) {
  await findQuickShortcut(id, userId, repository);
  await repository.delete(id);
}
