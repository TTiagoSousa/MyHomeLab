import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { McpServer, Prisma, Role } from 'src/generated/prisma/client/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { decryptToken, encryptToken } from 'src/utils/crypto/token-cipher';
import { appMcps } from './helpers/appMcps';
import { decodeMcpEnv, encodeMcpEnv, validMcpEnv } from './helpers/mcpEnv';
import { McpToolInfo, probeMcp } from './helpers/mcpRemote';
import { probeStdioMcp } from './helpers/mcpStdio';
import {
  BUILTIN_MCPS,
  REMOVED_BUILTIN_MCPS,
  isReservedMcpKey,
  mcpKeyOf,
} from './mcpServer.constants';
import {
  CreateMcpServerDto,
  ProbeMcpServerDto,
  UpdateMcpServerDto,
} from './dto/mcp-server.dto';
import { sameOrigin } from './helpers/sameOrigin';

/** O que a página recebe de um MCP (a chave nunca sai, só se há). */
export const mcpServerView = (server: McpServer) => ({
  id: server.id,
  key: server.key,
  name: server.name,
  transport: server.transport === 'STDIO' ? 'stdio' : 'http',
  url: server.url,
  command: server.command,
  args: server.args,
  envKeys: Object.keys(decodeMcpEnv(server.env)),
  hasSecret: Boolean(server.secret),
  builtin: server.builtin,
  selfHosted: Boolean(
    BUILTIN_MCPS.find((item) => item.builtin === server.builtin)?.selfHosted,
  ),
  enabled: server.enabled,
  instructions: server.instructions,
  agentKeys: server.agentKeys,
  allowedTools: server.allowedTools,
  tools: (server.tools ?? []) as unknown as McpToolInfo[],
  checkedAt: server.checkedAt,
  lastError: server.lastError,
});

/** Um MCP local corre um programa no servidor: só um administrador o põe ou muda. */
function onlyAdmin(role: Role) {
  if (role !== Role.ADMIN)
    throw new ForbiddenException(
      'Só um administrador pode pôr um MCP local: corre um programa no servidor.',
    );
}

/** As variáveis que vieram, ou erro se alguma não serve. */
function envOf(input: unknown): Record<string, string> | undefined {
  if (input === undefined) return undefined;
  const env = validMcpEnv(input);
  if (!env)
    throw new BadRequestException(
      'As variáveis têm de ser NOME=valor (letras, números e _ no nome).',
    );
  return env;
}

/**
 * Os MCP do MyHomeLab que não são de apps (Apps ligadas → MCP do MyHomeLab): os de
 * origem (Kiwi.com e Trivago) e os que ele acrescenta, cada um com os agentes que o
 * usam e as ferramentas autorizadas. Também lista, só para ver, os MCP das apps.
 */
