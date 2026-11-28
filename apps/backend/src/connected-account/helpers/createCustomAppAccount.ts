import { BadRequestException } from '@nestjs/common';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import { CreateCustomAppAccountDto } from '../dto/create-custom-app-account.dto';
import { ConnectionProvider } from 'src/generated/prisma/client/client';

/** O endereço sem espaços nem barra final, para o mesmo endereço não ficar duas vezes. */
export function normalizeCustomAppUrl(raw: string): string {
  const value = raw.trim().replace(/\/+$/, '');
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new BadRequestException('O endereço da app não é válido.');
  }
  if (!/^https?:$/.test(url.protocol)) {
    throw new BadRequestException(
      'O endereço da app tem de começar por http:// ou https://.',
    );
  }
  return value;
}

/**
 * Guarda uma app personalizada (nome + endereço). Não se liga a ela: quem a vigia é o
 * monitor que o syncApps cria a partir do baseUrl e do servidor. O mesmo endereço já
 * guardado fica com o nome novo em vez de aparecer repetido.
 */
export async function createCustomAppAccount(
  dto: CreateCustomAppAccountDto,
  userId: string,
  repository: PrismaConnectedAccountRepository,
) {
  const baseUrl = normalizeCustomAppUrl(dto.baseUrl);
  const displayName = dto.displayName.trim();
  if (!displayName) {
    throw new BadRequestException('Dá um nome à app.');
  }
  // Sem servidor não há monitor, e vigiar é tudo o que esta app faz.
  if (!dto.serverConnectionId) {
    throw new BadRequestException('Escolhe o servidor onde a app corre.');
  }

  const existing = (
    await repository.findAllByUser(userId, ConnectionProvider.CUSTOM_APP)
  ).find((account) => account.baseUrl === baseUrl);
  if (existing) {
    return repository.update(existing.id, { displayName, isActive: true });
  }

  return repository.create({
    userId,
    provider: ConnectionProvider.CUSTOM_APP,
    displayName,
    baseUrl,
  });
}
