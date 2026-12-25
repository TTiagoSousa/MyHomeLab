import { BadRequestException } from '@nestjs/common';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import { ConnectionProvider } from 'src/generated/prisma/client/client';
import {
  probeZigbeeDongle,
  readZigbeeDongle,
  ZigbeeDongleError,
  ZigbeeDongleRaw,
} from 'src/zigbee-dongle/zigbee-dongle.client';
import {
  zigbeeDongleStatus,
  ZigbeeDongleStatus,
} from 'src/zigbee-dongle/zigbeeDongleStatus';
import { findConnectedAccount } from './findConnectedAccount';

/**
 * O dongle visto agora: entra no painel (com a password guardada, se houver), lê e fecha.
 * Desligado ou sem password não é um erro: volta `online` e `error`, e `dongle` a null.
 * Sem entrar, vê-se só se o painel (ou a porta Zigbee) responde.
 */
export async function refreshZigbeeDongleAccount(
  id: string,
  userId: string,
  repository: PrismaConnectedAccountRepository,
) {
  const account = await findConnectedAccount(id, userId, repository);
  if (account.provider !== ConnectionProvider.ZIGBEE_DONGLE) {
    throw new BadRequestException('Esta conta não é um SONOFF Dongle');
  }
  if (!account.baseUrl) {
    throw new BadRequestException(
      'O dongle já não tem endereço. Liga-o outra vez.',
    );
  }
  const checkedAt = new Date().toISOString();
  let raw: ZigbeeDongleRaw | null = null;
  let error: string | null = null;
  let passwordRequired = false;
  try {
    raw = await readZigbeeDongle({
      baseUrl: account.baseUrl,
      password: account.appPassword,
    });
  } catch (failure) {
    error = failure instanceof Error ? failure.message : String(failure);
    passwordRequired =
      failure instanceof ZigbeeDongleError && failure.passwordRequired;
  }
  const dongle: ZigbeeDongleStatus | null = raw
    ? zigbeeDongleStatus(raw)
    : null;
  const reachable = raw ? null : await probeZigbeeDongle(account.baseUrl);
  const checked =
    dongle?.esp32Version && dongle.esp32Version !== account.appVersion
      ? await repository.update(account.id, {
          appVersion: dongle.esp32Version,
        })
      : account;
  return {
    account: checked,
    online: Boolean(raw) || Boolean(reachable?.up),
    loggedIn: Boolean(raw),
    passwordRequired,
    passwordSaved: Boolean(account.appPassword),
    reachable,
    error,
    checkedAt,
    dongle,
    raw,
  };
}