@Injectable()
export class McpServerService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string) {
    await this.ensureBuiltins(userId);
    const [servers, apps] = await Promise.all([
      this.prisma.mcpServer.findMany({
        where: { userId },
        orderBy: [{ builtin: { sort: 'asc', nulls: 'last' } }, { name: 'asc' }],
      }),
      appMcps(this.prisma, userId),
    ]);
    return { servers: servers.map(mcpServerView), apps };
  }

  /** As ferramentas de um endereço ou programa, sem guardar nada ("Testar ligação" de um novo). */
  probe(role: Role, dto: ProbeMcpServerDto) {
    if (dto.transport === 'stdio') {
      onlyAdmin(role);
      return probeStdioMcp(
        dto.command!.trim(),
        dto.args ?? [],
        envOf(dto.env) ?? {},
      );
    }
    return probeMcp(dto.url!, dto.secret?.trim() || null);
  }

  async create(userId: string, role: Role, dto: CreateMcpServerDto) {
    const stdio = dto.transport === 'stdio';
    if (stdio) onlyAdmin(role);
    const key = await this.freeKey(userId, mcpKeyOf(dto.name));
    const server = await this.prisma.mcpServer.create({
      data: {
        userId,
        key,
        name: dto.name.trim(),
        transport: stdio ? 'STDIO' : 'HTTP',
        url: stdio ? '' : dto.url!.trim(),
        command: stdio ? dto.command!.trim() : '',
        args: stdio ? (dto.args ?? []) : [],
        env: stdio ? encodeMcpEnv(envOf(dto.env) ?? {}) : null,
        secret:
          !stdio && dto.secret?.trim() ? encryptToken(dto.secret.trim()) : null,
        instructions: dto.instructions?.trim() ?? '',
        agentKeys: await this.ownAgents(userId, dto.agentKeys ?? []),
        allowedTools: dto.allowedTools ?? [],
      },
    });
    return mcpServerView(await this.refreshTools(server));
  }

  async update(
    userId: string,
    role: Role,
    id: string,
    dto: UpdateMcpServerDto,
  ) {
    const current = await this.owned(userId, id);
    if (current.transport === 'STDIO')
      return this.updateStdio(role, current, dto);
    const urlChanged = dto.url !== undefined && dto.url.trim() !== current.url;
    const selfHosted = BUILTIN_MCPS.find(
      (item) => item.builtin === current.builtin,
    )?.selfHosted;
    if (current.builtin && !selfHosted && urlChanged) {
      throw new BadRequestException('O endereço de um MCP de origem não muda.');
    }
    const finalUrl = urlChanged ? dto.url!.trim() : current.url;
    // O segredo guardado era para o servidor antigo: noutro host não vai sem o voltar a escrever.
    const dropSecret =
      urlChanged &&
      dto.secret === undefined &&
      !!current.secret &&
      !sameOrigin(current.url, finalUrl);
    if (dto.enabled && !finalUrl) {
      throw new BadRequestException(
        'Põe o endereço do servidor antes de o ligar.',
      );
    }
    const server = await this.prisma.mcpServer.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && !current.builtin
          ? { name: dto.name.trim() || current.name }
          : {}),
        ...(urlChanged ? { url: dto.url!.trim() } : {}),
        ...(dto.secret !== undefined
          ? {
              secret: dto.secret.trim()
                ? encryptToken(dto.secret.trim())
                : null,
            }
          : dropSecret
            ? { secret: null }
            : {}),
        ...(dto.instructions !== undefined
          ? { instructions: dto.instructions.trim() }
          : {}),
        ...(dto.enabled !== undefined ? { enabled: dto.enabled } : {}),
        ...(dto.agentKeys !== undefined
          ? { agentKeys: await this.ownAgents(userId, dto.agentKeys) }
          : {}),
        ...(dto.allowedTools !== undefined
          ? { allowedTools: dto.allowedTools }
          : {}),
      },
    });
    return mcpServerView(
      urlChanged || dto.secret !== undefined
        ? await this.refreshTools(server)
        : server,
    );
  }

  /** Um MCP local: o programa, as variáveis e o resto como os outros. */
  private async updateStdio(
    role: Role,
    current: McpServer,
    dto: UpdateMcpServerDto,
  ) {
    onlyAdmin(role);
    const env = dto.env === undefined ? undefined : envOf(dto.env);
    const programChanged =
      (dto.command !== undefined && dto.command.trim() !== current.command) ||
      (dto.args !== undefined &&
        dto.args.join('\u0000') !== current.args.join('\u0000')) ||
      env !== undefined;
    const server = await this.prisma.mcpServer.update({
      where: { id: current.id },
      data: {
        ...(dto.name !== undefined
          ? { name: dto.name.trim() || current.name }
          : {}),
        ...(dto.command !== undefined ? { command: dto.command.trim() } : {}),
        ...(dto.args !== undefined ? { args: dto.args } : {}),
        ...(env !== undefined ? { env: encodeMcpEnv(env) } : {}),
        ...(dto.instructions !== undefined
          ? { instructions: dto.instructions.trim() }
          : {}),
        ...(dto.enabled !== undefined ? { enabled: dto.enabled } : {}),
        ...(dto.agentKeys !== undefined
          ? { agentKeys: await this.ownAgents(current.userId, dto.agentKeys) }
          : {}),
        ...(dto.allowedTools !== undefined
          ? { allowedTools: dto.allowedTools }
          : {}),
      },
    });
    return mcpServerView(
      programChanged ? await this.refreshTools(server) : server,
    );
  }

  async test(userId: string, id: string) {
    return mcpServerView(await this.refreshTools(await this.owned(userId, id)));
  }

  async remove(userId: string, id: string) {
    const server = await this.owned(userId, id);
    if (server.builtin) {
      throw new BadRequestException(
        'Os MCP de origem não se apagam: desliga-o.',
      );
    }
    await this.prisma.mcpServer.delete({ where: { id } });
  }

  // ── Interno ─────────────────────────────────────────────────────────────

  /** Os de origem que ainda não existem, ligados a quem tem as ferramentas do TREK. */
  private async ensureBuiltins(userId: string) {
    await this.prisma.mcpServer.deleteMany({
      where: { userId, builtin: { in: REMOVED_BUILTIN_MCPS } },
    });
    const existing = await this.prisma.mcpServer.findMany({
      where: { userId, builtin: { not: null } },
      select: { builtin: true },
    });
    const missing = BUILTIN_MCPS.filter(
      (item) => !existing.some((row) => row.builtin === item.builtin),
    );
    if (!missing.length) return;
    const travel = await this.prisma.agent.findMany({
      where: { userId, tools: { hasSome: ['trek_overview', 'trek_read'] } },
      select: { key: true },
    });
    const jarvis = await this.prisma.agent.findMany({
      where: { userId, key: 'ceo' },
      select: { key: true },
    });
    for (const item of missing) {
      await this.prisma.mcpServer
        .create({
          data: {
            userId,
            key: item.key,
            name: item.name,
            url: item.url,
            builtin: item.builtin,
            enabled: !item.selfHosted,
            instructions: item.instructions,
            agentKeys: (item.selfHosted ? jarvis : travel).map(
              (agent) => agent.key,
            ),
            allowedTools: item.allowedTools,
            tools: item.allowedTools.map((name) => ({
              name,
              description: '',
              readOnly: true,
            })),
          },
        })
        .catch(() => undefined);
    }
  }

  /** Lê as ferramentas do servidor e guarda-as (ou o erro). */
  private async refreshTools(server: McpServer): Promise<McpServer> {
    const stdio = server.transport === 'STDIO';
    if (stdio ? !server.command : !server.url) return server;
    try {
      const builtin = BUILTIN_MCPS.find(
        (item) => item.builtin === server.builtin,
      );
      const found = stdio
        ? await probeStdioMcp(
            server.command,
            server.args,
            decodeMcpEnv(server.env),
          )
        : await probeMcp(
            server.url,
            server.secret ? decryptToken(server.secret) : null,
          );
      const tools = found.map((tool) =>
        // Os de origem só pesquisam: as autorizadas contam como de leitura.
        builtin?.allowedTools.includes(tool.name)
          ? { ...tool, readOnly: true }
          : tool,
      );
      // Primeira resposta de um que corre na máquina dele: autoriza só as de leitura.
      const firstAnswer =
        builtin?.selfHosted &&
        !server.allowedTools.length &&
        !((server.tools ?? []) as unknown as McpToolInfo[]).length;
      return await this.prisma.mcpServer.update({
        where: { id: server.id },
        data: {
          tools: tools as unknown as Prisma.InputJsonValue,
          allowedTools: firstAnswer
            ? tools.filter((tool) => tool.readOnly).map((tool) => tool.name)
            : server.allowedTools.filter((name) =>
                tools.some((tool) => tool.name === name),
              ),
          checkedAt: new Date(),
          lastError: null,
        },
      });
    } catch (error) {
      return this.prisma.mcpServer.update({
        where: { id: server.id },
        data: {
          checkedAt: new Date(),
          lastError: error instanceof Error ? error.message : String(error),
        },
      });
    }
  }

  private async owned(userId: string, id: string) {
    const server = await this.prisma.mcpServer.findFirst({
      where: { id, userId },
    });
    if (!server) throw new NotFoundException('Este MCP já não existe.');
    return server;
  }

  /** Só agentes da equipa dele. */
  private async ownAgents(userId: string, keys: string[]) {
    if (!keys.length) return [];
    const agents = await this.prisma.agent.findMany({
      where: { userId, key: { in: keys } },
      select: { key: true },
    });
    return agents.map((agent) => agent.key);
  }

  /** O nome no Claude Code: livre e sem tocar nos das apps. */
  private async freeKey(userId: string, base: string) {
    const start = isReservedMcpKey(base) ? `mcp_${base}` : base;
    const taken = new Set(
      (
        await this.prisma.mcpServer.findMany({
          where: { userId },
          select: { key: true },
        })
      ).map((row) => row.key),
    );
    let key = start;
    for (let index = 2; taken.has(key); index += 1) key = `${start}_${index}`;
    return key;
  }
}
