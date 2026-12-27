import { BadRequestException, NotFoundException } from '@nestjs/common';
import { QuickShortcut } from 'src/generated/prisma/client/client';
import { QuickShortcutTotals } from '../repositories/quick-shortcut-repository';
import { listQuickShortcuts } from './listQuickShortcuts';
import { createQuickShortcut } from './createQuickShortcut';
import { updateQuickShortcut } from './updateQuickShortcut';
import { deleteQuickShortcut } from './deleteQuickShortcut';
import { reorderQuickShortcuts } from './reorderQuickShortcuts';
import { normalizeShortcutConfig } from './normalizeShortcutConfig';
import { shortcutTodayValue } from './shortcutTodayValue';

const shortcut = (over: Partial<QuickShortcut> = {}): QuickShortcut => ({
  id: 'sc-1',
  userId: 'user-1',
  kind: 'WATER',
  label: null,
  icon: 'water',
  config: { ml: 250 },
  position: 0,
  createdAt: new Date(0),
  updatedAt: new Date(0),
  ...over,
});

const totals = (
  over: Partial<QuickShortcutTotals> = {},
): QuickShortcutTotals => ({
  intakes: [],
  waterMl: 0,
  weightKg: null,
  lastWeightKg: null,
  mood: null,
  ...over,
});

const repo = () => ({
  findAllByUser: jest.fn(),
  findById: jest.fn(),
  maxPosition: jest.fn(),
  create: jest.fn((data: object) =>
    Promise.resolve(shortcut({ id: 'new', ...data })),
  ),
  createMany: jest.fn((data: object[]) => Promise.resolve(data.length)),
  update: jest.fn((id: string, data: object) =>
    Promise.resolve(shortcut({ id, ...data })),
  ),
  delete: jest.fn(),
  setPositions: jest.fn(),
  findIntakeItem: jest.fn(),
  totalsOf: jest.fn(() => Promise.resolve(totals())),
  wasSeeded: jest.fn(() => Promise.resolve(false)),
  markSeeded: jest.fn(() => Promise.resolve()),
});

