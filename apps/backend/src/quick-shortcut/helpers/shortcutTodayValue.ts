import { QuickShortcut } from 'src/generated/prisma/client/client';
import { QuickShortcutTotals } from '../repositories/quick-shortcut-repository';

type ShortcutConfig = { presetId?: string; itemId?: string };

/**
 * O número do atalho hoje: as doses daquele consumo, os ml de água (toda, não
 * só os deste atalho), o peso de hoje ou o humor de hoje. Sem nada, null.
 */
export function shortcutTodayValue(
  shortcut: Pick<QuickShortcut, 'kind' | 'config'>,
  totals: QuickShortcutTotals,
): number | null {
  switch (shortcut.kind) {
    case 'INTAKE': {
      const config = (shortcut.config ?? {}) as ShortcutConfig;
      const doses = totals.intakes
        .filter((entry) =>
          config.presetId
            ? entry.presetId === config.presetId
            : Boolean(config.itemId) && entry.itemId === config.itemId,
        )
        .reduce((sum, entry) => sum + entry.quantity, 0);
      return doses ? Math.round(doses * 100) / 100 : null;
    }
    case 'WATER':
      return totals.waterMl || null;
    case 'WEIGHT':
      return totals.weightKg;
    case 'MOOD':
      return totals.mood?.mood ?? null;
  }
}
