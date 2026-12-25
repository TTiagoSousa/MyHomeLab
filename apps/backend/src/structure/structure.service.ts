import {
  DATABASE_KEY_PREFIX,
  parseDatabaseKey,
} from 'src/workflow/helpers/databaseKey';
import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { ServerConnectionService } from 'src/server-connection/server-connection.service';
import { ConnectedAccountService } from 'src/connected-account/connected-account.service';
import { DocsService } from 'src/docs/docs.service';
import { AiCredentialService } from 'src/ai-credential/ai-credential.service';
import { AiUsageService } from 'src/ai-credential/ai-usage.service';
import { runAgent, SUBAGENT_MODEL } from 'src/assistant/claude-agent.client';
import {
  ConnectionProvider,
  Prisma,
  StructureDiagram,
} from 'src/generated/prisma/client/client';
import { Diagram, StructureInventory } from './structure.types';
import { parseDiagram } from './helpers/parseDiagram';
import { mergeDiagram, MergeOptions } from './helpers/mergeDiagram';
import { GUIDE_TAG, STRUCTURE_GUIDE } from './helpers/structureGuide';
import {
  generationPrompt,
  GENERATION_SYSTEM,
} from './helpers/generationPrompt';
import { jsonFromReply } from './helpers/jsonFromReply';
import { diagramStatus, DiagramStatus } from './helpers/diagramStatus';
import { pingFreshUntil } from './helpers/pingFreshUntil';
import { targetHost } from 'src/workflow/helpers/targetHost';
import { WorkflowNode } from 'src/workflow/workflow.types';

export interface StructureView {
  diagram: {
    nodes: Diagram['nodes'];
    edges: Diagram['edges'];
    generatedAt: Date | null;
    updatedAt: Date;
  } | null;
  generating: boolean;
  error: string | null;
  guideDocId: string;
}

const EXTENDER_SCOPE = 'tplink-kind:extender';

/**
 * O diagrama da estrutura de cada casa (Casa e lab → Estrutura). A IA desenha-o a partir
 * do que o MyHomeLab sabe (servidores, CT/VM, routers, apps) e do documento de regras;
 * a página e o Jarvis mudam-no. Uma geração de cada vez por casa, em segundo plano.
 */
