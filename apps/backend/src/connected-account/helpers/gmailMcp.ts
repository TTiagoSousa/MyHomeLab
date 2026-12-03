import { NotFoundException } from '@nestjs/common';
import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import {
  googleAgentConfigured,
  refreshGoogleAccessToken,
} from '../google/google-oauth.client';
import { gmailMcpTools } from '../google/gmailMcp.client';
import { AppMcp } from '../repositories/connected-account-repository';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';

/** O que a página mostra do MCP de uma conta (sem o token). */
export interface AppMcpStatus {
  /** Se esta app tem um MCP oficial que o MyHomeLab saiba ligar. */
  available: boolean;
  /** Se o cliente OAuth de agente está no .env. */
  configured: boolean;
  connected: boolean;
  scopes: string[];
  toolCount: number | null;
  checkedAt: Date | null;
  lastError: string | null;
  connectedAt: Date | null;
}

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export function mcpStatus(mcp: AppMcp | null): AppMcpStatus {
  return {
    available: true,
    configured: googleAgentConfigured(),
    connected: Boolean(mcp),
    scopes: mcp?.scopes ?? [],
    toolCount: mcp?.toolCount ?? null,
    checkedAt: mcp?.checkedAt ?? null,
    lastError: mcp?.lastError ?? null,
    connectedAt: mcp?.createdAt ?? null,
  };
}

/** A conta Gmail dele (404 para outra conta, de outro utilizador, ou de outra app). */
export async function ownGmailAccount(
  repository: PrismaConnectedAccountRepository,
  id: string,
  userId: string,
): Promise<ConnectedAccount> {
  const account = await repository.findById(id);
  if (
    !account ||
    account.userId !== userId ||
    account.provider !== ConnectionProvider.GMAIL
  ) {
    throw new NotFoundException('Esta conta Gmail não existe.');
  }
  return account;
}

/** Um token de acesso novo (1 hora) do cliente de agente, para o MCP. */
export async function gmailMcpAccessToken(refreshToken: string) {
  return (await refreshGoogleAccessToken(refreshToken, 'agent')).access_token;
}

/** Pede um token e a lista de ferramentas ao MCP; guarda o resultado (ou o erro). */
export async function checkGmailMcp(
  repository: PrismaConnectedAccountRepository,
  mcp: AppMcp,
): Promise<void> {
  try {
    const tools = await gmailMcpTools(
      await gmailMcpAccessToken(mcp.refreshToken),
    );
    await repository.markMcpChecked(mcp.accountId, {
      toolCount: tools.length,
      lastError: null,
    });
  } catch (error) {
    await repository.markMcpChecked(mcp.accountId, {
      toolCount: null,
      lastError: errorText(error).slice(0, 500),
    });
  }
}
