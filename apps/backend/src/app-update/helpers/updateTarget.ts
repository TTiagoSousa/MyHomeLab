import { AppUpdate } from 'src/generated/prisma/client/client';
import { hostUpdateKind } from './hostUpdateKind';

/**
 * O alvo de uma atualização: a versão ou os pacotes de um servidor, a app, ou a peça dentro
 * dela (as peças do HA e as apps do Nextcloud contam cada uma à parte). Duas do mesmo alvo
 * não andam ao mesmo tempo.
 */
export const updateTarget = (
  update: Pick<
    AppUpdate,
    'accountId' | 'hostServerId' | 'component' | 'hostPackages'
  >,
) =>
  update.hostServerId
    ? `server:${update.hostServerId}:${hostUpdateKind(update)}`
    : `app:${update.accountId}:${update.component ?? ''}`;
