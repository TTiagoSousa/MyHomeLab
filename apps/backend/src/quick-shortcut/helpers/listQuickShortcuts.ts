import { localToday } from 'src/health/helpers/localToday';
import { DEFAULT_QUICK_SHORTCUTS } from '../quick-shortcut.constants';
import { QuickShortcutRepository } from '../repositories/quick-shortcut-repository';
import { toQuickShortcutView } from './toQuickShortcutView';

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Os atalhos dele com o que já registou hoje (`today` é o dia local do
 * telemóvel; sem ele, o de Portugal). Quem não tem nenhum fica com os de
 * origem — também depois de apagar todos, que um ecrã vazio não serve de nada.
 */
export async function listQuickShortcuts(
  userId: string,
  today: string | undefined,
  repository: Pick<
    QuickShortcutRepository,
    'findAllByUser' | 'createMany' | 'totalsOf'
  >,
) {
  let shortcuts = await repository.findAllByUser(userId);
  if (!shortcuts.length) {
    await repository.createMany(
      DEFAULT_QUICK_SHORTCUTS.map((shortcut, position) => ({
        userId,
        position,
        kind: shortcut.kind,
        label: null,
        icon: shortcut.icon,
        config: { ...shortcut.config },
      })),
    );
    shortcuts = await repository.findAllByUser(userId);
  }

  const day = today && DAY_PATTERN.test(today) ? today : localToday();
  const totals = await repository.totalsOf(
    userId,
    new Date(`${day}T00:00:00Z`),
  );
  return {
    day,
    shortcuts: shortcuts.map((shortcut) =>
      toQuickShortcutView(shortcut, totals),
    ),
    mood: totals.mood,
    lastWeightKg: totals.lastWeightKg,
  };
}