describe('atalhos da app', () => {
  it('quem não tem nenhum fica com os de origem, pela ordem', async () => {
    const repository = repo();
    repository.findAllByUser
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([shortcut()]);
    const result = await listQuickShortcuts(
      'user-1',
      '2026-12-26',
      repository as never,
    );
    const seeded = repository.createMany.mock.calls[0][0] as {
      kind: string;
      position: number;
      label: null;
      config: object;
    }[];
    expect(seeded.map((item) => item.kind)).toEqual([
      'INTAKE',
      'WATER',
      'WATER',
      'WEIGHT',
      'MOOD',
    ]);
    expect(seeded.map((item) => item.position)).toEqual([0, 1, 2, 3, 4]);
    expect(seeded.every((item) => item.label === null)).toBe(true);
    expect(seeded[0].config).toEqual({ presetId: 'espresso', quantity: 1 });
    expect(repository.totalsOf).toHaveBeenCalledWith(
      'user-1',
      new Date('2026-12-26T00:00:00Z'),
    );
    expect(result.day).toBe('2026-12-26');
    expect(result.shortcuts).toHaveLength(1);
    expect(repository.markSeeded).toHaveBeenCalledWith('user-1');
  });

  it('depois de apagar todos, os de origem não voltam', async () => {
    const repository = repo();
    repository.findAllByUser.mockResolvedValue([]);
    repository.wasSeeded.mockResolvedValue(true);
    const result = await listQuickShortcuts(
      'user-1',
      '2026-12-26',
      repository as never,
    );
    expect(repository.createMany).not.toHaveBeenCalled();
    expect(result.shortcuts).toEqual([]);
  });

  it('com atalhos não cria nada, e um dia mal escrito usa o de hoje', async () => {
    const repository = repo();
    repository.findAllByUser.mockResolvedValue([shortcut()]);
    const result = await listQuickShortcuts(
      'user-1',
      'ontem',
      repository as never,
    );
    expect(repository.createMany).not.toHaveBeenCalled();
    expect(result.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('os números de hoje: doses do consumo, água toda, peso e humor', () => {
    const today = totals({
      intakes: [
        { presetId: 'espresso', itemId: null, quantity: 1 },
        { presetId: 'espresso', itemId: null, quantity: 2 },
        { presetId: 'galao', itemId: null, quantity: 1 },
        { presetId: null, itemId: 'item-1', quantity: 0.5 },
      ],
      waterMl: 1250,
      weightKg: 82.4,
      mood: { mood: 4, energy: 3, motivation: 5, note: null },
    });
    const coffee = {
      kind: 'INTAKE' as const,
      config: { presetId: 'espresso' },
    };
    expect(shortcutTodayValue(coffee, today)).toBe(3);
    expect(
      shortcutTodayValue(
        { kind: 'INTAKE', config: { itemId: 'item-1' } },
        today,
      ),
    ).toBe(0.5);
    expect(
      shortcutTodayValue(
        { kind: 'INTAKE', config: { presetId: 'decaf' } },
        today,
      ),
    ).toBeNull();
    expect(
      shortcutTodayValue({ kind: 'WATER', config: { ml: 500 } }, today),
    ).toBe(1250);
    expect(shortcutTodayValue({ kind: 'WEIGHT', config: {} }, today)).toBe(
      82.4,
    );
    expect(shortcutTodayValue({ kind: 'MOOD', config: {} }, today)).toBe(4);
    expect(
      shortcutTodayValue({ kind: 'WATER', config: {} }, totals()),
    ).toBeNull();
  });

  it('o config fica só com o que o tipo usa e com os limites dos registos', async () => {
    const repository = repo();
    await expect(
      normalizeShortcutConfig(
        'INTAKE',
        { presetId: 'espresso', ml: 9, quantity: 2 },
        'user-1',
        repository,
      ),
    ).resolves.toEqual({ presetId: 'espresso', quantity: 2 });
    await expect(
      normalizeShortcutConfig(
        'WATER',
        { ml: 330, presetId: 'x' },
        'user-1',
        repository,
      ),
    ).resolves.toEqual({ ml: 330 });
    await expect(
      normalizeShortcutConfig('MOOD', { ml: 330 }, 'user-1', repository),
    ).resolves.toEqual({});

    await expect(
      normalizeShortcutConfig(
        'INTAKE',
        { presetId: 'nada' },
        'user-1',
        repository,
      ),
    ).rejects.toThrow('Esse consumo predefinido não existe.');
    await expect(
      normalizeShortcutConfig(
        'INTAKE',
        { presetId: 'espresso', itemId: 'item-1' },
        'user-1',
        repository,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      normalizeShortcutConfig(
        'INTAKE',
        { presetId: 'espresso', quantity: 0 },
        'user-1',
        repository,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      normalizeShortcutConfig('WATER', { ml: 250.5 }, 'user-1', repository),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      normalizeShortcutConfig('WATER', {}, 'user-1', repository),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('um item próprio tem de ser dele', async () => {
    const repository = repo();
    repository.findIntakeItem.mockResolvedValue(null);
    await expect(
      normalizeShortcutConfig(
        'INTAKE',
        { itemId: 'item-x' },
        'user-1',
        repository,
      ),
    ).rejects.toThrow('Esse item já não existe.');
    expect(repository.findIntakeItem).toHaveBeenCalledWith('user-1', 'item-x');

    repository.findIntakeItem.mockResolvedValue({ id: 'item-1' });
    await expect(
      normalizeShortcutConfig(
        'INTAKE',
        { itemId: 'item-1' },
        'user-1',
        repository,
      ),
    ).resolves.toEqual({ itemId: 'item-1', quantity: 1 });
  });

  it('cria no fim, com o nome sem espaços e vazio como null', async () => {
    const repository = repo();
    repository.findAllByUser.mockResolvedValue([shortcut()]);
    repository.maxPosition.mockResolvedValue(4);
    await createQuickShortcut(
      { kind: 'WATER', icon: 'water', label: '   ', config: { ml: 330 } },
      'user-1',
      repository,
    );
    expect(repository.create).toHaveBeenCalledWith({
      userId: 'user-1',
      kind: 'WATER',
      label: null,
      icon: 'water',
      config: { ml: 330 },
      position: 5,
    });

    repository.maxPosition.mockResolvedValue(null);
    await createQuickShortcut(
      { kind: 'WEIGHT', icon: 'weight', label: ' Balança ' },
      'user-1',
      repository,
    );
    expect(repository.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ label: 'Balança', position: 0, config: {} }),
    );
  });

  it('editar verifica a posse e, ao mudar o tipo, o config de novo', async () => {
    const repository = repo();
    repository.findById.mockResolvedValue(shortcut({ userId: 'outro' }));
    await expect(
      updateQuickShortcut('sc-1', { label: 'X' }, 'user-1', repository),
    ).rejects.toBeInstanceOf(NotFoundException);

    repository.findById.mockResolvedValue(shortcut());
    await updateQuickShortcut('sc-1', { label: 'Copo' }, 'user-1', repository);
    expect(repository.update).toHaveBeenLastCalledWith('sc-1', {
      label: 'Copo',
    });

    await expect(
      updateQuickShortcut('sc-1', { kind: 'INTAKE' }, 'user-1', repository),
    ).rejects.toBeInstanceOf(BadRequestException);

    await updateQuickShortcut(
      'sc-1',
      { kind: 'INTAKE', config: { presetId: 'galao' } },
      'user-1',
      repository,
    );
    expect(repository.update).toHaveBeenLastCalledWith('sc-1', {
      kind: 'INTAKE',
      config: { presetId: 'galao', quantity: 1 },
    });
  });

  it('apagar verifica a posse antes', async () => {
    const repository = repo();
    repository.findById.mockResolvedValue(null);
    await expect(
      deleteQuickShortcut('sc-1', 'user-1', repository),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.delete).not.toHaveBeenCalled();

    repository.findById.mockResolvedValue(shortcut());
    await deleteQuickShortcut('sc-1', 'user-1', repository);
    expect(repository.delete).toHaveBeenCalledWith('sc-1');
  });

  it('ordenar pede todos os atalhos dele, cada um uma vez', async () => {
    const repository = repo();
    repository.findAllByUser.mockResolvedValue([
      shortcut({ id: 'a', position: 0 }),
      shortcut({ id: 'b', position: 1 }),
      shortcut({ id: 'c', position: 2 }),
    ]);
    for (const ids of [
      ['a', 'b'],
      ['a', 'b', 'b'],
      ['a', 'b', 'x'],
    ]) {
      await expect(
        reorderQuickShortcuts(ids, 'user-1', repository),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(repository.setPositions).not.toHaveBeenCalled();

    const result = await reorderQuickShortcuts(
      ['c', 'a', 'b'],
      'user-1',
      repository,
    );
    expect(repository.setPositions).toHaveBeenCalledWith(['c', 'a', 'b']);
    expect(result.map((item) => [item.id, item.position])).toEqual([
      ['c', 0],
      ['a', 1],
      ['b', 2],
    ]);
  });
});
