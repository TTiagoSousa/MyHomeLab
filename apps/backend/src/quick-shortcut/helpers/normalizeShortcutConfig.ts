import { BadRequestException } from '@nestjs/common';
import { Prisma, QuickShortcutKind } from 'src/generated/prisma/client/client';
import { INTAKE_PRESET_BY_ID } from 'src/health/helpers/intakePresets';
import { QuickShortcutRepository } from '../repositories/quick-shortcut-repository';

const invalid = (message: string) =>
  new BadRequestException({ code: 'QUICK_SHORTCUT_CONFIG', message });

const text = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

/**
 * O que um atalho regista, já verificado com os mesmos limites dos registos
 * (o predefinido tem de existir, o item tem de ser dele, os ml como na água).
 * Fica só o que o tipo usa: o resto do objeto cai.
 */
export async function normalizeShortcutConfig(
  kind: QuickShortcutKind,
  config: Record<string, unknown> | null | undefined,
  userId: string,
  repository: Pick<QuickShortcutRepository, 'findIntakeItem'>,
): Promise<Prisma.InputJsonObject> {
  const input = config ?? {};
  switch (kind) {
    case 'INTAKE': {
      const presetId = text(input.presetId);
      const itemId = text(input.itemId);
      if (!presetId === !itemId) {
        throw invalid(
          'Escolhe um consumo: um predefinido ou um item teu (só um).',
        );
      }
      if (presetId && !INTAKE_PRESET_BY_ID.has(presetId)) {
        throw invalid('Esse consumo predefinido não existe.');
      }
      if (itemId && !(await repository.findIntakeItem(userId, itemId))) {
        throw invalid('Esse item já não existe. Escolhe outro.');
      }
      const quantity = input.quantity ?? 1;
      if (
        typeof quantity !== 'number' ||
        !Number.isFinite(quantity) ||
        quantity < 0.25 ||
        quantity > 50
      ) {
        throw invalid('A quantidade tem de estar entre 0,25 e 50 doses.');
      }
      return {
        ...(presetId ? { presetId } : { itemId: itemId! }),
        quantity: Math.round(quantity * 100) / 100,
      };
    }
    case 'WATER': {
      const ml = input.ml;
      if (
        typeof ml !== 'number' ||
        !Number.isInteger(ml) ||
        ml < 1 ||
        ml > 5000
      ) {
        throw invalid('Diz quantos ml regista (de 1 a 5000).');
      }
      return { ml };
    }
    case 'WEIGHT':
    case 'MOOD':
      return {};
  }
}
