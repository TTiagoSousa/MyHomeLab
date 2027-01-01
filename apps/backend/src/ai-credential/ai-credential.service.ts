import {
  BadRequestException,
  Injectable,
  PreconditionFailedException,
} from '@nestjs/common';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { PrismaService } from 'src/prisma/prisma.service';
import Anthropic from '@anthropic-ai/sdk';
import {
  AiCredential,
  AiMode,
  AiProvider,
  Role,
} from 'src/generated/prisma/client/client';
import { encryptToken, decryptToken } from 'src/utils/crypto/token-cipher';
import {
  ClaudeCodeError,
  claudeBin,
  runClaudeCode,
} from 'src/claude-code/claudeCode.runner';
import { turnState } from 'src/claude-code/claudeCodeQueue';
import { AI_ERRORS } from './ai-providers';
import {
  AiClient,
  AiModels,
  CLAUDE_CODE_MODELS,
  DEFAULT_MODELS,
  createAiClient,
} from './ai-client';
import { createApiClient, testApiKey } from './claudeApiClient';

const run = promisify(execFile);

export type AiProviderId = 'claude-code' | 'claude-api';

/** Por onde corre a IA: só o Claude Code, só a API, ou a API com o Claude Code para os MCP. */
export type AiModeId = 'claude-code' | 'claude-api' | 'mixed';

const MODE_OF: Record<AiModeId, AiMode> = {
  'claude-code': AiMode.CLAUDE_CODE,
  'claude-api': AiMode.CLAUDE_API,
  mixed: AiMode.MIXED,
};

const modeId = (mode: AiMode | undefined): AiModeId =>
  mode === AiMode.CLAUDE_API
    ? 'claude-api'
    : mode === AiMode.MIXED
      ? 'mixed'
      : 'claude-code';

export interface AiCredentialView {
  provider: AiProviderId;
  /** Os últimos 4 do token ou da chave guardada; vazio = nenhum (no Claude Code, o login da máquina). */
  keyHint: string;
  usesMachineLogin: boolean;
  /** Sem token e sem direito ao login da máquina (só o admin o usa): tem de guardar o seu. */
  needsToken: boolean;
  /** Se dá para o usar: o Claude Code com o token ou o login da máquina; a API com a chave. */
  configured: boolean;
  updatedAt: Date | null;
  isActive: boolean;
  models: AiModels;
  defaultModels: AiModels;
}

export interface ClaudeCodeStatus {
  installed: boolean;
  version: string | null;
  loggedIn: boolean;
  authMethod: string | null;
  subscription: string | null;
  expiresAt: string | null;
  usesToken: boolean;
  error: string | null;
}

export const DEFAULT_MAX_CLAUDE_CODE_RUNS = 2;
export const MAX_CLAUDE_CODE_RUNS = 6;

/** O modo da IA e quantos trabalhos do Claude Code correm ao mesmo tempo, por utilizador. */
export interface AiRoutingView {
  mode: AiModeId;
  /** Se a API (e o modo Misto) se pode escolher: precisa da chave guardada. */
  apiAvailable: boolean;
  maxClaudeCodeRuns: number;
  /** Agora, no Claude Code: os trabalhos a correr e os à espera de vez. */
  claudeCode: { running: number; waiting: number };
}

export const PROVIDER_OF: Record<AiProviderId, AiProvider> = {
  'claude-code': AiProvider.CLAUDE_CODE,
  'claude-api': AiProvider.CLAUDE_API,
};

const modelsOf = (row: AiCredential | null): AiModels => ({
  main: row?.mainModel ?? DEFAULT_MODELS.main,
  agent: row?.agentModel ?? DEFAULT_MODELS.agent,
});

const tokenOf = (row: AiCredential | null) =>
  row?.apiKey ? decryptToken(row.apiKey) : null;

/**
 * A IA de cada utilizador, num de três modos (AiRouting.mode):
 * - o Claude Code desta máquina, com a subscrição dele: o login da máquina (`claude auth
 *   login`) ou um token de longa duração (`claude setup-token`);
 * - a API da Anthropic, com a chave dele (paga ao uso);
 * - o Misto: a API para tudo, e o Claude Code só quando um agente precisa de um MCP
 *   ligado diretamente (a API não chega a eles) — o agente passa-lhe o pedido.
 * O token e a chave guardam-se cifrados e nunca voltam ao browser — só os últimos 4
 * caracteres. O limite de custo é o da linha ativa (a API no modo API, o Claude Code nos outros).
 */
