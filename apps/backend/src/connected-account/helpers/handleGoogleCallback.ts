import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import {
  exchangeGoogleCode,
  fetchGoogleEmailAddress,
  GoogleConnectionKind,
  googleKind,
} from '../google/google-oauth.client';
import { ConnectionProvider } from 'src/generated/prisma/client/client';
import { GOOGLE_OAUTH_STATE_AUDIENCE } from 'src/auth/token-audience';
import { AppMcpWrongAccountError, saveAppMcp } from './saveAppMcp';

const PROVIDERS: Record<GoogleConnectionKind, ConnectionProvider> = {
  gmail: ConnectionProvider.GMAIL,
  tasks: ConnectionProvider.GOOGLE_TASKS,
  drive: ConnectionProvider.GOOGLE_DRIVE,
  calendar: ConnectionProvider.GOOGLE_CALENDAR,
};

/**
 * Como acabou a ligação: o browser volta à página de origem com `?google=<error>` quando
 * falha. O MCP de uma app (`app-mcp`) volta à página da conta com `?mcp=<resultado>`.
 */
export interface GoogleCallbackResult {
  kind: GoogleConnectionKind | 'app-mcp';
  error: 'cancelled' | 'failed' | 'wrong-account' | null;
  accountId?: string;
  /** A app da conta do MCP (para voltar à página certa). */
  provider?: ConnectionProvider;
}

const logger = new Logger('GoogleCallback');

/**
 * O regresso do consentimento do Google. Carregar em "Cancelar" lá traz ?error=access_denied
 * e nenhum code: antes dava 500 em JSON; agora volta-se à página com a razão.
 */
export async function handleGoogleCallback(
  code: string | undefined,
  state: string | undefined,
  providerError: string | undefined,
  browserNonce: string | undefined,
  stateJwt: JwtService,
  repository: PrismaConnectedAccountRepository,
): Promise<GoogleCallbackResult> {
  let userId: string;
  let kind: GoogleConnectionKind;
  let mcpAccountId: string | null = null;
  try {
    // Só um state emitido pelo buildGoogleAuthUrl: um cookie de sessão não serve.
    const payload = stateJwt.verify<{
      userId?: unknown;
      kind?: string;
      accountId?: unknown;
      nonce?: unknown;
    }>(state ?? '', { audience: GOOGLE_OAUTH_STATE_AUDIENCE });
    // O state tem de voltar ao browser que o pediu: o nonce dele está no cookie.
    if (
      typeof payload.nonce !== 'string' ||
      !payload.nonce ||
      payload.nonce !== browserNonce
    ) {
      throw new Error('state de outro browser');
    }
    if (typeof payload.userId !== 'string' || !payload.userId) {
      throw new Error('state sem utilizador');
    }
    userId = payload.userId;
    kind = googleKind(payload.kind);
    // 'gmail-mcp' é o nome antigo (consentimentos começados antes da mudança).
    if (
      (payload.kind === 'app-mcp' || payload.kind === 'gmail-mcp') &&
      typeof payload.accountId === 'string'
    ) {
      mcpAccountId = payload.accountId;
    }
  } catch {
    // Sem um state válido não se sabe de quem é: não se liga nada.
    return { kind: 'gmail', error: 'failed' };
  }
  if (mcpAccountId) {
    return handleAppMcp(code, providerError, userId, mcpAccountId, repository);
  }
  if (providerError || !code) {
    return {
      kind,
      error:
        !providerError || providerError === 'access_denied'
          ? 'cancelled'
          : 'failed',
    };
  }
  try {
    await saveGoogleTokens(code, userId, kind, repository);
    return { kind, error: null };
  } catch (error) {
    logger.warn(
      `Falha ao ligar a conta Google (${kind}): ${error instanceof Error ? error.message : String(error)}`,
    );
    return { kind, error: 'failed' };
  }
}

async function handleAppMcp(
  code: string | undefined,
  providerError: string | undefined,
  userId: string,
  accountId: string,
  repository: PrismaConnectedAccountRepository,
): Promise<GoogleCallbackResult> {
  const kind = 'app-mcp';
  if (providerError || !code) {
    const account = await repository.findById(accountId);
    return {
      kind,
      accountId,
      provider: account?.userId === userId ? account.provider : undefined,
      error:
        !providerError || providerError === 'access_denied'
          ? 'cancelled'
          : 'failed',
    };
  }
  try {
    const provider = await saveAppMcp(code, userId, accountId, repository);
    return { kind, accountId, provider, error: null };
  } catch (error) {
    logger.warn(
      `Falha ao ligar o MCP de uma app: ${error instanceof Error ? error.message : String(error)}`,
    );
    const account = await repository.findById(accountId);
    return {
      kind,
      accountId,
      provider: account?.userId === userId ? account.provider : undefined,
      error:
        error instanceof AppMcpWrongAccountError ? 'wrong-account' : 'failed',
    };
  }
}

async function saveGoogleTokens(
  code: string,
  userId: string,
  kind: GoogleConnectionKind,
  repository: PrismaConnectedAccountRepository,
): Promise<void> {
  const provider = PROVIDERS[kind];

  const tokens = await exchangeGoogleCode(code);
  const emailAddress = await fetchGoogleEmailAddress(tokens.access_token);
  const tokenExpiresAt = new Date(Date.now() + tokens.expires_in * 1000);
  const scopes = tokens.scope.split(' ');

  const existing = await repository.findByUserAndEmail(
    userId,
    emailAddress,
    provider,
  );

  // Religar um email que já esteve ligado revive a mesma linha — e com ela as regras
  // que lhe estavam penduradas — em vez de criar uma conta nova e vazia.
  if (existing) {
    await repository.update(existing.id, {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token ?? existing.refreshToken ?? undefined,
      tokenExpiresAt,
      scopes,
      isActive: true,
      disconnectedAt: null,
    });
    await repository.resolveNeedsReconnect(existing);
    return;
  }

  await repository.create({
    userId,
    provider,
    emailAddress,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    tokenExpiresAt,
    scopes,
  });
}
