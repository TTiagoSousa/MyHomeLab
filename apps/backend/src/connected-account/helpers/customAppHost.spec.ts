import { BadRequestException } from '@nestjs/common';
import { ConnectedAccountRepository } from '../repositories/connected-account-repository';
import { customAppHost } from './customAppHost';

const repositoryWith = (account: object | null) =>
  ({
    findById: jest.fn().mockResolvedValue(account),
    findByIdAndUser: jest.fn().mockResolvedValue(account),
  }) as unknown as ConnectedAccountRepository;

describe('customAppHost', () => {
  it('o Coolify com sítio dá o servidor e o CT/VM', async () => {
    const coolify = {
      id: 'c1',
      userId: 'u1',
      provider: 'COOLIFY',
      serverConnectionId: 's1',
      guestVmid: 103,
    };
    await expect(
      customAppHost('c1', 'u1', repositoryWith(coolify)),
    ).resolves.toMatchObject({ serverConnectionId: 's1', guestVmid: 103 });
  });

  it('recusa outra app e o Coolify sem sítio', async () => {
    await expect(
      customAppHost(
        'i1',
        'u1',
        repositoryWith({
          id: 'i1',
          userId: 'u1',
          provider: 'IMMICH',
          serverConnectionId: 's1',
        }),
      ),
    ).rejects.toThrow(BadRequestException);
    await expect(
      customAppHost(
        'c1',
        'u1',
        repositoryWith({
          id: 'c1',
          userId: 'u1',
          provider: 'COOLIFY',
          serverConnectionId: null,
        }),
      ),
    ).rejects.toThrow('ainda não diz onde corre');
  });
});
