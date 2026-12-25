import { BadRequestException } from '@nestjs/common';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import { CreateZigbeeDongleAccountDto } from '../dto/create-zigbee-dongle-account.dto';
import { ConnectionProvider } from 'src/generated/prisma/client/client';
import {
  normalizeZigbeeDongleUrl,
  probeZigbeeDongle,
  readZigbeeDongle,
  ZIGBEE_DONGLE_USERNAME,
} from 'src/zigbee-dongle/zigbee-dongle.client';
import { zigbeeDongleStatus } from 'src/zigbee-dongle/zigbeeDongleStatus';

/**
 * Liga o SONOFF Dongle-M pelo endereço do painel. Com password, entra no WebSocket do painel
 * (tem de dar) e lê o nome e a versão; sem password, basta que responda. A password fica
 * cifrada em appPassword. O mesmo endereço já ligado fica com os dados novos. Com casa
 * escolhida, fica nessa casa (e entra na Estrutura dela).
 */
export async function createZigbeeDongleAccount(
  dto: CreateZigbeeDongleAccountDto,
  userId: string,
  repository: PrismaConnectedAccountRepository,
) {
  let baseUrl: string;
  try {
    baseUrl = normalizeZigbeeDongleUrl(dto.baseUrl);
  } catch {
    throw new BadRequestException('Endereço do dongle inválido.');
  }
  const password = dto.password ?? '';
  let name: string | null = null;
  let version: string | null = null;
  if (password) {
    try {
      const status = zigbeeDongleStatus(
        await readZigbeeDongle({ baseUrl, password }),
      );
      name = status.name;
      version = status.esp32Version;
    } catch (error) {
      throw new BadRequestException(
        `Não foi possível entrar no dongle: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  } else if (!(await probeZigbeeDongle(baseUrl)).up) {
    throw new BadRequestException(
      'O dongle não respondeu nesse endereço (nem o painel nem a porta Zigbee).',
    );
  }
  const place = dto.houseId
    ? { houseId: dto.houseId, roomId: dto.roomId ?? null }
    : {};
  const existing = (
    await repository.findAllByUser(userId, ConnectionProvider.ZIGBEE_DONGLE)
  ).find((account) => account.baseUrl === baseUrl);
  if (existing) {
    return repository.update(existing.id, {
      username: ZIGBEE_DONGLE_USERNAME,
      appPassword: password,
      ...(version ? { appVersion: version } : {}),
      isActive: true,
      ...place,
      ...(dto.displayName?.trim()
        ? { displayName: dto.displayName.trim() }
        : {}),
    });
  }
  const created = await repository.create({
    userId,
    provider: ConnectionProvider.ZIGBEE_DONGLE,
    displayName: dto.displayName?.trim() || name || 'SONOFF Dongle',
    baseUrl,
    username: ZIGBEE_DONGLE_USERNAME,
    appPassword: password || undefined,
    isAdmin: true,
  });
  const later = { ...(version ? { appVersion: version } : {}), ...place };
  return Object.keys(later).length
    ? repository.update(created.id, later)
    : created;
}
