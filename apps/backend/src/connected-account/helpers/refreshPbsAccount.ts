import { BadRequestException } from '@nestjs/common';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import { ConnectionProvider } from 'src/generated/prisma/client/client';
import { createPbsClient, pbsFullVersion } from 'src/pbs/pbs.client';
import { findConnectedAccount } from './findConnectedAccount';

/**
 * O PBS visto agora: a versão, os datastores com o espaço e o próprio servidor (uptime, CPU e
 * memória), se o token o puder ler.
 */
export async function refreshPbsAccount(
  id: string,
  userId: string,
  repository: PrismaConnectedAccountRepository,
) {
  const account = await findConnectedAccount(id, userId, repository);
  if (account.provider !== ConnectionProvider.PBS) {
    throw new BadRequestException('Esta conta não é um PBS');
  }
  if (!account.baseUrl || !account.accessToken || !account.username) {
    throw new BadRequestException(
      'O PBS já não tem token. Liga-o outra vez com um token novo.',
    );
  }
  try {
    const client = createPbsClient({
      baseUrl: account.baseUrl,
      tokenId: account.username,
      tokenSecret: account.accessToken,
      fingerprint: account.tlsFingerprint,
    });
    const [version, datastores, node] = await Promise.all([
      client.version(),
      client.datastoreUsage(),
      client.nodeStatus().catch(() => null),
    ]);
    return {
      account,
      version: pbsFullVersion(version),
      tokenId: account.username,
      datastores: datastores
        .map((item) => ({
          name: item.store,
          total: item.total ?? null,
          used: item.used ?? null,
          avail: item.avail ?? null,
          error: item.error ?? null,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      node: node
        ? {
            uptime: node.uptime ?? null,
            cpu: node.cpu ?? null,
            memory: node.memory
              ? { used: node.memory.used, total: node.memory.total }
              : null,
          }
        : null,
    };
  } catch (error) {
    throw new BadRequestException(
      `O PBS não respondeu: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
