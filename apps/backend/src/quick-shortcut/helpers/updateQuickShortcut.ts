import { Prisma } from 'src/generated/prisma/client/client';
import { UpdateQuickShortcutDto } from '../dto/update-quick-shortcut.dto';
import { QuickShortcutRepository } from '../repositories/quick-shortcut-repository';
import { findQuickShortcut } from './findQuickShortcut';
import { normalizeShortcutConfig } from './normalizeShortcutConfig';
import { toQuickShortcutView } from './toQuickShortcutView';

/**
 * Muda só o que vier. Mudar o tipo sem config verifica-o com o config vazio:
 * um atalho de água novo tem de dizer os ml.
 */
export async function updateQuickShortcut(
  id: string,
  dto: UpdateQuickShortcutDto,
  userId: string,
  repository: Pick<
    QuickShortcutRepository,
    'findById' | 'update' | 'findIntakeItem'
  >,
) {
  const current = await findQuickShortcut(id, userId, repository);
  const kind = dto.kind ?? current.kind;
  const kindChanged = kind !== current.kind;
  const config =
    dto.config !== undefined || kindChanged
      ? await normalizeShortcutConfig(
          kind,
          dto.config ??
            (kindChanged ? {} : (current.config as Prisma.JsonObject)),
          userId,
          repository,
        )
      : undefined;

  const shortcut = await repository.update(id, {
    ...(dto.kind !== undefined ? { kind } : {}),
    ...(dto.label !== undefined ? { label: dto.label?.trim() || null } : {}),
    ...(dto.icon !== undefined ? { icon: dto.icon } : {}),
    ...(config !== undefined ? { config } : {}),
  });
  return toQuickShortcutView(shortcut);
}
