import { BadRequestException } from '@nestjs/common';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import { ConnectionProvider } from 'src/generated/prisma/client/client';
import { createCoolifyClient } from 'src/coolify/coolify.client';
import { findConnectedAccount } from './findConnectedAccount';

export interface CoolifyResourceOption {
  uuid: string;
  name: string;
  kind: 'application' | 'service' | 'database';
}

const kindOf = (type?: string): CoolifyResourceOption['kind'] =>
  type === 'application'
    ? 'application'
    : type === 'service'
      ? 'service'
      : 'database';

/**
 * Os recursos de um Coolify (aplicações, serviços e bases de dados), para escolher em
 * "Onde corre → Instalada em" qual deles é a app. Só lê.
 */
export async function listCoolifyResources(
  id: string,
  userId: string,
  repository: PrismaConnectedAccountRepository,
): Promise<CoolifyResourceOption[]> {
  const account = await findConnectedAccount(id, userId, repository);
  if (account.provider !== ConnectionProvider.COOLIFY)
    throw new BadRequestException('Esta conta não é um Coolify');
  if (!account.baseUrl || !account.accessToken)
    throw new BadRequestException(
      'O Coolify já não tem token. Liga-o outra vez com um token novo.',
    );
  try {
    const resources = await createCoolifyClient(
      account.baseUrl,
      account.accessToken,
    ).resources();
    return resources
      .map((item) => ({
        uuid: item.uuid,
        name: item.name,
        kind: kindOf(item.type),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    throw new BadRequestException(
      `O Coolify não respondeu: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
