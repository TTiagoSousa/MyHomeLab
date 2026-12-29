import { BadRequestException } from '@nestjs/common';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import { ConnectedAccount } from 'src/generated/prisma/client/client';
import {
  createMediaAppClient,
  isMediaAppKind,
  MEDIA_APPS,
  MediaAppQueueItem,
} from 'src/media-stack/media-stack.client';
import { findConnectedAccount } from './findConnectedAccount';

/** O cliente de uma conta já ligada (a chave ou o login guardados). */
export function mediaAppClientFor(account: ConnectedAccount) {
  if (!isMediaAppKind(account.provider) || !account.baseUrl) {
    throw new BadRequestException(
      'Esta conta não é uma app de filmes e séries',
    );
  }
  return createMediaAppClient(account.provider, account.baseUrl, {
    apiKey: account.accessToken,
    username: account.username,
    password: account.appPassword,
  });
}

/** A app vista agora: a versão, o que tem, o que falta, a fila e os avisos de saúde. */
export async function refreshMediaAppAccount(
  id: string,
  userId: string,
  repository: PrismaConnectedAccountRepository,
) {
  const account = await findConnectedAccount(id, userId, repository);
  if (!isMediaAppKind(account.provider)) {
    throw new BadRequestException(
      'Esta conta não é uma app de filmes e séries',
    );
  }
  const name = MEDIA_APPS[account.provider].name;
  try {
    const client = mediaAppClientFor(account);
    const [status, queue] = await Promise.all([
      client.status(),
      client.queue().catch((): MediaAppQueueItem[] => []),
    ]);
    return { account, ...status, queueItems: queue.slice(0, 20) };
  } catch (error) {
    throw new BadRequestException(
      `O ${name} não respondeu: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
