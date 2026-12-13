import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import { UpdateConnectedAccountDto } from '../dto/update-connected-account.dto';
import { findConnectedAccount } from './findConnectedAccount';
import { assertOwnServer } from './assertOwnServer';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConnectionProvider } from 'src/generated/prisma/client/client';
import { normalizeCustomAppUrl } from './createCustomAppAccount';
import { resolveAccountHost } from './resolveAccountHost';
import { resolveRoomId } from 'src/house/helpers/resolveRoomId';

export async function updateConnectedAccount(
  id: string,
  userId: string,
  dto: UpdateConnectedAccountDto,
  repository: PrismaConnectedAccountRepository,
) {
  const account = await findConnectedAccount(id, userId, repository);
  await assertOwnServer(userId, dto.serverConnectionId, repository);
  if (dto.houseId && !(await repository.ownsHouse(userId, dto.houseId)))
    throw new NotFoundException('Essa casa já não existe.');
  const {
    displayName,
    baseUrl,
    hostAccountId,
    hostResourceUuid,
    hostResourceName,
    roomId: wantedRoomId,
    ...location
  } = dto;
  const finalHouseId =
    dto.houseId === undefined ? account.houseId : dto.houseId;
  const roomId = await resolveRoomId(
    {
      roomId: wantedRoomId,
      houseId: finalHouseId,
      houseChanged: finalHouseId !== account.houseId,
    },
    (id) => repository.findRoom(id),
  );
  const host = await resolveAccountHost(
    account,
    userId,
    { hostAccountId, hostResourceUuid, hostResourceName },
    repository,
  );
  const rest = {
    ...location,
    ...(host ?? {}),
    ...(roomId !== undefined ? { roomId } : {}),
  };
  if (displayName === undefined && baseUrl === undefined) {
    const updated = await repository.update(id, rest);
    // Um Coolify que muda de sítio leva consigo as apps personalizadas que correm nele.
    if (account.provider === ConnectionProvider.COOLIFY)
      await repository.moveHostedCustomApps(
        id,
        {
          serverConnectionId: account.serverConnectionId,
          guestVmid: account.guestVmid,
        },
        {
          serverConnectionId: updated.serverConnectionId,
          guestVmid: updated.guestVmid,
        },
      );
    return updated;
  }
  // O nome e o endereço só mudam numa app personalizada (as outras vêm da ligação).
  if (account.provider !== ConnectionProvider.CUSTOM_APP)
    throw new BadRequestException(
      'O nome e o endereço só se mudam numa app personalizada.',
    );
  if (displayName !== undefined && !displayName.trim())
    throw new BadRequestException('Dá um nome à app.');
  return repository.update(id, {
    ...rest,
    ...(displayName !== undefined ? { displayName: displayName.trim() } : {}),
    ...(baseUrl !== undefined
      ? { baseUrl: normalizeCustomAppUrl(baseUrl) }
      : {}),
  });
}
