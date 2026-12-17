import { NotFoundException } from '@nestjs/common';
import { ConnectionProvider } from 'src/generated/prisma/client/client';
import { PrismaConnectedAccountRepository } from 'src/connected-account/repositories/prisma/prisma-connected-account-repository';
import { ensureFreshAccessToken } from 'src/connected-account/helpers/ensureFreshAccessToken';

export interface MailAccount {
  id: string;
  email: string;
  /** O token de acesso (renovado quando está para expirar). */
  token: () => Promise<string>;
}

/**
 * As contas Gmail ligadas dele (só as ativas), ou só a pedida. Uma conta que não é dele,
 * que foi desligada ou que não é Gmail conta como não encontrada.
 */
export async function gmailAccountsFor(
  userId: string,
  repository: PrismaConnectedAccountRepository,
  accountId?: string | null,
): Promise<MailAccount[]> {
  const accounts = (
    await repository.findAllByUser(userId, ConnectionProvider.GMAIL)
  ).filter(
    (account) => account.isActive && (!accountId || account.id === accountId),
  );
  if (accountId && !accounts.length) {
    throw new NotFoundException('Conta de email não encontrada');
  }
  return accounts.map((account) => ({
    id: account.id,
    email: account.emailAddress ?? '',
    token: () => ensureFreshAccessToken(account.id, repository),
  }));
}
