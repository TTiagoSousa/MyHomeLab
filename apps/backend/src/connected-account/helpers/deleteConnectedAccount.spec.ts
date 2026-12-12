import { ConnectionProvider } from 'src/generated/prisma/client/client';
import { deleteConnectedAccount } from './deleteConnectedAccount';

function repositoryWith(options: {
  provider: ConnectionProvider;
  others?: { id: string; hasMcp: boolean }[];
  mcp?: boolean;
}) {
  return {
    findById: jest.fn().mockResolvedValue({
      id: 'a1',
      userId: 'u1',
      provider: options.provider,
      emailAddress: 'ana@example.com',
      refreshToken: 'refresh-api',
      disconnectedAt: null,
    }),
    otherLiveGoogleAccounts: jest.fn().mockResolvedValue(options.others ?? []),
    findMcp: jest
      .fn()
      .mockResolvedValue(options.mcp ? { refreshToken: 'refresh-mcp' } : null),
    deleteMcp: jest.fn().mockResolvedValue(undefined),
    disconnect: jest.fn().mockResolvedValue(undefined),
  };
}

describe('deleteConnectedAccount', () => {
  it('numa conta Google revoga o acesso e apaga o MCP', async () => {
    const repository = repositoryWith({
      provider: ConnectionProvider.GMAIL,
      mcp: true,
    });
    const revoke = jest.fn().mockResolvedValue(undefined);
    await deleteConnectedAccount('a1', 'u1', repository as never, revoke);
    expect(revoke).toHaveBeenCalledWith('refresh-api');
    expect(revoke).toHaveBeenCalledWith('refresh-mcp');
    expect(repository.deleteMcp).toHaveBeenCalledWith('a1');
    expect(repository.disconnect).toHaveBeenCalledWith('a1');
  });

  it('não revoga se outra conta ligada usa o mesmo email (a Google tirava-lhe o acesso)', async () => {
    const repository = repositoryWith({
      provider: ConnectionProvider.GMAIL,
      mcp: true,
      others: [{ id: 'a2', hasMcp: true }],
    });
    const revoke = jest.fn().mockResolvedValue(undefined);
    await deleteConnectedAccount('a1', 'u1', repository as never, revoke);
    expect(revoke).not.toHaveBeenCalled();
    expect(repository.deleteMcp).toHaveBeenCalledWith('a1');
  });

  it('noutras apps só desliga', async () => {
    const repository = repositoryWith({
      provider: ConnectionProvider.NEXTCLOUD,
    });
    const revoke = jest.fn();
    await deleteConnectedAccount('a1', 'u1', repository as never, revoke);
    expect(revoke).not.toHaveBeenCalled();
    expect(repository.findMcp).not.toHaveBeenCalled();
    expect(repository.disconnect).toHaveBeenCalled();
  });
});
