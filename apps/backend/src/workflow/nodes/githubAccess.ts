import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import { PrismaConnectedAccountRepository } from 'src/connected-account/repositories/prisma/prisma-connected-account-repository';

/**
 * A conta GitHub de um passo ou do "Quando": a escolhida (só deste utilizador) ou, sem
 * escolha, a única ligada.
 */
export async function githubAccount(
  accounts: PrismaConnectedAccountRepository,
  userId: string,
  chosen: string,
): Promise<ConnectedAccount> {
  const all = (
    await accounts.findAllByUser(userId, ConnectionProvider.GITHUB)
  ).filter((account) => account.isActive && account.accessToken);
  if (!all.length) {
    throw new Error(
      'Não há nenhuma conta GitHub ligada. Liga-a em Apps ligadas → GitHub.',
    );
  }
  const account = chosen
    ? all.find((item) => item.id === chosen)
    : all.length === 1
      ? all[0]
      : undefined;
  if (!account) {
    throw new Error(
      chosen
        ? 'A conta GitHub escolhida já não está ligada: escolhe outra no passo.'
        : `Há ${all.length} contas GitHub ligadas: escolhe uma no passo.`,
    );
  }
  return account;
}
