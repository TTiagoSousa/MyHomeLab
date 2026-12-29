import { BadRequestException } from '@nestjs/common';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import { CreateMediaAppAccountDto } from '../dto/create-media-app-account.dto';
import { ConnectionProvider } from 'src/generated/prisma/client/client';
import {
  createMediaAppClient,
  MEDIA_APPS,
  normalizeMediaAppUrl,
} from 'src/media-stack/media-stack.client';

/**
 * Liga um Radarr, Sonarr, Prowlarr ou Bazarr com a chave de API, ou um qBittorrent com o
 * utilizador e a palavra-passe da WebUI: confirma que é a app certa (a versão) e que a
 * chave ou o login entram. A chave fica cifrada em accessToken e a palavra-passe em
 * appPassword. O mesmo endereço já ligado fica com as credenciais novas.
 */
export async function createMediaAppAccount(
  dto: CreateMediaAppAccountDto,
  userId: string,
  repository: PrismaConnectedAccountRepository,
) {
  const app = MEDIA_APPS[dto.kind];
  const baseUrl = normalizeMediaAppUrl(dto.baseUrl);
  const apiKey = dto.apiKey?.trim() || null;
  const username = dto.username?.trim() || null;
  const password = dto.password ?? null;
  if (app.auth === 'apiKey' && (!apiKey || apiKey.length < 16)) {
    throw new BadRequestException(
      `Falta a chave de API do ${app.name} (Settings → General → API Key).`,
    );
  }
  try {
    await createMediaAppClient(dto.kind, baseUrl, {
      apiKey,
      username,
      password,
    }).version();
  } catch (error) {
    throw new BadRequestException(
      `Não foi possível ligar ao ${app.name}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const provider = ConnectionProvider[dto.kind];
  const credentials =
    app.auth === 'apiKey'
      ? { accessToken: apiKey ?? undefined }
      : {
          username: username ?? undefined,
          appPassword: username ? (password ?? '') : undefined,
        };
  const existing = (await repository.findAllByUser(userId, provider)).find(
    (account) => account.baseUrl === baseUrl,
  );
  if (existing) {
    return repository.update(existing.id, {
      ...credentials,
      isActive: true,
      ...(dto.displayName?.trim()
        ? { displayName: dto.displayName.trim() }
        : {}),
    });
  }
  return repository.create({
    userId,
    provider,
    displayName: dto.displayName?.trim() || app.name,
    baseUrl,
    isAdmin: true,
    ...credentials,
  });
}
