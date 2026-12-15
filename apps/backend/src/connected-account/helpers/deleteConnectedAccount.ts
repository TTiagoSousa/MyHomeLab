import { ConnectionProvider } from 'src/generated/prisma/client/client';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import { revokeGoogleToken } from '../google/google-oauth.client';
import { findConnectedAccount } from './findConnectedAccount';

const GOOGLE_PROVIDERS: ConnectionProvider[] = [
  ConnectionProvider.GMAIL,
  ConnectionProvider.GOOGLE_TASKS,
  ConnectionProvider.GOOGLE_DRIVE,
  ConnectionProvider.GOOGLE_CALENDAR,
];

/**
 * Desliga a conta. Numa conta Google, tira também o acesso na Google (o token da API e
 * o do MCP dos agentes) e apaga o MCP: antes a autorização continuava válida e, ao
 * religar, tudo reaparecia sozinho. A Google revoga a autorização inteira do cliente
 * para esse email, por isso só se revoga quando nenhuma outra conta ligada (Gmail,
 * Tasks, Drive, de quem for) usa o mesmo email.
 */
export async function deleteConnectedAccount(
  id: string,
  userId: string,
  repository: PrismaConnectedAccountRepository,
  revoke: (token: string) => Promise<void> = revokeGoogleToken,
) {
  const account = await findConnectedAccount(id, userId, repository);
  if (GOOGLE_PROVIDERS.includes(account.provider)) {
    const others = account.emailAddress
      ? await repository.otherLiveGoogleAccounts(id, account.emailAddress)
      : [];
    if (account.refreshToken && !others.length) {
      await revoke(account.refreshToken);
    }
    const mcp = await repository.findMcp(id);
    if (mcp) {
      if (!others.some((other) => other.hasMcp)) {
        await revoke(mcp.refreshToken);
      }
      await repository.deleteMcp(id);
    }
  }
  await repository.disconnect(id);
}
