import { BadRequestException } from '@nestjs/common';
import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import { ConnectedAccountRepository } from '../repositories/connected-account-repository';
import { findConnectedAccount } from './findConnectedAccount';

export interface AccountHostInput {
  hostAccountId?: string | null;
  hostResourceUuid?: string | null;
  hostResourceName?: string | null;
}

export type AccountHostData = {
  hostAccountId: string | null;
  hostResourceUuid: string | null;
  hostResourceName: string | null;
};

/**
 * "Instalada em" de uma app: diretamente (null, limpa os três campos) ou por um Coolify
 * do utilizador, com o recurso de lá. Sem `hostAccountId` no pedido não mexe em nada
 * (devolve undefined). O nome do recurso guarda-se para se mostrar sem perguntar ao Coolify.
 */
export async function resolveAccountHost(
  account: ConnectedAccount,
  userId: string,
  input: AccountHostInput,
  repository: ConnectedAccountRepository,
): Promise<AccountHostData | undefined> {
  if (input.hostAccountId === undefined) return undefined;
  if (input.hostAccountId === null)
    return {
      hostAccountId: null,
      hostResourceUuid: null,
      hostResourceName: null,
    };

  if (input.hostAccountId === account.id)
    throw new BadRequestException(
      'Uma app não pode estar instalada nela própria.',
    );
  const host = await findConnectedAccount(
    input.hostAccountId,
    userId,
    repository,
  );
  if (host.provider !== ConnectionProvider.COOLIFY)
    throw new BadRequestException(
      'Só se pode escolher um Coolify como sítio onde a app está instalada.',
    );
  const uuid = input.hostResourceUuid?.trim() || null;
  return {
    hostAccountId: host.id,
    hostResourceUuid: uuid,
    hostResourceName: uuid ? input.hostResourceName?.trim() || null : null,
  };
}
