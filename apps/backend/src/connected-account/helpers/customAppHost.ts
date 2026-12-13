import { BadRequestException } from '@nestjs/common';
import { ConnectionProvider } from 'src/generated/prisma/client/client';
import { ConnectedAccountRepository } from '../repositories/connected-account-repository';
import { findConnectedAccount } from './findConnectedAccount';

/**
 * O Coolify onde corre uma app personalizada nova ("Dentro de uma app"): a app fica no
 * mesmo servidor e CT/VM que ele. Recusa outra app que não um Coolify, ou um Coolify a
 * que ainda não foi dito onde corre (sem isso a app ficava sem servidor e sem ping).
 */
export async function customAppHost(
  hostAccountId: string,
  userId: string,
  repository: ConnectedAccountRepository,
) {
  const host = await findConnectedAccount(hostAccountId, userId, repository);
  if (host.provider !== ConnectionProvider.COOLIFY)
    throw new BadRequestException(
      'Só se pode escolher um Coolify como app onde esta corre.',
    );
  if (!host.serverConnectionId)
    throw new BadRequestException(
      'Esse Coolify ainda não diz onde corre: escolhe o servidor dele em Apps ligadas → Coolify → Onde corre.',
    );
  return host;
}
