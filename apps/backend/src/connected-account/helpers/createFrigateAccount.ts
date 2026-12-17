import { BadRequestException } from '@nestjs/common';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import { CreateFrigateAccountDto } from '../dto/create-frigate-account.dto';
import { ConnectionProvider } from 'src/generated/prisma/client/client';
import {
  createFrigateClient,
  normalizeFrigateUrl,
} from 'src/frigate/frigate.client';

/**
 * Liga um Frigate: confirma que é um Frigate (/api/version) e, com utilizador, que o login
 * entra e lê o estado. Guarda o utilizador em username e a palavra-passe cifrada em
 * accessToken (o JWT do Frigate expira: pede-se outro a cada ligação). Sem utilizador é a
 * porta interna (5000), sem login. O mesmo endereço já ligado fica com as credenciais novas.
 */
export async function createFrigateAccount(
  dto: CreateFrigateAccountDto,
  userId: string,
  repository: PrismaConnectedAccountRepository,
) {
  const baseUrl = normalizeFrigateUrl(dto.baseUrl);
  const username = dto.username?.trim() || null;
  const password = username ? (dto.password ?? '') : null;
  if (username && !password) {
    throw new BadRequestException('Falta a palavra-passe do utilizador.');
  }
  try {
    const client = createFrigateClient({ baseUrl, username, password });
    await client.version();
    await client.stats();
  } catch (error) {
    throw new BadRequestException(
      `Não foi possível ligar ao Frigate: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const existing = (
    await repository.findAllByUser(userId, ConnectionProvider.FRIGATE)
  ).find((account) => account.baseUrl === baseUrl);
  if (existing) {
    // Sem utilizador (a porta 5000) ficam vazios: o cliente só faz login com os dois.
    return repository.update(existing.id, {
      accessToken: password ?? '',
      username: username ?? '',
      isActive: true,
      ...(dto.displayName?.trim()
        ? { displayName: dto.displayName.trim() }
        : {}),
    });
  }
  return repository.create({
    userId,
    provider: ConnectionProvider.FRIGATE,
    displayName: dto.displayName?.trim() || 'Frigate',
    accessToken: password ?? undefined,
    baseUrl,
    username: username ?? undefined,
  });
}
