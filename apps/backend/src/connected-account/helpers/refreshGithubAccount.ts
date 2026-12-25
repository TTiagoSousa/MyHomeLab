import { BadRequestException } from '@nestjs/common';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import { ConnectionProvider } from 'src/generated/prisma/client/client';
import { createGithubClient } from 'src/github/github.client';
import { findConnectedAccount } from './findConnectedAccount';

/**
 * O GitHub visto agora: de quem é o token, os âmbitos (só nos clássicos), quando expira
 * e o limite de pedidos à API. Não há versão nem atualizações (é um serviço de fora).
 */
export async function refreshGithubAccount(
  id: string,
  userId: string,
  repository: PrismaConnectedAccountRepository,
) {
  const account = await findConnectedAccount(id, userId, repository);
  if (account.provider !== ConnectionProvider.GITHUB) {
    throw new BadRequestException('Esta conta não é do GitHub');
  }
  if (!account.accessToken) {
    throw new BadRequestException(
      'O GitHub já não tem token. Liga-o outra vez com um token novo.',
    );
  }
  try {
    const client = createGithubClient(account.accessToken);
    const [checked, rate] = await Promise.all([
      client.user(),
      client.rateLimit().catch(() => null),
    ]);
    return {
      login: checked.user.login,
      name: checked.user.name ?? null,
      avatarUrl: checked.user.avatar_url ?? null,
      htmlUrl: checked.user.html_url ?? null,
      scopes: checked.scopes,
      tokenExpiresAt: checked.expiresAt,
      rateLimit: rate
        ? {
            limit: rate.limit,
            remaining: rate.remaining,
            used: rate.used,
            resetAt: new Date(rate.reset * 1000).toISOString(),
          }
        : null,
    };
  } catch (error) {
    throw new BadRequestException(
      `O GitHub não respondeu: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