@Injectable()
export class AiCredentialService {
  constructor(private readonly prisma: PrismaService) {}

  private row(userId: string, provider: AiProvider) {
    return this.prisma.aiCredential.findUnique({
      where: { userId_provider: { userId, provider } },
    });
  }

  /**
   * O login da máquina é a subscrição do dono do servidor: só o admin o usa. Os outros
   * utilizadores guardam o seu token, para não gastarem a subscrição dele.
   */
  private async mayUseMachineLogin(userId: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    return user?.role === Role.ADMIN;
  }

  async list(userId: string): Promise<AiCredentialView[]> {
    const [code, api, machine, routing] = await Promise.all([
      this.row(userId, AiProvider.CLAUDE_CODE),
      this.row(userId, AiProvider.CLAUDE_API),
      this.mayUseMachineLogin(userId),
      this.routingRow(userId),
    ]);
    const needsToken = !code?.apiKey && !machine;
    const mode = this.modeOf(routing?.mode, api);
    return [
      {
        provider: 'claude-code',
        keyHint: code?.keyHint ?? '',
        usesMachineLogin: !code?.apiKey && machine,
        needsToken,
        configured: !needsToken,
        updatedAt: code?.updatedAt ?? null,
        isActive: mode !== 'claude-api',
        models: modelsOf(code),
        defaultModels: DEFAULT_MODELS,
      },
      {
        provider: 'claude-api',
        keyHint: api?.keyHint ?? '',
        usesMachineLogin: false,
        needsToken: false,
        configured: Boolean(api?.apiKey),
        updatedAt: api?.updatedAt ?? null,
        isActive: mode !== 'claude-code',
        models: modelsOf(api),
        defaultModels: DEFAULT_MODELS,
      },
    ];
  }

  /** O modo guardado; sem a chave da API, só o Claude Code. */
  private modeOf(mode: AiMode | undefined, api: AiCredential | null) {
    return api?.apiKey ? modeId(mode) : 'claude-code';
  }

  /**
   * A IA do utilizador, pelo modo escolhido, com a chave e os modelos de cada fornecedor.
   * O Claude Code leva a vez na fila (claudeCodeQueue). No modo Misto é a API, com o
   * Claude Code ao lado (handoff) para os pedidos que precisam de um MCP — se ele o puder
   * usar (com token, ou o admin com o login da máquina).
   */
  async getClient(userId: string): Promise<AiClient> {
    const [code, api, routing, machine] = await Promise.all([
      this.row(userId, AiProvider.CLAUDE_CODE),
      this.row(userId, AiProvider.CLAUDE_API),
      this.routingRow(userId),
      this.mayUseMachineLogin(userId),
    ]);
    const token = tokenOf(code);
    const mode = this.modeOf(routing?.mode, api);
    const claudeCode = () =>
      createAiClient(token, modelsOf(code), {
        key: userId,
        max: routing?.maxClaudeCodeRuns ?? DEFAULT_MAX_CLAUDE_CODE_RUNS,
      });
    if (mode !== 'claude-code') {
      const client = createApiClient(tokenOf(api)!, modelsOf(api));
      if (mode === 'mixed' && (token || machine)) client.handoff = claudeCode();
      return client;
    }
    if (!token && !machine) {
      throw new PreconditionFailedException({
        code: AI_ERRORS.KEY_MISSING,
        message:
          'Sem token do Claude Code. Guarda o teu em Definições → IA (claude setup-token).',
      });
    }
    return claudeCode();
  }

  async requireClient(userId: string): Promise<AiClient> {
    return this.getClient(userId);
  }

  private routingRow(userId: string) {
    return this.prisma.aiRouting.findUnique({ where: { userId } });
  }

