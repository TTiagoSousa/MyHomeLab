import { BadRequestException } from '@nestjs/common';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import { CreatePbsAccountDto } from '../dto/create-pbs-account.dto';
import { ConnectionProvider } from 'src/generated/prisma/client/client';
import {
  createPbsClient,
  normalizePbsFingerprint,
  normalizePbsUrl,
} from 'src/pbs/pbs.client';

/**
 * Liga um Proxmox Backup Server com um token de API: confirma que o token entra (a versão) e
 * que lê os datastores. Guarda o id do token em username, o segredo cifrado em accessToken e a
 * impressão digital do certificado, se houver. O mesmo endereço já ligado fica com o token novo.
 */
export async function createPbsAccount(
  dto: CreatePbsAccountDto,
  userId: string,
  repository: PrismaConnectedAccountRepository,
) {
  let baseUrl: string;
  try {
    baseUrl = normalizePbsUrl(dto.baseUrl);
  } catch {
    throw new BadRequestException(
      'O endereço não é válido (ex.: https://192.168.1.20:8007)',
    );
  }
  const fingerprint = dto.fingerprint?.trim()
    ? normalizePbsFingerprint(dto.fingerprint)
    : null;
  if (dto.fingerprint?.trim() && !fingerprint) {
    throw new BadRequestException(
      'A impressão digital é o SHA-256 do certificado: 32 pares hexadecimais separados por ":"',
    );
  }
  const tokenId = dto.tokenId.trim();
  const tokenSecret = dto.tokenSecret.trim();
  try {
    const client = createPbsClient({
      baseUrl,
      tokenId,
      tokenSecret,
      fingerprint,
    });
    await client.version();
    await client.datastoreUsage();
  } catch (error) {
    throw new BadRequestException(
      error instanceof Error ? error.message : String(error),
    );
  }
  const existing = (
    await repository.findAllByUser(userId, ConnectionProvider.PBS)
  ).find((account) => account.baseUrl === baseUrl);
  if (existing) {
    return repository.update(existing.id, {
      accessToken: tokenSecret,
      username: tokenId,
      tlsFingerprint: fingerprint,
      isActive: true,
      ...(dto.displayName?.trim()
        ? { displayName: dto.displayName.trim() }
        : {}),
    });
  }
  return repository.create({
    userId,
    provider: ConnectionProvider.PBS,
    displayName: dto.displayName?.trim() || 'PBS',
    accessToken: tokenSecret,
    baseUrl,
    username: tokenId,
    tlsFingerprint: fingerprint ?? undefined,
  });
}
