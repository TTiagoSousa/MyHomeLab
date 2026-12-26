import { QuickShortcut } from 'src/generated/prisma/client/client';
import { QuickShortcutTotals } from '../repositories/quick-shortcut-repository';
import { shortcutTodayValue } from './shortcutTodayValue';

export function toQuickShortcutView(
  shortcut: QuickShortcut,
  totals?: QuickShortcutTotals,
) {
  return {
    id: shortcut.id,
    kind: shortcut.kind,
    label: shortcut.label,
    icon: shortcut.icon,
    config: shortcut.config,
    position: shortcut.position,
    today: totals ? shortcutTodayValue(shortcut, totals) : null,
  };
}