@Injectable()
export class StructureService {
  private readonly logger = new Logger(StructureService.name);
  private readonly generating = new Set<string>();
  private readonly errors = new Map<string, string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly servers: ServerConnectionService,
    private readonly accounts: ConnectedAccountService,
    private readonly docs: DocsService,
    private readonly ai: AiCredentialService,
    private readonly usage: AiUsageService,
  ) {}

  /** A casa dele, pelo id ou pelo nome (o Jarvis usa o nome). */
  async house(userId: string, idOrName: string) {
    const value = idOrName.trim();
    const house =
      (await this.prisma.house.findFirst({ where: { id: value, userId } })) ??
      (await this.prisma.house.findFirst({
        where: { userId, name: { equals: value, mode: 'insensitive' } },
      }));
    if (!house) throw new NotFoundException('Casa não encontrada.');
    return house;
  }

  async view(userId: string, houseId: string): Promise<StructureView> {
    const house = await this.house(userId, houseId);
    const [row, guide] = await Promise.all([
      this.prisma.structureDiagram.findUnique({ where: { houseId: house.id } }),
      this.guide(userId),
    ]);
    return {
      diagram: row
        ? {
            ...this.diagramOf(row),
            generatedAt: row.generatedAt,
            updatedAt: row.updatedAt,
          }
        : null,
      generating: this.generating.has(house.id),
      error: this.errors.get(house.id) ?? null,
      guideDocId: guide.id,
    };
  }

  /** O documento de regras do diagrama; cria-o com as regras de base se ainda não existir. */
  async guide(userId: string): Promise<{ id: string; content: string }> {
    const found = await this.prisma.doc.findFirst({
      where: { userId, tags: { has: GUIDE_TAG } },
      select: { id: true, content: true },
      orderBy: { createdAt: 'asc' },
    });
    if (found) return found;
    const created = await this.docs.create(userId, STRUCTURE_GUIDE, {
      kind: 'user',
    });
    return { id: created.id, content: created.content };
  }

  /** O que existe na casa. Com `devices`, também os dispositivos ligados aos routers (entra nos routers). */
  async inventory(
    userId: string,
    houseId: string,
    options: { devices?: boolean } = {},
  ): Promise<StructureInventory> {
    const house = await this.house(userId, houseId);
    const [rooms, servers, accounts, databaseResults] = await Promise.all([
      this.prisma.houseRoom.findMany({
        where: { houseId: house.id },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.serverConnection.findMany({
        where: { userId, houseId: house.id },
        orderBy: { name: 'asc' },
      }),
      this.prisma.connectedAccount.findMany({
        where: { userId, disconnectedAt: null },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.pingResult.findMany({
        where: { userId, key: { startsWith: DATABASE_KEY_PREFIX } },
        select: { key: true },
        orderBy: { name: 'asc' },
      }),
    ]);
    const databases = new Map<string, Set<string>>();
    for (const result of databaseResults) {
      const parsed = parseDatabaseKey(result.key);
      if (!parsed) continue;
      databases.set(
        parsed.accountId,
        (databases.get(parsed.accountId) ?? new Set()).add(parsed.name),
      );
    }
    const serverIds = new Set(servers.map((server) => server.id));
    const routers = accounts.filter(
      (account) =>
        account.provider === ConnectionProvider.TPLINK_ROUTER &&
        account.houseId === house.id,
    );
    return {
      house: { id: house.id, name: house.name, address: house.address },
      rooms,
      servers: await Promise.all(
        servers.map(async (server) => {
          const base = {
            id: server.id,
            name: server.name,
            host: server.host,
            roomId: server.roomId,
          };
          try {
            const guests = await this.servers.guests(userId, server.id);
            return {
              ...base,
              guests: guests.map((guest) => ({
                vmid: guest.vmid,
                name: guest.name,
                type: guest.type as 'lxc' | 'qemu',
                status: guest.status,
              })),
            };
          } catch (error) {
            return {
              ...base,
              guests: [],
              error: error instanceof Error ? error.message : String(error),
            };
          }
        }),
      ),
      routers: await Promise.all(
        routers.map(async (router) => {
          const base = {
            id: router.id,
            name: router.displayName ?? 'Router TP-Link',
            kind: router.scopes.includes(EXTENDER_SCOPE)
              ? ('extender' as const)
              : ('router' as const),
            host: router.baseUrl ?? '',
            roomId: router.roomId,
          };
          if (!options.devices) return base;
          try {
            const status = await this.accounts.tplinkRouterStatus(
              router.id,
              userId,
            );
            return {
              ...base,
              devices: (status.router?.status.devices ?? []).map((device) => ({
                mac: device.mac,
                name: device.hostname || device.ip || device.mac,
                ip: device.ip,
                connection: device.connection,
                apName: device.apName ?? null,
              })),
            };
          } catch (error) {
            return {
              ...base,
              error: error instanceof Error ? error.message : String(error),
            };
          }
        }),
      ),
      apps: accounts
        .filter(
          (account) =>
            account.provider !== ConnectionProvider.TPLINK_ROUTER &&
            ((account.serverConnectionId &&
              serverIds.has(account.serverConnectionId)) ||
              account.houseId === house.id),
        )
        .map((account) => ({
          id: account.id,
          name: account.displayName ?? account.provider,
          provider: account.provider,
          host: account.baseUrl,
          serverId: account.serverConnectionId,
          vmid: account.guestVmid,
          hostAppId: account.hostAccountId,
          ...(account.houseId === house.id && account.roomId
            ? { roomId: account.roomId }
            : {}),
          ...(databases.has(account.id)
            ? { databases: [...databases.get(account.id)!].sort() }
            : {}),
        })),
    };
  }

  /**
   * O estado de cada caixa e de cada alvo de ping, para pintar o diagrama. Lê só a base de
   * dados (os resultados que os workflows guardaram), sem falar com o Proxmox nem os routers.
   */
  async status(userId: string, houseId: string): Promise<DiagramStatus> {
    const house = await this.house(userId, houseId);
    const [diagram, results, servers, routers, devices] = await Promise.all([
      this.diagram(house.id),
      this.prisma.pingResult.findMany({
        where: { userId },
        include: {
          workflow: { select: { name: true, enabled: true, nodes: true } },
        },
        orderBy: [{ workflowId: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.serverConnection.findMany({
        where: { userId, houseId: house.id },
        select: { id: true, host: true },
      }),
      this.prisma.connectedAccount.findMany({
        where: {
          userId,
          houseId: house.id,
          provider: ConnectionProvider.TPLINK_ROUTER,
          disconnectedAt: null,
        },
        select: { id: true, baseUrl: true },
      }),
      this.prisma.connectedAccount.findMany({
        where: {
          userId,
          houseId: house.id,
          serverConnectionId: null,
          provider: { not: ConnectionProvider.TPLINK_ROUTER },
          disconnectedAt: null,
          baseUrl: { not: null },
        },
        select: { id: true, baseUrl: true },
      }),
    ]);
    const now = Date.now();
    return diagramStatus(
      diagram,
      results.map(({ workflow, ...result }) => ({
        ...result,
        workflowName: workflow.name,
        fresh:
          workflow.enabled &&
          pingFreshUntil(
            (workflow.nodes as unknown as WorkflowNode[]) ?? [],
            result.checkedAt,
          ).getTime() >= now,
      })),
      {
        servers: new Map(
          servers.map((server) => [server.id, targetHost(server.host)]),
        ),
        routers: new Map(
          routers
            .filter((router) => router.baseUrl)
            .map((router) => [router.id, targetHost(router.baseUrl ?? '')]),
        ),
        apps: new Map(
          devices.map((device) => [
            device.id,
            targetHost(device.baseUrl ?? ''),
          ]),
        ),
      },
    );
  }

  async diagram(houseId: string): Promise<Diagram> {
    const row = await this.prisma.structureDiagram.findUnique({
      where: { houseId },
    });
    return row ? this.diagramOf(row) : { nodes: [], edges: [] };
  }

  /** Grava um diagrama (da página, do Jarvis ou da IA), depois de o validar e juntar ao que havia. */
  async save(
    userId: string,
    houseId: string,
    input: { nodes?: unknown; edges?: unknown },
    options: MergeOptions & {
      generated?: boolean;
      inventory?: StructureInventory;
    },
  ): Promise<Diagram> {
    const house = await this.house(userId, houseId);
    const incoming = parseDiagram(input);
    const [previous, inventory] = await Promise.all([
      this.diagram(house.id),
      options.inventory ?? this.inventory(userId, house.id),
    ]);
    const merged = mergeDiagram(previous, incoming, inventory, options);
    const data = {
      nodes: merged.nodes as unknown as Prisma.InputJsonValue,
      edges: merged.edges as unknown as Prisma.InputJsonValue,
      ...(options.generated ? { generatedAt: new Date() } : {}),
    };
    await this.prisma.structureDiagram.upsert({
      where: { houseId: house.id },
      create: { houseId: house.id, ...data },
      update: data,
    });
    return merged;
  }

  /** Pede à IA o diagrama da casa; corre em segundo plano (a página vai perguntando). */
  async generate(userId: string, houseId: string, request?: string) {
    const { run } = await this.start(userId, houseId, request);
    void run.catch(() => undefined);
    return { generating: true };
  }

  /** O mesmo, à espera do fim (o Jarvis no chat): devolve o diagrama novo. */
  async generateAndWait(userId: string, houseId: string, request?: string) {
    const { run, houseId: id } = await this.start(userId, houseId, request);
    await run;
    return this.diagram(id);
  }

  /** Marca a casa como a desenhar e arranca; devolve a corrida (num objeto, para não se esperar por ela sem querer). */
  private async start(userId: string, houseId: string, request?: string) {
    const house = await this.house(userId, houseId);
    if (this.generating.has(house.id))
      throw new ConflictException('A IA já está a desenhar esta casa.');
    const client = await this.ai.getClient(userId);
    this.generating.add(house.id);
    this.errors.delete(house.id);
    const run = this.runGeneration(userId, house.id, client, request)
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        this.errors.set(house.id, message);
        this.logger.warn(`Diagrama da casa ${house.id}: ${message}`);
        throw error;
      })
      .finally(() => this.generating.delete(house.id));
    return { run, houseId: house.id };
  }

  isGenerating(houseId: string) {
    return this.generating.has(houseId);
  }

  private async runGeneration(
    userId: string,
    houseId: string,
    client: Awaited<ReturnType<AiCredentialService['getClient']>>,
    request?: string,
  ) {
    const wantsDevices = /dispositiv|telem[oó]v|wi-?fi|clientes/i.test(
      request ?? '',
    );
    const [inventory, guide, current] = await Promise.all([
      this.inventory(userId, houseId, { devices: wantsDevices }),
      this.guide(userId),
      this.diagram(houseId),
    ]);
    const result = await runAgent(
      client,
      GENERATION_SYSTEM,
      [],
      [
        {
          role: 'user',
          content: generationPrompt({
            inventory,
            guide: guide.content,
            current,
            request,
          }),
        },
      ],
      {
        model: SUBAGENT_MODEL,
        queued: true,
        turn: { label: 'o diagrama da estrutura' },
        onUsage: (used) =>
          void this.usage.record(userId, 'ceo', 'structure', used),
      },
    );
    const json = jsonFromReply(result.replyText);
    if (!json)
      throw new Error('A IA não devolveu um diagrama. Tenta outra vez.');
    await this.save(userId, houseId, json, {
      from: 'ai',
      generated: true,
      inventory,
    });
  }

  private diagramOf(row: StructureDiagram): Diagram {
    return {
      nodes: (row.nodes as unknown as Diagram['nodes']) ?? [],
      edges: (row.edges as unknown as Diagram['edges']) ?? [],
    };
  }
}
