import { BadRequestException } from '@nestjs/common';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import { CreateGoogleCloudAccountDto } from '../dto/create-google-cloud-account.dto';
import { ConnectionProvider } from 'src/generated/prisma/client/client';
import {
  DEFAULT_GOOGLE_CLOUD_MCPS,
  googleCloudProject,
  googleCloudToken,
  knownGoogleCloudMcps,
  parseServiceAccount,
} from 'src/google-cloud/googleCloud.client';

const PROJECT_ID = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;

/**
 * Liga o Google Cloud com a chave de uma conta de serviço: confirma que a Google dá um
 * token com ela e tenta abrir o projeto (só para o nome: sem resourcemanager.projects.get
 * liga na mesma). Guarda o JSON cifrado (accessToken), o email da conta (emailAddress), o
 * projeto (username; na conta toda, o de omissão), os MCP ligados (scopes), o alcance
 * (accountWide) e se pode apagar (allowDelete). A mesma conta de serviço já ligada com o
 * mesmo alcance (na conta toda; num projeto, o mesmo projeto) fica com a chave nova.
 */
export async function createGoogleCloudAccount(
  dto: CreateGoogleCloudAccountDto,
  userId: string,
  repository: PrismaConnectedAccountRepository,
) {
  const text = dto.serviceAccount.trim();
  let key: ReturnType<typeof parseServiceAccount>;
  let token: string;
  try {
    key = parseServiceAccount(text);
    token = await googleCloudToken(key);
  } catch (error) {
    throw new BadRequestException(
      `Não foi possível ligar ao Google Cloud: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const projectId = dto.projectId?.trim() || key.project_id;
  if (!PROJECT_ID.test(projectId)) {
    throw new BadRequestException(
      'O ID do projeto não é válido (minúsculas, números e hífenes, 6 a 30).',
    );
  }
  const project = await googleCloudProject(token, projectId).catch(() => null);
  const servers = knownGoogleCloudMcps(
    dto.servers ?? DEFAULT_GOOGLE_CLOUD_MCPS,
  );
  const accountWide = dto.scope === 'account';
  const existing = (
    await repository.findAllByUser(userId, ConnectionProvider.GOOGLE_CLOUD)
  ).find(
    (account) =>
      account.emailAddress === key.client_email &&
      account.accountWide === accountWide &&
      (accountWide || account.username === projectId),
  );
  if (existing) {
    return repository.update(existing.id, {
      accessToken: text,
      isActive: true,
      username: projectId,
      ...(dto.allowDelete !== undefined
        ? { allowDelete: dto.allowDelete }
        : {}),
      ...(dto.servers ? { scopes: servers } : {}),
      ...(dto.displayName?.trim()
        ? { displayName: dto.displayName.trim() }
        : {}),
    });
  }
  return repository.create({
    userId,
    provider: ConnectionProvider.GOOGLE_CLOUD,
    displayName: dto.displayName?.trim() || project?.displayName || projectId,
    accessToken: text,
    emailAddress: key.client_email,
    username: projectId,
    scopes: servers,
    accountWide,
    allowDelete: dto.allowDelete ?? false,
  });
}
