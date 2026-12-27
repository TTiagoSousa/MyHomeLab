import { BadRequestException } from '@nestjs/common';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import { CreateNetbirdAccountDto } from '../dto/create-netbird-account.dto';
import { ConnectionProvider } from 'src/generated/prisma/client/client';
import {
  createNetbirdClient,
  normalizeNetbirdUrl,
} from 'src/netbird/netbird.client';

/**
 * Liga o NetBird com um token pessoal de um utilizador de serviço: confirma em /api/peers
 * que o token entra e chega aos peers. Guarda o token cifrado e, em username, o nome do dono
 * do token (de /api/users/current, que o NetBird recusa a alguns tokens: fica sem nome). A mesma conta (o mesmo endereço e o mesmo
 * domínio) já ligada fica com o token novo. Com casa escolhida, fica nessa casa.
 */
export async function createNetbirdAccount(
  dto: CreateNetbirdAccountDto,
  userId: string,
  repository: PrismaConnectedAccountRepository,
) {
  let baseUrl: string;
  try {
    baseUrl = normalizeNetbirdUrl(dto.baseUrl ?? '');
  } catch {
    throw new BadRequestException(
      'Endereço do NetBird inválido. Na cloud é https://api.netbird.io; num NetBird próprio, o endereço do management (ex.: https://netbird.example.com).',
    );
  }
  const token = dto.token.trim();
  let owner: string | null = null;
  let domain: string | null = null;
  try {
    const client = createNetbirdClient(baseUrl, token);
    await client.peers();
    const user = await client.currentUser().catch(() => null);
    owner = user?.name || user?.email || null;
    domain = await client
      .account()
      .then((account) => account.domain ?? null)
      .catch(() => null);
  } catch (error) {
    throw new BadRequestException(
      `Não foi possível ligar ao NetBird: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const place = dto.houseId
    ? { houseId: dto.houseId, roomId: dto.roomId ?? null }
    : {};
  const existing = (
    await repository.findAllByUser(userId, ConnectionProvider.NETBIRD)
  ).find(
    (account) =>
      account.baseUrl === baseUrl &&
      (!domain || !account.emailAddress || account.emailAddress === domain),
  );
  if (existing) {
    return repository.update(existing.id, {
      accessToken: token,
      isActive: true,
      ...(owner ? { username: owner } : {}),
      ...place,
      ...(dto.displayName?.trim()
        ? { displayName: dto.displayName.trim() }
        : {}),
    });
  }
  const created = await repository.create({
    userId,
    provider: ConnectionProvider.NETBIRD,
    displayName: dto.displayName?.trim() || domain || 'NetBird',
    accessToken: token,
    baseUrl,
    username: owner ?? undefined,
    emailAddress: domain ?? undefined,
    isAdmin: true,
  });
  return Object.keys(place).length
    ? repository.update(created.id, place)
    : created;
}
