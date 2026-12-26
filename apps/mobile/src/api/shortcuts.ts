import { request } from './client';

export type ShortcutKind = 'INTAKE' | 'WATER' | 'WEIGHT' | 'MOOD';

export type ShortcutIcon = 'coffee' | 'water' | 'drink' | 'weight' | 'mood' | 'bolt' | 'star';

export const SHORTCUT_KINDS: ShortcutKind[] = ['INTAKE', 'WATER', 'WEIGHT', 'MOOD'];

export const SHORTCUT_ICONS: ShortcutIcon[] = ['coffee', 'water', 'drink', 'weight', 'mood', 'bolt', 'star'];

export interface ShortcutConfig {
  presetId?: string;
  itemId?: string;
  quantity?: number;
  ml?: number;
}

export interface QuickShortcut {
  id: string;
  kind: ShortcutKind;
  label: string | null;
  icon: ShortcutIcon;
  config: ShortcutConfig;
  position: number;
  today: number | null;
}

export interface MoodValues {
  mood: number;
  energy: number;
  motivation: number;
  note: string | null;
}

export interface ShortcutsReply {
  day: string;
  shortcuts: QuickShortcut[];
  mood: MoodValues | null;
  lastWeightKg: number | null;
}

export interface ShortcutDraft {
  kind: ShortcutKind;
  label: string | null;
  icon: ShortcutIcon;
  config: ShortcutConfig;
}

export interface IntakeOption {
  id: string;
  kind: 'CAFFEINE' | 'ALCOHOL';
  name: string;
}

export interface IntakeCatalog {
  presets: IntakeOption[];
  items: IntakeOption[];
  settings: { hiddenPresets: string[] };
}

interface Timed {
  at: string;
  timeZone: string;
}

export const quickShortcuts = (today: string) =>
  request<ShortcutsReply>('GET', `/quick-shortcuts?today=${encodeURIComponent(today)}`);

export const createShortcut = (draft: ShortcutDraft) => request<QuickShortcut>('POST', '/quick-shortcuts', draft);

export const updateShortcut = (id: string, draft: ShortcutDraft) =>
  request<QuickShortcut>('PATCH', `/quick-shortcuts/${id}`, draft);

export const deleteShortcut = (id: string) => request<null>('DELETE', `/quick-shortcuts/${id}`);

export const reorderShortcuts = (ids: string[]) => request<QuickShortcut[]>('PATCH', '/quick-shortcuts/reorder', { ids });

export const intakeCatalog = () => request<IntakeCatalog>('GET', '/health/intakes?days=1');

export const logIntake = (when: Timed, config: ShortcutConfig) =>
  request<{ id: string }>('POST', '/health/intakes', {
    ...when,
    ...(config.presetId ? { presetId: config.presetId } : { itemId: config.itemId }),
    quantity: config.quantity ?? 1,
  });

export const removeIntake = (id: string) => request<unknown>('DELETE', `/health/intakes/${id}`);

export const logWater = (when: Timed, ml: number) =>
  request<{ id: string }>('POST', '/health/water', { ml, drankAt: when.at, timeZone: when.timeZone });

export const removeWater = (id: string) => request<unknown>('DELETE', `/health/water/${id}`);

export const logWeight = (when: Timed, weightKg: number) =>
  request<{ id: string }>('POST', '/health/weight', { weightKg, measuredAt: when.at, timeZone: when.timeZone });

export const removeWeight = (id: string) => request<unknown>('DELETE', `/health/weight/${id}`);

export const saveMood = (day: string, mood: MoodValues) => request<MoodValues>('PUT', `/health/mood/${day}`, mood);

export const removeMood = (day: string) => request<unknown>('DELETE', `/health/mood/${day}`);
