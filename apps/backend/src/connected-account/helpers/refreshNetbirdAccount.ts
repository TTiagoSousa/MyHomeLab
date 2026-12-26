import { BadRequestException } from '@nestjs/common';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import { ConnectionProvider } from 'src/generated/prisma/client/client';
import { createNetbirdClient } from 'src/netbird/netbird.client';
import { readNetbirdStatus } from 'src/netbird/netbirdStatus';
import { findConnectedAccount } from './findConnectedAccount';

/**
 * O NetBird visto agora (só lê): os peers, os grupos, as políticas, as rotas e as redes, o
 * DNS e as definições da conta. Não há versão nem atualizações: na cloud é um serviço de
 * fora e num NetBird próprio a versão do management não vem pela API.
 */
export async function refreshNetbirdAccount(
  id: string,
  userId: string,
  repository: PrismaConnectedAccountRepository,
) {
  const account = await findConnectedAccount(id, userId, repository);
  if (account.provider !== ConnectionProvider.NETBIRD) {
    throw new BadRequestException('Esta conta não é do NetBird');
  }
  if (!account.accessToken || !account.baseUrl) {
    throw new BadRequestException(
      'O NetBird já não tem token. Liga-o outra vez com um token novo.',
    );
  }
  try {
    return await readNetbirdStatus(
      createNetbirdClient(account.baseUrl, account.accessToken),
    );
  } catch (error) {
    throw new BadRequestException(
      `O NetBird não respondeu: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
