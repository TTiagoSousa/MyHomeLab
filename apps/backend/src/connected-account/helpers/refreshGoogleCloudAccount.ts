import { BadRequestException } from '@nestjs/common';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import { ConnectionProvider } from 'src/generated/prisma/client/client';
import { readGoogleCloudStatus } from 'src/google-cloud/googleCloudStatus';
import { knownGoogleCloudMcps } from 'src/google-cloud/googleCloud.client';
import { UpdateGoogleCloudAccountDto } from '../dto/create-google-cloud-account.dto';
import { findConnectedAccount } from './findConnectedAccount';

async function googleCloudAccount(
  id: string,
  userId: string,
  repository: PrismaConnectedAccountRepository,
) {
  const account = await findConnectedAccount(id, userId, repository);
  if (account.provider !== ConnectionProvider.GOOGLE_CLOUD) {
    throw new BadRequestException('Esta conta não é do Google Cloud');
  }
  if (!account.accessToken) {
    throw new BadRequestException(
      'O Google Cloud já não tem chave. Liga-o outra vez com a chave da conta de serviço.',
    );
  }
  return account;
}

/** O Google Cloud agora: o projeto e o estado de cada MCP (só lê). */
export async function refreshGoogleCloudAccount(
  id: string,
  userId: string,
  repository: PrismaConnectedAccountRepository,
) {
  const account = await googleCloudAccount(id, userId, repository);
  try {
    return await readGoogleCloudStatus(account);
  } catch (error) {
    throw new BadRequestException(
      `O Google Cloud não respondeu: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

/** Liga ou desliga MCP da Google, muda o projeto, o alcance ou se pode apagar; devolve o estado novo. */
export async function updateGoogleCloudAccount(
  id: string,
  userId: string,
  dto: UpdateGoogleCloudAccountDto,
  repository: PrismaConnectedAccountRepository,
) {
  const account = await googleCloudAccount(id, userId, repository);
  const projectId = dto.projectId?.trim();
  if (
    projectId !== undefined &&
    !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)
  ) {
    throw new BadRequestException(
      'O ID do projeto não é válido (minúsculas, números e hífenes, 6 a 30).',
    );
  }
  await repository.update(account.id, {
    ...(dto.servers ? { scopes: knownGoogleCloudMcps(dto.servers) } : {}),
    ...(projectId ? { username: projectId } : {}),
    ...(dto.scope ? { accountWide: dto.scope === 'account' } : {}),
    ...(dto.allowDelete !== undefined ? { allowDelete: dto.allowDelete } : {}),
  });
  return refreshGoogleCloudAccount(id, userId, repository);
}
