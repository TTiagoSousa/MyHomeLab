import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpStatus,
} from '@nestjs/common';
import { resetUserData, type ResetDeps } from './resetUserData';
import type { PrismaUserResetRepository } from '../repositories/prisma/prisma-user-reset-repository';

const repository = (running: string[] = []) => {
  const calls: string[] = [];
  const repo = {
    passwordHash: jest.fn(() => Promise.resolve('hash')),
    runningWork: jest.fn(() => Promise.resolve(running)),
    conversationIds: jest.fn(() => Promise.resolve(['c1', 'c2'])),
    wipe: jest.fn(() => {
      calls.push('wipe');
      return Promise.resolve();
    }),
  };
  return {
    repo: repo as unknown as PrismaUserResetRepository,
    raw: repo,
    calls,
  };
};

const deps = (
  ok = true,
  live: string[] = [],
): ResetDeps & { dropped: string[] } => {
  const dropped: string[] = [];
  return {
    dropped,
    liveWork: () => Promise.resolve(live),
    compare: () => Promise.resolve(ok),
    dropSession: (id) => {
      dropped.push(id);
      return id === 'c2'
        ? Promise.reject(new Error('disco'))
        : Promise.resolve();
    },
  };
};

describe('resetUserData', () => {
  it('sem APAGAR não apaga nada', async () => {
    const { repo, raw } = repository();
    await expect(
      resetUserData('u', { confirm: 'apagar já', password: 'x' }, repo, deps()),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(raw.wipe).not.toHaveBeenCalled();
  });

  it('com a password errada não apaga nada', async () => {
    const { repo, raw } = repository();
    await expect(
      resetUserData(
        'u',
        { confirm: 'APAGAR', password: 'x' },
        repo,
        deps(false),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(raw.wipe).not.toHaveBeenCalled();
  });

  it('com trabalho a correr recusa e diz o quê', async () => {
    const { repo, raw } = repository(['o workflow "Ping"']);
    await expect(
      resetUserData('u', { confirm: 'APAGAR', password: 'x' }, repo, deps()),
    ).rejects.toThrow(
      new ConflictException(
        'Ainda está a correr: o workflow "Ping". Espera que acabe e tenta outra vez.',
      ),
    );
    expect(raw.wipe).not.toHaveBeenCalled();
  });

  it('com uma conversa ou um backup a correr também recusa', async () => {
    const { repo, raw } = repository();
    await expect(
      resetUserData(
        'u',
        { confirm: 'APAGAR', password: 'x' },
        repo,
        deps(true, ['uma conversa do Jarvis', 'um backup']),
      ),
    ).rejects.toThrow('uma conversa do Jarvis, um backup');
    expect(raw.wipe).not.toHaveBeenCalled();
  });

  it('5 palavras-passe erradas bloqueiam o reset, mesmo com a certa', async () => {
    const { repo, raw } = repository();
    for (let i = 0; i < 5; i += 1) {
      await expect(
        resetUserData(
          'guess',
          { confirm: 'APAGAR', password: 'x' },
          repo,
          deps(false),
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    }
    await expect(
      resetUserData(
        'guess',
        { confirm: 'APAGAR', password: 'x' },
        repo,
        deps(true),
      ),
    ).rejects.toMatchObject({ status: HttpStatus.TOO_MANY_REQUESTS });
    expect(raw.wipe).not.toHaveBeenCalled();
  });

  it('apaga e limpa as sessões do chat, mesmo que uma falhe', async () => {
    const { repo, raw } = repository();
    const d = deps();
    await expect(
      resetUserData('u', { confirm: ' APAGAR ', password: 'x' }, repo, d),
    ).resolves.toEqual({ ok: true });
    expect(raw.wipe).toHaveBeenCalledWith('u');
    expect(d.dropped).toEqual(['c1', 'c2']);
  });
});
