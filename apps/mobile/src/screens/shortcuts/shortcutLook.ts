import type { IconName } from '../../components/Icon';
import i18n from '../../i18n';
import { SHORTCUT_ICONS, type QuickShortcut, type ShortcutConfig, type ShortcutIcon, type ShortcutKind } from '../../api/shortcuts';

export const MOOD_FACES = ['😞', '🙁', '😐', '🙂', '😄'];

export const KIND_ICONS: Record<ShortcutKind, ShortcutIcon> = {
  INTAKE: 'coffee',
  WATER: 'water',
  WEIGHT: 'weight',
  MOOD: 'mood',
};

export const shortcutIcon = (icon: string): IconName => SHORTCUT_ICONS.find((name) => name === icon) ?? 'bolt';

const decimalSeparator = () => (i18n.language === 'en' ? '.' : ',');

export const formatNumber = (value: number, digits = 2) => {
  const factor = 10 ** digits;
  return String(Math.round(value * factor) / factor).replace('.', decimalSeparator());
};

export const parseNumber = (text: string) => {
  const cleaned = text.trim().replace(',', '.');
  return cleaned ? Number(cleaned) : Number.NaN;
};

export const autoTitle = (kind: ShortcutKind, config: ShortcutConfig) => {
  if (kind === 'INTAKE') {
    return config.presetId
      ? i18n.t(`shortcuts.presets.${config.presetId}`, { defaultValue: i18n.t('shortcuts.kinds.INTAKE') })
      : i18n.t('shortcuts.kinds.INTAKE');
  }
  if (kind === 'WATER') return i18n.t('shortcuts.waterMl', { ml: config.ml ?? 0 });
  return i18n.t(`shortcuts.kinds.${kind}`);
};

export const shortcutTitle = (shortcut: Pick<QuickShortcut, 'kind' | 'label' | 'config'>) =>
  shortcut.label?.trim() || autoTitle(shortcut.kind, shortcut.config);

export const shortcutToday = (shortcut: QuickShortcut) => {
  if (shortcut.today === null) return '';
  switch (shortcut.kind) {
    case 'INTAKE':
      return i18n.t('shortcuts.todayCount', { value: formatNumber(shortcut.today) });
    case 'WATER':
      return i18n.t('shortcuts.litres', { value: formatNumber(shortcut.today / 1000) });
    case 'WEIGHT':
      return i18n.t('shortcuts.kg', { value: formatNumber(shortcut.today) });
    case 'MOOD':
      return MOOD_FACES[shortcut.today - 1] ?? '';
  }
};
