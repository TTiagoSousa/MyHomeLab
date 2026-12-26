import { BadRequestException } from '@nestjs/common';
import { CreateQuickShortcutDto } from '../dto/create-quick-shortcut.dto';
import { MAX_QUICK_SHORTCUTS } from '../quick-shortcut.constants';
import { QuickShortcutRepository } from '../repositories/quick-shortcut-repository';
import { normalizeShortcutConfig } from './normalizeShortcutConfig';
import { toQuickShortcutView } from './toQuickShortcutView';

/** Um atalho novo, no fim da lista. */
export async function createQuickShortcut(
  dto: CreateQuickShortcutDto,
  userId: string,
  repository: Pick<
    QuickShortcutRepository,
    'findAllByUser' | 'maxPosition' | 'create' | 'findIntakeItem'
  >,
) {
  const existing = await repository.findAllByUser(userId);
  if (existing.length >= MAX_QUICK_SHORTCUTS) {
    throw new BadRequestException(
      `Já tens ${MAX_QUICK_SHORTCUTS} atalhos. Apaga um antes de criar outro.`,
    );
  }
  const config = await normalizeShortcutConfig(
    dto.kind,
    dto.config,
    userId,
    repository,
  );
  const last = await repository.maxPosition(userId);
  const shortcut = await repository.create({
    userId,
    kind: dto.kind,
    label: dto.label?.trim() || null,
    icon: dto.icon,
    config,
    position: last === null ? 0 : last + 1,
  });
  return toQuickShortcutView(shortcut);
}
