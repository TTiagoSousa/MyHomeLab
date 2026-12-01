import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import { UpdateConnectedAccountDto } from '../dto/update-connected-account.dto';
import { findConnectedAccount } from './findConnectedAccount';
import { assertOwnServer } from './assertOwnServer';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConnectionProvider } from 'src/generated/prisma/client/client';
import { normalizeCustomAppUrl } from './createCustomAppAccount';
import { resolveAccountHost } from './resolveAccountHost';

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
    ...location
  } = dto;
  const host = await resolveAccountHost(
    account,
    userId,
    { hostAccountId, hostResourceUuid, hostResourceName },
    repository,
  );
  const rest = { ...location, ...(host ?? {}) };
  if (displayName === undefined && baseUrl === undefined)
    return repository.update(id, rest);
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