  async routing(userId: string): Promise<AiRoutingView> {
    const [routing, api] = await Promise.all([
      this.routingRow(userId),
      this.row(userId, AiProvider.CLAUDE_API),
    ]);
    return {
      mode: this.modeOf(routing?.mode, api),
      apiAvailable: Boolean(api?.apiKey),
      maxClaudeCodeRuns:
        routing?.maxClaudeCodeRuns ?? DEFAULT_MAX_CLAUDE_CODE_RUNS,
      claudeCode: turnState(userId),
    };
  }

  /**
   * Muda o modo (a API e o Misto precisam da chave) e o limite do Claude Code. A linha
   * ativa (a do limite de custo) passa a ser a da API no modo API, a do Claude Code nos outros.
   */
  async saveRouting(
    userId: string,
    input: { mode?: AiModeId; maxClaudeCodeRuns?: number },
  ): Promise<AiRoutingView> {
    if (input.mode && input.mode !== 'claude-code') {
      const api = await this.row(userId, AiProvider.CLAUDE_API);
      if (!api?.apiKey) {
        throw new BadRequestException({
          code: AI_ERRORS.KEY_MISSING,
          message: 'Guarda primeiro a chave da API da Anthropic.',
        });
      }
    }
    const data = {
      ...(input.mode ? { mode: MODE_OF[input.mode] } : {}),
      ...(input.maxClaudeCodeRuns !== undefined
        ? { maxClaudeCodeRuns: input.maxClaudeCodeRuns }
        : {}),
    };
    if (Object.keys(data).length) {
      await this.prisma.aiRouting.upsert({
        where: { userId },
        create: { userId, ...data },
        update: data,
      });
    }
    if (input.mode) {
      await this.activate(
        userId,
        input.mode === 'claude-api' ? 'claude-api' : 'claude-code',
      );
    }
    return this.routing(userId);
  }

  /** A linha ativa (só uma): a do limite de custo. */
  private async activate(userId: string, provider: AiProviderId) {
    const chosen = PROVIDER_OF[provider];
    await this.prisma.$transaction([
      this.prisma.aiCredential.updateMany({
        where: { userId, provider: { not: chosen } },
        data: { isActive: false },
      }),
      this.prisma.aiCredential.upsert({
        where: { userId_provider: { userId, provider: chosen } },
        create: {
          userId,
          provider: chosen,
          apiKey: '',
          keyHint: '',
          isActive: true,
        },
        update: { isActive: true },
      }),
    ]);
  }

  /** Guarda a chave da API depois de a testar (o modo não muda: escolhe-se à parte). */
  async saveApiKey(
    userId: string,
    rawKey: string,
  ): Promise<AiCredentialView[]> {
    const key = rawKey.trim();
    try {
      await testApiKey(key);
    } catch (error) {
      throw new BadRequestException({
        provider: 'claude-api',
        code:
          error instanceof Anthropic.AuthenticationError ||
          error instanceof Anthropic.PermissionDeniedError
            ? AI_ERRORS.KEY_INVALID
            : AI_ERRORS.KEY_UNVERIFIED,
        message:
          error instanceof Error
            ? error.message
            : 'Não foi possível testar a chave.',
      });
    }
    await this.store(userId, AiProvider.CLAUDE_API, key);
    return this.list(userId);
  }

  /** Tira a chave da API: o modo volta ao Claude Code. */
  async removeApiKey(userId: string): Promise<void> {
    const api = await this.row(userId, AiProvider.CLAUDE_API);
    if (!api) return;
    await this.prisma.aiCredential.update({
      where: { id: api.id },
      data: { apiKey: '', keyHint: '', isActive: false },
    });
    await this.saveRouting(userId, { mode: 'claude-code' });
  }

  /**
   * Guarda o token da subscrição do Claude Code depois de o testar: um pedido mínimo
   * (Haiku, pouco esforço) tem de passar com ele.
   */
  async save(userId: string, rawToken: string): Promise<AiCredentialView[]> {
    const token = rawToken.trim();
    try {
      await runClaudeCode({
        systemPrompt: 'Responde só "ok".',
        prompt: 'ok?',
        model: 'claude-haiku-5-5',
        effort: 'low',
        token,
        timeoutMs: 90_000,
      });
    } catch (error) {
      throw new BadRequestException({
        code:
          error instanceof ClaudeCodeError && error.code === 'NOT_LOGGED_IN'
            ? AI_ERRORS.KEY_INVALID
            : AI_ERRORS.KEY_UNVERIFIED,
        message:
          error instanceof Error
            ? error.message
            : 'Não foi possível testar o token.',
      });
    }
    await this.store(userId, AiProvider.CLAUDE_CODE, token);
    return this.list(userId);
  }

