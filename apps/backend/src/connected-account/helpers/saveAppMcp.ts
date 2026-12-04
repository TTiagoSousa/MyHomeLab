import { ConnectionProvider } from 'src/generated/prisma/client/client';
import {
  exchangeGoogleCode,
  fetchGoogleEmailAddress,
} from '../google/google-oauth.client';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import { checkAppMcp, ownMcpAccount } from './appMcp';

/** O login do Google foi noutra conta (não a desta página). */
export class AppMcpWrongAccountError extends Error {
  constructor(expected: string, got: string) {
    super(`Entraste como ${got}, mas esta conta é ${expected}.`);
  }
}

/**
 * O regresso do consentimento do MCP de uma app (Gmail, Google Drive): troca o código com
 * o cliente de agente, confirma que é a mesma conta Google, guarda o refresh token
 * (cifrado) e verifica logo. Devolve a app da conta (para voltar à página dela).
 */
export async function saveAppMcp(
  code: string,
  userId: string,
  accountId: string,
  repository: PrismaConnectedAccountRepository,
): Promise<ConnectionProvider> {
  const { account, app } = await ownMcpAccount(repository, accountId, userId);
  const tokens = await exchangeGoogleCode(code, 'agent');
  const email = await fetchGoogleEmailAddress(tokens.access_token);
  if (
    account.emailAddress &&
    email.toLowerCase() !== account.emailAddress.toLowerCase()
  ) {
    throw new AppMcpWrongAccountError(account.emailAddress, email);
  }
  const before = await repository.findMcp(accountId);
  const refreshToken = tokens.refresh_token ?? before?.refreshToken;
  if (!refreshToken) {
    throw new Error('O Google não deu um refresh token: liga outra vez.');
  }
  await repository.saveMcp(accountId, refreshToken, tokens.scope.split(' '));
  const saved = await repository.findMcp(accountId);
  if (saved) await checkAppMcp(repository, app, saved);
  return account.provider;
}
