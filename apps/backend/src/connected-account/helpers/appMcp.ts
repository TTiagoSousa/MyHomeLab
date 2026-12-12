import { NotFoundException } from '@nestjs/common';
import { ConnectedAccount } from 'src/generated/prisma/client/client';
import {
  GoogleAccessRevokedError,
  googleAgentConfigured,
  refreshGoogleAccessToken,
} from '../google/google-oauth.client';
import { secretFingerprint } from 'src/integrations/secretFingerprint';
import { singleFlight } from 'src/integrations/singleFlight';
import {
  GoogleMcpApp,
  googleMcpApp,
  googleMcpTools,
  grantedServers,
} from '../google/googleMcp.client';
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
  /**
   * Cada MCP da app (Drive, Sheets, Docs): ligado e a responder, com erro, ou por dar
   * (o consentimento guardado não tem a permissão dele — falta Ligar MCP outra vez).
   */
  servers: { key: string; name: string; state: 'on' | 'error' | 'missing' }[];
}

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export function mcpStatus(
  mcp: AppMcp | null,
  app: GoogleMcpApp | null = null,
): AppMcpStatus {
  return {
    available: true,
    configured: googleAgentConfigured(),
    connected: Boolean(mcp),
    scopes: mcp?.scopes ?? [],
    toolCount: mcp?.toolCount ?? null,
    checkedAt: mcp?.checkedAt ?? null,
    lastError: mcp?.lastError ?? null,
    connectedAt: mcp?.createdAt ?? null,
    servers: (app?.servers ?? []).map((server) => ({
      key: server.key,
      name: server.name,
      state: !mcp?.scopes.includes(server.scope)
        ? 'missing'
        : mcp.failedServers.includes(server.key)
          ? 'error'
          : 'on',
    })),
  };
}

/**
 * A conta dele de uma app com MCP oficial (Gmail, Google Drive) e essa app; 404 para
 * outra conta, de outro utilizador, ou de uma app sem MCP.
 */
export async function ownMcpAccount(
  repository: PrismaConnectedAccountRepository,
  id: string,
  userId: string,
): Promise<{ account: ConnectedAccount; app: GoogleMcpApp }> {
  const account = await repository.findById(id);
  const app = account ? googleMcpApp(account.provider) : null;
  if (!account || account.userId !== userId || !app) {
    throw new NotFoundException('Esta conta não existe ou não tem MCP.');
  }
  return { account, app };
}

/** Os tokens de acesso dos MCP em memória, pela impressão do refresh token. */
const mcpTokens = new Map<string, { token: string; until: number }>();
const mcpTokenOnce = singleFlight<string>();
/** Folga antes do fim do token (1 h): uma volta longa não fica com ele a expirar a meio. */
const MCP_TOKEN_MARGIN_MS = 10 * 60_000;

/**
 * Um token de acesso do cliente de agente, para o MCP. Fica guardado até faltarem 10 min
 * (antes pedia-se um à Google em cada volta do chat); `fresh` pede sempre outro (a
 * verificação da página, que tem de ver se o acesso ainda vale).
 */
export async function appMcpAccessToken(
  refreshToken: string,
  options: { fresh?: boolean } = {},
) {
  const key = secretFingerprint(refreshToken);
  const cached = mcpTokens.get(key);
  if (!options.fresh && cached && cached.until > Date.now()) {
    return cached.token;
  }
  return mcpTokenOnce(key, async () => {
    try {
      const refreshed = await refreshGoogleAccessToken(refreshToken, 'agent');
      mcpTokens.set(key, {
        token: refreshed.access_token,
        until:
          Date.now() +
          Math.max(refreshed.expires_in * 1000 - MCP_TOKEN_MARGIN_MS, 60_000),
      });
      return refreshed.access_token;
    } catch (error) {
      mcpTokens.delete(key);
      throw error;
    }
  });
}

/**
 * O token do MCP não veio (num agente): fica o erro na conta, para a página o mostrar.
 * Com o acesso retirado na Google, os servidores passam a falhados e os agentes deixam
 * de tentar até ele voltar a ligar; noutro erro (rede), tenta-se na próxima volta.
 */
export async function recordAppMcpTokenFailure(
  repository: PrismaConnectedAccountRepository,
  app: GoogleMcpApp,
  mcp: AppMcp,
  error: unknown,
): Promise<void> {
  const revoked = error instanceof GoogleAccessRevokedError;
  await repository.markMcpChecked(mcp.accountId, {
    toolCount: null,
    lastError: (revoked
      ? 'A Google retirou o acesso do MCP: volta a ligar o MCP na página da conta.'
      : `Não foi possível pedir o token do MCP: ${errorText(error)}`
    ).slice(0, 500),
    failedServers: revoked
      ? grantedServers(app, mcp.scopes).map((server) => server.key)
      : mcp.failedServers,
  });
}

/**
 * Pede um token e a lista de ferramentas a cada MCP que o consentimento deixa usar; guarda
 * o total, os que falharam (os agentes só deixam de fora esses: um Sheets em baixo não
 * tira o Drive que funciona) e os erros, para a página.
 */
export async function checkAppMcp(
  repository: PrismaConnectedAccountRepository,
  app: GoogleMcpApp,
  mcp: AppMcp,
): Promise<void> {
  const servers = grantedServers(app, mcp.scopes);
  let token: string;
  try {
    token = await appMcpAccessToken(mcp.refreshToken, { fresh: true });
  } catch (error) {
    await repository.markMcpChecked(mcp.accountId, {
      toolCount: null,
      lastError: errorText(error).slice(0, 500),
      failedServers: servers.map((server) => server.key),
    });
    return;
  }
  const results = await Promise.all(
    servers.map(async (server) => {
      try {
        return { server, tools: await googleMcpTools(server, token) };
      } catch (error) {
        return { server, error: errorText(error) };
      }
    }),
  );
  const failed = results.filter((result) => 'error' in result);
  const working = results.filter((result) => 'tools' in result);
  await repository.markMcpChecked(mcp.accountId, {
    toolCount: working.length
      ? working.reduce((sum, result) => sum + (result.tools?.length ?? 0), 0)
      : null,
    lastError: failed.length
      ? failed
          .map((result) => result.error)
          .join(' · ')
          .slice(0, 500)
      : null,
    failedServers: failed.map((result) => result.server.key),
  });
}
