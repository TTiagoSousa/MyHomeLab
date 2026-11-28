import { BadRequestException } from '@nestjs/common';
import { ConnectionProvider } from 'src/generated/prisma/client/client';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import {
  createCustomAppAccount,
  normalizeCustomAppUrl,
} from './createCustomAppAccount';
import { appMonitorTarget } from 'src/service-monitor/helpers/appMonitorTarget';

const repositoryWith = (accounts: { id: string; baseUrl: string }[] = []) => {
  const repository = {
    findAllByUser: jest.fn().mockResolvedValue(accounts),
    update: jest.fn((id: string, data: object) =>
      Promise.resolve({ id, ...data }),
    ),
    create: jest.fn((data: object) => Promise.resolve({ id: 'new', ...data })),
  };
  return {
    repository,
    typed: repository as unknown as PrismaConnectedAccountRepository,
  };
};

describe('normalizeCustomAppUrl', () => {
  it('tira espaços e barras finais', () => {
    expect(normalizeCustomAppUrl('  http://192.168.1.20:3000/ ')).toBe(
      'http://192.168.1.20:3000',
    );
  });

  it('recusa o que não é http(s)', () => {
    expect(() => normalizeCustomAppUrl('ftp://192.0.2.1')).toThrow(
      BadRequestException,
    );
    expect(() => normalizeCustomAppUrl('não é url')).toThrow(
      BadRequestException,
    );
  });
});

describe('createCustomAppAccount', () => {
  const dto = {
    displayName: ' Grafana ',
    baseUrl: 'https://app.example.com/',
    serverConnectionId: 'server-1',
    guestVmid: 120,
  };

  it('guarda o endereço no baseUrl, que o monitor vigia', async () => {
    const { repository, typed } = repositoryWith();
    const account = await createCustomAppAccount(dto, 'user-1', typed);
    expect(repository.create).toHaveBeenCalledWith({
      userId: 'user-1',
      provider: ConnectionProvider.CUSTOM_APP,
      displayName: 'Grafana',
      baseUrl: 'https://app.example.com',
    });
    expect(
      appMonitorTarget({ baseUrl: account.baseUrl ?? null, caldavUrl: null }),
    ).toBe('https://app.example.com');
  });

  it('o mesmo endereço fica com o nome novo em vez de repetir', async () => {
    const { repository, typed } = repositoryWith([
      { id: 'old', baseUrl: 'https://app.example.com' },
    ]);
    await createCustomAppAccount(dto, 'user-1', typed);
    expect(repository.create).not.toHaveBeenCalled();
    expect(repository.update).toHaveBeenCalledWith('old', {
      displayName: 'Grafana',
      isActive: true,
    });
  });

  it('sem servidor recusa (não haveria monitor)', async () => {
    const { typed } = repositoryWith();
    await expect(
      createCustomAppAccount(
        { ...dto, serverConnectionId: undefined },
        'user-1',
        typed,
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
