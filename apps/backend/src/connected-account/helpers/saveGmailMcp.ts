import {
  exchangeGoogleCode,
  fetchGoogleEmailAddress,
} from '../google/google-oauth.client';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import { checkGmailMcp, ownGmailAccount } from './gmailMcp';

/** O login do Google foi noutra conta (não a desta página). */
export class GmailMcpWrongAccountError extends Error {
  constructor(expected: string, got: string) {
    super(`Entraste como ${got}, mas esta conta é ${expected}.`);
  }
}

/**
 * O regresso do consentimento do MCP do Gmail: troca o código com o cliente de agente,
 * confirma que é a mesma conta Gmail, guarda o refresh token (cifrado) e verifica logo.
 */
export async function saveGmailMcp(
  code: string,
  userId: string,
  accountId: string,
  repository: PrismaConnectedAccountRepository,
): Promise<void> {
  const account = await ownGmailAccount(repository, accountId, userId);
  const tokens = await exchangeGoogleCode(code, 'agent');
  const email = await fetchGoogleEmailAddress(tokens.access_token);
  if (
    account.emailAddress &&
    email.toLowerCase() !== account.emailAddress.toLowerCase()
  ) {
    throw new GmailMcpWrongAccountError(account.emailAddress, email);
  }
  const before = await repository.findMcp(accountId);
  const refreshToken = tokens.refresh_token ?? before?.refreshToken;
  if (!refreshToken) {
    throw new Error('O Google não deu um refresh token: liga outra vez.');
  }
  await repository.saveMcp(accountId, refreshToken, tokens.scope.split(' '));
  const saved = await repository.findMcp(accountId);
  if (saved) await checkGmailMcp(repository, saved);
}
