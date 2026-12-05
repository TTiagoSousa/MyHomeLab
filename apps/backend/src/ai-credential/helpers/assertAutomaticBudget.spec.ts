import { PrismaService } from 'src/prisma/prisma.service';
import { NotificationService } from 'src/notification/notification.service';
import { automaticBudgetBlocked } from './automaticBudgetBlocked';
import { assertAutomaticBudget } from './assertAutomaticBudget';
import { isAutomaticBudgetError } from './automaticBudgetError';

describe('automaticBudgetBlocked', () => {
  it('só trava com limite, com o "parar aos 100%" e com o limite atingido', () => {
    expect(
      automaticBudgetBlocked({ budget: 10, hardStop: true, total: 10 }),
    ).toBe(true);
    expect(
      automaticBudgetBlocked({ budget: 10, hardStop: true, total: 9.99 }),
    ).toBe(false);
    expect(
      automaticBudgetBlocked({ budget: 10, hardStop: false, total: 50 }),
    ).toBe(false);
    expect(
      automaticBudgetBlocked({ budget: null, hardStop: true, total: 50 }),
    ).toBe(false);
  });
});

describe('assertAutomaticBudget', () => {
  // 1 milhão de tokens de saída num modelo sem nome: 15 USD ≈ 13,80 €.
  const usage = [
    {
      model: 'outro',
      tokensIn: 0,
      tokensOut: 1_000_000,
      cacheRead: 0,
      cacheWrite: 0,
    },
  ];

  const setup = (credential: Record<string, unknown> | null) => {
    const update = jest.fn(() => Promise.resolve({}));
    const openUserSubject = jest.fn(() => Promise.resolve());
    const prisma = {
      aiCredential: {
        findFirst: () => Promise.resolve(credential),
        update,
      },
      aiUsage: { findMany: () => Promise.resolve(usage) },
    } as unknown as PrismaService;
    const notifications = {
      openUserSubject,
    } as unknown as NotificationService;
    return { prisma, notifications, update, openUserSubject };
  };

  it('passa sem limite ou com o travão desligado', async () => {
    const none = setup(null);
    await expect(
      assertAutomaticBudget(none.prisma, none.notifications, 'u'),
    ).resolves.toBeUndefined();
    const off = setup({
      id: 'c',
      monthlyBudget: 5,
      budgetHardStop: false,
      budgetWarnedAt: null,
    });
    await expect(
      assertAutomaticBudget(off.prisma, off.notifications, 'u'),
    ).resolves.toBeUndefined();
  });

  it('com o limite atingido recusa e avisa uma vez', async () => {
    const hit = setup({
      id: 'c',
      monthlyBudget: 5,
      budgetHardStop: true,
      budgetWarnedAt: null,
    });
    const error = await assertAutomaticBudget(
      hit.prisma,
      hit.notifications,
      'u',
    ).catch((caught: unknown) => caught);
    expect(isAutomaticBudgetError(error)).toBe(true);
    expect(hit.openUserSubject).toHaveBeenCalledTimes(1);
    expect(hit.update).toHaveBeenCalledTimes(1);
  });

  it('já avisado este mês: recusa sem voltar a avisar', async () => {
    const month = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Lisbon',
    })
      .format(new Date())
      .slice(0, 7);
    const warned = setup({
      id: 'c',
      monthlyBudget: 5,
      budgetHardStop: true,
      budgetWarnedAt: `${month}:stop`,
    });
    await expect(
      assertAutomaticBudget(warned.prisma, warned.notifications, 'u'),
    ).rejects.toThrow('Limite da IA');
    expect(warned.openUserSubject).not.toHaveBeenCalled();
  });

  it('abaixo do limite passa', async () => {
    const below = setup({
      id: 'c',
      monthlyBudget: 100,
      budgetHardStop: true,
      budgetWarnedAt: null,
    });
    await expect(
      assertAutomaticBudget(below.prisma, below.notifications, 'u'),
    ).resolves.toBeUndefined();
  });
});
