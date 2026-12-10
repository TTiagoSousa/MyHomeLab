import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import { updateConnectedAccount } from './updateConnectedAccount';

const account = (over: Partial<ConnectedAccount>) =>
  ({
    id: 'app-1',
    userId: 'user-1',
    provider: ConnectionProvider.IMMICH,
    disconnectedAt: null,
    ...over,
  }) as ConnectedAccount;

const ACCOUNTS: Record<string, ConnectedAccount> = {
  'app-1': account({}),
  'coolify-1': account({
    id: 'coolify-1',
    provider: ConnectionProvider.COOLIFY,
  }),
  'coolify-outro': account({
    id: 'coolify-outro',
    userId: 'outro',
    provider: ConnectionProvider.COOLIFY,
  }),
  'forgejo-1': account({
    id: 'forgejo-1',
    provider: ConnectionProvider.FORGEJO,
  }),
};

const repo = () => ({
  findById: jest.fn((id: string) => Promise.resolve(ACCOUNTS[id] ?? null)),
  ownsServer: jest.fn(() => Promise.resolve(true)),
  ownsHouse: jest.fn((_: string, houseId: string) =>
    Promise.resolve(houseId === 'house-1'),
  ),
  findRoom: jest.fn((id: string) =>
    Promise.resolve(
      ({ 'room-1': { houseId: 'house-1' } } as Record<string, object>)[id] ??
        null,
    ),
  ),
  update: jest.fn((id: string, data: object) =>
    Promise.resolve({ id, ...data }),
  ),
});

const run = (dto: object, repository = repo()) =>
  updateConnectedAccount('app-1', 'user-1', dto, repository as never).then(
    () => repository.update.mock.calls[0]?.[1],
  );

describe('updateConnectedAccount — instalada em e casa', () => {
  it('guarda o Coolify e o recurso', async () => {
    await expect(
      run({
        hostAccountId: 'coolify-1',
        hostResourceUuid: ' abc123 ',
        hostResourceName: 'immich',
      }),
    ).resolves.toEqual({
      hostAccountId: 'coolify-1',
      hostResourceUuid: 'abc123',
      hostResourceName: 'immich',
    });
  });

  it('null volta a "Diretamente" e limpa os três campos', async () => {
    await expect(run({ hostAccountId: null })).resolves.toEqual({
      hostAccountId: null,
      hostResourceUuid: null,
      hostResourceName: null,
    });
  });

  it('sem hostAccountId não mexe no Coolify', async () => {
    await expect(run({ guestVmid: 105 })).resolves.toEqual({ guestVmid: 105 });
  });

  it('recusa a própria conta, um Coolify de outro e uma app que não é Coolify', async () => {
    await expect(run({ hostAccountId: 'app-1' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      run({ hostAccountId: 'coolify-outro' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(run({ hostAccountId: 'forgejo-1' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('a casa tem de ser do utilizador; null tira-a', async () => {
    await expect(run({ houseId: 'house-2' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(run({ houseId: 'house-1' })).resolves.toEqual({
      houseId: 'house-1',
      roomId: null,
    });
    await expect(run({ houseId: null })).resolves.toEqual({
      houseId: null,
      roomId: null,
    });
  });

  it('a divisão tem de ser da casa com que fica', async () => {
    await expect(
      run({ houseId: 'house-1', roomId: 'room-1' }),
    ).resolves.toEqual({ houseId: 'house-1', roomId: 'room-1' });
    await expect(run({ roomId: 'room-1' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      run({ houseId: 'house-1', roomId: 'room-x' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
