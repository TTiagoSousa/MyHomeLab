import { BadRequestException } from '@nestjs/common';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import { ConnectionProvider } from 'src/generated/prisma/client/client';
import { createStirlingClient } from 'src/stirling/stirling.client';
import { findConnectedAccount } from './findConnectedAccount';

/**
 * Liga o MCP do Stirling-PDF (mcp.enabled, com a chave de API em vez do OAuth) e reinicia-o.
 * Precisa de uma chave de administrador; o MCP responde quando o Stirling voltar (uns
 * segundos a um minuto). Se o Stirling não se deixar reiniciar pela API, `restartNeeded`:
 * as definições ficam gravadas e falta reiniciá-lo à mão.
 */
export async function enableStirlingMcp(
  id: string,
  userId: string,
  repository: PrismaConnectedAccountRepository,
) {
  const account = await findConnectedAccount(id, userId, repository);
  if (account.provider !== ConnectionProvider.STIRLING_PDF) {
    throw new BadRequestException('Esta conta não é um Stirling-PDF');
  }
  if (!account.baseUrl || !account.accessToken) {
    throw new BadRequestException(
      'O Stirling-PDF já não tem chave. Liga-o outra vez com uma chave nova.',
    );
  }
  const client = createStirlingClient(account.baseUrl, account.accessToken);
  const probe = await client.mcpProbe();
  if ('tools' in probe && probe.tools.length) {
    return { restarting: false, restartNeeded: false };
  }
  try {
    const restarted = await client.enableMcp();
    return { restarting: restarted, restartNeeded: !restarted };
  } catch (error) {
    throw new BadRequestException(
      `Não foi possível ligar o MCP: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
