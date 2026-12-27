import { localToday } from 'src/health/helpers/localToday';
import { DEFAULT_QUICK_SHORTCUTS } from '../quick-shortcut.constants';
import { QuickShortcutRepository } from '../repositories/quick-shortcut-repository';
import { toQuickShortcutView } from './toQuickShortcutView';

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Os atalhos dele com o que já registou hoje (`today` é o dia local do
 * telemóvel; sem ele, o de Portugal). Na primeira vez fica com os de origem;
 * depois disso, se apagar todos, fica sem nenhum (não voltam).
 */
export async function listQuickShortcuts(
  userId: string,
  today: string | undefined,
  repository: Pick<
    QuickShortcutRepository,
    'findAllByUser' | 'createMany' | 'totalsOf' | 'wasSeeded' | 'markSeeded'
  >,
) {
  let shortcuts = await repository.findAllByUser(userId);
  if (!shortcuts.length && !(await repository.wasSeeded(userId))) {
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
    await repository.markSeeded(userId);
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