  private async store(userId: string, provider: AiProvider, secret: string) {
    const data = { apiKey: encryptToken(secret), keyHint: secret.slice(-4) };
    await this.prisma.aiCredential.upsert({
      where: { userId_provider: { userId, provider } },
      create: { userId, provider, ...data, isActive: false },
      update: data,
    });
  }

  /** Os modelos de um fornecedor; vazio (ou o da app) volta ao da app. */
  async setModels(
    userId: string,
    models: Partial<AiModels>,
    provider: AiProviderId = 'claude-code',
  ): Promise<AiCredentialView[]> {
    const pick = (value: string | undefined, fallback: string) =>
      value === undefined
        ? undefined
        : value.trim() && value.trim() !== fallback
          ? value.trim()
          : null;
    const data = {
      mainModel: pick(models.main, DEFAULT_MODELS.main),
      agentModel: pick(models.agent, DEFAULT_MODELS.agent),
    };
    const chosen = PROVIDER_OF[provider];
    await this.prisma.aiCredential.upsert({
      where: { userId_provider: { userId, provider: chosen } },
      create: {
        userId,
        provider: chosen,
        apiKey: '',
        keyHint: '',
        isActive: chosen === AiProvider.CLAUDE_CODE,
        ...data,
      },
      update: data,
    });
    return this.list(userId);
  }

  models(): string[] {
    return CLAUDE_CODE_MODELS;
  }

  /** Tira o token do Claude Code: volta ao login desta máquina (os modelos ficam). */
  async remove(userId: string): Promise<void> {
    const row = await this.row(userId, AiProvider.CLAUDE_CODE);
    if (!row) return;
    await this.prisma.aiCredential.update({
      where: { id: row.id },
      data: { apiKey: '', keyHint: '' },
    });
  }

  /** Se o Claude Code está instalado e com sessão (lido agora, sem gastar nada). */
  async status(userId: string): Promise<ClaudeCodeStatus> {
    const [code, machine] = await Promise.all([
      this.row(userId, AiProvider.CLAUDE_CODE),
      this.mayUseMachineLogin(userId),
    ]);
    const token = tokenOf(code);
    const env = {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      USERPROFILE: process.env.USERPROFILE,
      APPDATA: process.env.APPDATA,
      LOCALAPPDATA: process.env.LOCALAPPDATA,
      SYSTEMROOT: process.env.SYSTEMROOT,
      ...(token ? { CLAUDE_CODE_OAUTH_TOKEN: token } : {}),
    };
    const status: ClaudeCodeStatus = {
      installed: false,
      version: null,
      loggedIn: false,
      authMethod: null,
      subscription: null,
      expiresAt: null,
      usesToken: Boolean(token),
      error: null,
    };
    try {
      const { stdout } = await run(claudeBin(), ['--version'], {
        env,
        timeout: 20_000,
        windowsHide: true,
      });
      status.installed = true;
      status.version = stdout.trim().split(/\s/)[0] || null;
    } catch {
      status.error = 'O Claude Code não está instalado nesta máquina.';
      return status;
    }
    if (!token && !machine) return status;
    try {
      const { stdout } = await run(claudeBin(), ['auth', 'status'], {
        env,
        timeout: 20_000,
        windowsHide: true,
      });
      const auth = JSON.parse(stdout) as Record<string, unknown>;
      status.loggedIn = Boolean(auth.loggedIn);
      status.authMethod =
        typeof auth.authMethod === 'string' ? auth.authMethod : null;
      status.subscription =
        typeof auth.subscriptionType === 'string'
          ? auth.subscriptionType
          : null;
      status.expiresAt =
        typeof auth.loginExpiresAt === 'string' ? auth.loginExpiresAt : null;
    } catch (error) {
      status.error =
        error instanceof Error ? error.message.slice(0, 300) : String(error);
    }
    return status;
  }
}
