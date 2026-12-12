import { ConnectionProvider } from 'src/generated/prisma/client/client';
import { PrismaConnectedAccountRepository } from './prisma-connected-account-repository';

const KEY = Buffer.alloc(32, 7).toString('base64');

describe('PrismaConnectedAccountRepository.create', () => {
  const previousKey = process.env.TOKEN_ENCRYPTION_KEY;
  beforeAll(() => {
    process.env.TOKEN_ENCRYPTION_KEY = KEY;
  });
  afterAll(() => {
    process.env.TOKEN_ENCRYPTION_KEY = previousKey;
  });

  function prismaWith(twin: { id: string } | null) {
    const row = (data: Record<string, unknown>) => ({
      id: 'nova',
      accessToken: null,
      refreshToken: null,
      caldavPassword: null,
      appPassword: null,
      apiClientSecret: null,
      ...data,
    });
    return {
      connectedAccount: {
        findFirst: jest.fn().mockResolvedValue(twin),
        update: jest.fn(
          ({
            where,
            data,
          }: {
            where: { id: string };
            data: Record<string, unknown>;
          }) => Promise.resolve(row({ ...data, id: where.id })),
        ),
        create: jest.fn(({ data }: { data: Record<string, unknown> }) =>
          Promise.resolve(row(data)),
        ),
      },
    };
  }

  const input = {
    userId: 'u1',
    provider: ConnectionProvider.PAPERLESS,
    baseUrl: 'https://paperless.example.com',
    username: '3',
    accessToken: 'token-novo',
  };

  it('religar a mesma app revive a conta desligada (o mesmo id)', async () => {
    const prisma = prismaWith({ id: 'antiga' });
    const repository = new PrismaConnectedAccountRepository(prisma as never);
    const account = await repository.create(input);
    expect(account.id).toBe('antiga');
    expect(account.accessToken).toBe('token-novo');
    expect(prisma.connectedAccount.create).not.toHaveBeenCalled();
    const call = prisma.connectedAccount.update.mock.calls[0][0] as unknown as {
      data: { disconnectedAt: unknown; isActive: unknown };
    };
    expect(call.data.disconnectedAt).toBeNull();
    expect(call.data.isActive).toBe(true);
  });

  it('sem conta desligada igual, cria outra', async () => {
    const prisma = prismaWith(null);
    const repository = new PrismaConnectedAccountRepository(prisma as never);
    const account = await repository.create(input);
    expect(account.id).toBe('nova');
    expect(prisma.connectedAccount.create).toHaveBeenCalled();
  });
});
