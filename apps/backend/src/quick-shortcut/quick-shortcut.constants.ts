import { QuickShortcutKind } from 'src/generated/prisma/client/client';

export const QUICK_SHORTCUT_KINDS = [
  'INTAKE',
  'WATER',
  'WEIGHT',
  'MOOD',
] as const satisfies readonly QuickShortcutKind[];

/** Os ícones que a app sabe desenhar (os nomes são os do `Icon` dela). */
export const QUICK_SHORTCUT_ICONS = [
  'coffee',
  'water',
  'drink',
  'weight',
  'mood',
  'bolt',
  'star',
] as const;

/** Um atalho de cada vez chega; mais do que isto já não cabe no ecrã. */
export const MAX_QUICK_SHORTCUTS = 40;

/**
 * Os atalhos com que se começa (quem não tem nenhum). Vão sem nome: a app
 * dá-o pelo tipo, na língua dela.
 */
export const DEFAULT_QUICK_SHORTCUTS = [
  {
    kind: 'INTAKE',
    icon: 'coffee',
    config: { presetId: 'espresso', quantity: 1 },
  },
  { kind: 'WATER', icon: 'water', config: { ml: 250 } },
  { kind: 'WATER', icon: 'water', config: { ml: 500 } },
  { kind: 'WEIGHT', icon: 'weight', config: {} },
  { kind: 'MOOD', icon: 'mood', config: {} },
] as const;
