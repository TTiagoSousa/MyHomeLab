import { BadRequestException } from '@nestjs/common';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import { CreateGithubAccountDto } from '../dto/create-github-account.dto';
import { ConnectionProvider } from 'src/generated/prisma/client/client';
import { createGithubClient } from 'src/github/github.client';

/**
 * Liga o GitHub com um token pessoal: confirma em /user que o token entra e de quem é.
 * Guarda o token cifrado e o login em `username`. O mesmo login já ligado fica com o
 * token novo (não se duplica a conta).
 */
export async function createGithubAccount(
  dto: CreateGithubAccountDto,
  userId: string,
  repository: PrismaConnectedAccountRepository,
) {
  const token = dto.token.trim();
  let checked: Awaited<
    ReturnType<ReturnType<typeof createGithubClient>['user']>
  >;
  try {
    checked = await createGithubClient(token).user();
  } catch (error) {
    throw new BadRequestException(
      `Não foi possível ligar ao GitHub: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const login = checked.user.login;
  const tokenData = {
    accessToken: token,
    scopes: checked.scopes ?? [],
    tokenExpiresAt: checked.expiresAt ? new Date(checked.expiresAt) : null,
  };
  const existing = (
    await repository.findAllByUser(userId, ConnectionProvider.GITHUB)
  ).find((account) => account.username?.toLowerCase() === login.toLowerCase());
  if (existing) {
    return repository.update(existing.id, {
      ...tokenData,
      username: login,
      isActive: true,
      ...(dto.displayName?.trim()
        ? { displayName: dto.displayName.trim() }
        : {}),
    });
  }
  return repository.create({
    userId,
    provider: ConnectionProvider.GITHUB,
    displayName: dto.displayName?.trim() || login,
    username: login,
    accessToken: tokenData.accessToken,
    scopes: tokenData.scopes,
    tokenExpiresAt: tokenData.tokenExpiresAt ?? undefined,
  });
}
