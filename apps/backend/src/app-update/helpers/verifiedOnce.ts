import { AppUpdate, AppUpdateStatus } from 'src/generated/prisma/client/client';

/**
 * Em Waiting for reply depois de uma verificação (com o resultado do "depois" ou
 * com a verificação começada): a versão nova já foi vista e verificada. Não volta
 * sozinha a Verifying a cada volta das peças do HA ou das apps do Nextcloud —
 * senão a mesma verificação falhada repetia-se sem fim (e gastava tokens).
 */
export const verifiedOnce = (
  update: Pick<AppUpdate, 'status' | 'afterChecks' | 'verifyStartedAt'>,
): boolean =>
  update.status === AppUpdateStatus.WAITING &&
  (update.afterChecks !== null || update.verifyStartedAt !== null);
