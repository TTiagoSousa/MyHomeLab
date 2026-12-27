import {
  IntakeItem,
  Prisma,
  QuickShortcut,
  QuickShortcutKind,
} from 'src/generated/prisma/client/client';

export interface QuickShortcutData {
  kind: QuickShortcutKind;
  label: string | null;
  icon: string;
  config: Prisma.InputJsonObject;
}

/** O que já foi registado hoje, para os números dos atalhos. */
export interface QuickShortcutTotals {
  intakes: {
    presetId: string | null;
    itemId: string | null;
    quantity: number;
  }[];
  waterMl: number;
  weightKg: number | null;
  lastWeightKg: number | null;
  mood: {
    mood: number;
    energy: number;
    motivation: number;
    note: string | null;
  } | null;
}

export interface QuickShortcutRepository {
  findAllByUser(userId: string): Promise<QuickShortcut[]>;
  /** Se já recebeu os atalhos de origem (só acontece uma vez). */
  wasSeeded(userId: string): Promise<boolean>;
  markSeeded(userId: string): Promise<void>;
  findById(id: string): Promise<QuickShortcut | null>;
  maxPosition(userId: string): Promise<number | null>;
  create(
    data: QuickShortcutData & { userId: string; position: number },
  ): Promise<QuickShortcut>;
  createMany(
    data: (QuickShortcutData & { userId: string; position: number })[],
  ): Promise<void>;
  update(id: string, data: Partial<QuickShortcutData>): Promise<QuickShortcut>;
  delete(id: string): Promise<void>;
  setPositions(ids: string[]): Promise<void>;
  findIntakeItem(userId: string, id: string): Promise<IntakeItem | null>;
  totalsOf(userId: string, day: Date): Promise<QuickShortcutTotals>;
}
