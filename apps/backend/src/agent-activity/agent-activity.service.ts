import { AsyncLocalStorage } from 'async_hooks';
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Observable, Subject, filter, map } from 'rxjs';
import { AgentLog } from 'src/generated/prisma/client/client';
import { PrismaAgentLogRepository } from './repositories/prisma/prisma-agent-log-repository';
import { NewAgentLog } from './repositories/agent-log-repository';
import { resultSummary } from './helpers/resultSummary';
import { redactSecrets } from './helpers/redactSecrets';
import { toolAction } from 'src/agent/tool-catalog';
import { estimateCost } from 'src/ai-credential/helpers/estimateCost';
import { PrismaAgentRepository } from 'src/agent/repositories/prisma/prisma-agent-repository';
import { instanceActive } from 'src/instance/instanceMode';

/** A chave do agente na equipa do utilizador ('ceo', 'admin', ou de um criado por ele). */
export type AgentKey = string;

export type AgentStatus = 'IDLE' | 'ACTIVE';

export type AgentEngine = 'CLAUDE_API' | 'CLAUDE_CODE';

export interface AgentActivity {
  agent: AgentKey;
  status: AgentStatus;
  /** O que está a fazer neste momento, em linguagem corrente. Null quando parado. */
  action: string | null;
  /** O MCP ligado diretamente que está a usar agora ("Trivago", "TREK"). Null no resto. */
  mcp: string | null;
  /** A API de uma app que a ferramenta em curso usa ("Home Assistant"). Null no resto. */
  api: string | null;
  /** Onde corre o modelo deste trabalho: a API da Anthropic ou o Claude Code. */
  engine: AgentEngine | null;
  /** Quando começou o trabalho em curso. Null quando parado. */
  since: string | null;
  /** Fim do último trabalho, para a página poder dizer "há 3 minutos". */
  lastActiveAt: string | null;
}

/** Os tokens de uma resposta do modelo (como chegam ao onUsage do agente). */
export interface RunUsage {
  input: number;
  output: number;
  model?: string;
  fresh?: number;
  cacheRead?: number;
  cacheWrite?: number;
}

/** Quem pediu um trabalho: o utilizador (site ou app) ou outro agente. */
export interface AgentRequest {
  /** A chave de outro agente, ou 'user'. */
  from: AgentKey;
  text: string;
}

/** O registo guarda 30 dias. */
const LOG_KEEP_DAYS = 30;
const MAX_REQUEST_LENGTH = 500;

/** As ferramentas que devolvem segredos: depois delas, o resumo do fim não se guarda. */
const SECRET_TOOLS = [
  'infisical_secret_get',
  'coolify_envs',
  'vaultwarden_config',
];
const SECRET_ACTIONS = new Set(
  SECRET_TOOLS.map(toolAction).filter((action): action is string =>
    Boolean(action),
  ),
);

interface UsageSum {
  tokensIn: number;
  tokensOut: number;
  costEur: number;
}

/** Um trabalho em curso (track): os tokens que gastou, dentro do trabalho que o chamou. */
interface RunFrame {
  userId: string;
  agent: AgentKey;
  sum: UsageSum;
  parent?: RunFrame;
}

const emptySum = (): UsageSum => ({ tokensIn: 0, tokensOut: 0, costEur: 0 });

interface UserAgents {
  state: Map<AgentKey, AgentActivity>;
  // Um agente pode ser chamado duas vezes ao mesmo tempo (uma pergunta no site e um
  // scheduler a correr). Contam-se os trabalhos em curso para o primeiro a acabar não
  // apagar o verde do que ainda está a correr.
  running: Map<AgentKey, number>;
}

/**
 * Guarda, em memória, o que os agentes de cada utilizador estão a fazer, e emite as
 * mudanças para quem estiver a ouvir (a constelação do Jarvis, por SSE). Cada
 * utilizador tem os seus agentes — ninguém vê o assistente de outro a trabalhar.
 *
 * Em memória de propósito: isto é estado do processo, não do domínio. Não sobrevive a
 * um reinício nem precisa — um agente não fica a trabalhar de um arranque para o outro.
 * Só é correto porque corre um único backend; com mais que uma instância cada uma veria
 * apenas os seus próprios agentes.
 *
 * Além do estado, cada passo fica no registo (AgentLog, página Equipa): o pedido,
 * o início, cada ação, e o fim com a duração ou o erro. Esse sim vai para a base de
 * dados, para se ver o que correu de madrugada.
 */
@Injectable()
export class AgentActivityService {
  private readonly users = new Map<string, UserAgents>();

  /** A última ação de cada agente e quantas vezes seguidas ("userId:agente"). */
  private readonly repeats = new Map<
    string,
    { action: string; count: number }
  >();

  /**
   * Os tokens que chegaram fora de um trabalho seguido ("userId:agente"): vão para o
   * primeiro trabalho desse agente a acabar.
   */
  private readonly usage = new Map<string, UsageSum>();

  /**
   * O trabalho em curso de cada chamada: duas corridas do mesmo agente ao mesmo tempo
   * (o chat e um disparo) contam cada uma os seus tokens, sem se misturarem.
   */
  private readonly runs = new AsyncLocalStorage<RunFrame>();

  private readonly logger = new Logger(AgentActivityService.name);

  private readonly changes = new Subject<{
    userId: string;
    snapshot: AgentActivity[];
  }>();

  private readonly logChanges = new Subject<AgentLog>();

  // As escritas no registo vão em fila: assim chegam à página pela ordem em que
  // aconteceram, sem o agente ter de esperar pela base de dados.
  private logQueue: Promise<unknown> = Promise.resolve();

  // Os utilizadores com um agente que usou uma ferramenta de segredos no trabalho em
  // curso: os resumos do fim (DONE) ficam vazios até todos pararem.
  private readonly secretsSeen = new Set<string>();

  constructor(
    private readonly logs: PrismaAgentLogRepository,
    private readonly agents: PrismaAgentRepository,
  ) {}

  /** Só os agentes que já trabalharam desde o arranque; os outros estão parados. */
  snapshot(userId: string): AgentActivity[] {
    const { state } = this.forUser(userId);
    return [...state.values()].map((entry) => ({ ...entry }));
  }

  stream(userId: string): Observable<AgentActivity[]> {
    return this.changes.asObservable().pipe(
      filter((change) => change.userId === userId),
      map((change) => change.snapshot),
    );
  }

  /** As linhas novas do registo, ao vivo. */
  logStream(userId: string): Observable<AgentLog> {
    return this.logChanges
      .asObservable()
      .pipe(filter((entry) => entry.userId === userId));
  }

  logPage(
    userId: string,
    options: { agent?: string; before?: Date; limit: number },
  ) {
    return this.logs.findPage(userId, options);
  }

  start(userId: string, agent: AgentKey, action: string): void {
    const { running } = this.forUser(userId);
    running.set(agent, (running.get(agent) ?? 0) + 1);
    this.write(userId, agent, {
      status: 'ACTIVE',
      action,
      mcp: null,
      api: null,
      since: this.current(userId, agent).since ?? new Date().toISOString(),
    });
  }

  /**
   * Muda a linha do que está a fazer sem mexer no estado de ativo. A mesma ação seguida
   * (ler 5 emails) não se perde: a linha diz "×N" e o registo guarda cada uma (a página
   * junta as iguais seguidas).
   */
  update(
    userId: string,
    agent: AgentKey,
    action: string,
    mcp: string | null = null,
    api: string | null = null,
  ): void {
    const { running } = this.forUser(userId);
    if ((running.get(agent) ?? 0) === 0) return;
    const id = `${userId}:${agent}`;
    const last = this.repeats.get(id);
    const count = last?.action === action ? last.count + 1 : 1;
    this.repeats.set(id, { action, count });
    if (SECRET_ACTIONS.has(action)) this.secretsSeen.add(userId);
    this.write(userId, agent, {
      action: count > 1 ? `${action} ×${count}` : action,
      mcp,
      api,
    });
    this.log({ userId, agent, kind: 'ACTION', text: action });
  }

  /** Onde corre o modelo do trabalho em curso (muda quando o modo Misto passa ao Claude Code). */
  engine(userId: string, agent: AgentKey, engine: AgentEngine): void {
    const { running } = this.forUser(userId);
    if ((running.get(agent) ?? 0) === 0) return;
    this.write(userId, agent, { engine });
  }

  /**
   * Os tokens de uma resposta do modelo para um agente a trabalhar: somam-se e vão na
   * linha do fim (DONE) do trabalho em que foram gastos (o track mais próximo deste
   * agente na cadeia de chamadas). Fora de um trabalho seguido, ficam à espera do
   * primeiro deste agente a acabar.
   */
  addUsage(userId: string, agent: AgentKey, usage: RunUsage): void {
    let frame = this.runs.getStore();
    while (frame && (frame.userId !== userId || frame.agent !== agent)) {
      frame = frame.parent;
    }
    const id = `${userId}:${agent}`;
    const sum = frame?.sum ?? this.usage.get(id) ?? emptySum();
    const next = {
      tokensIn: sum.tokensIn + usage.input,
      tokensOut: sum.tokensOut + usage.output,
      costEur:
        sum.costEur +
        estimateCost(usage.model || 'sonnet', {
          tokensIn: usage.fresh ?? usage.input,
          tokensOut: usage.output,
          cacheRead: usage.cacheRead ?? 0,
          cacheWrite: usage.cacheWrite ?? 0,
        }),
    };
    if (frame) frame.sum = next;
    else this.usage.set(id, next);
  }

  /** Os tokens deste trabalho, mais os que chegaram fora de um (e esquece-os). */
  private takeUsage(frame: RunFrame) {
    const id = `${frame.userId}:${frame.agent}`;
    const loose = this.usage.get(id);
    this.usage.delete(id);
    const sum = loose
      ? {
          tokensIn: frame.sum.tokensIn + loose.tokensIn,
          tokensOut: frame.sum.tokensOut + loose.tokensOut,
          costEur: frame.sum.costEur + loose.costEur,
        }
      : frame.sum;
    return sum.tokensIn + sum.tokensOut > 0
      ? sum
      : { tokensIn: null, tokensOut: null, costEur: null };
  }

  finish(userId: string, agent: AgentKey): void {
    const { running } = this.forUser(userId);
    const left = Math.max(0, (running.get(agent) ?? 1) - 1);
    running.set(agent, left);
    if (left > 0) return;

    this.repeats.delete(`${userId}:${agent}`);
    if ([...running.values()].every((count) => count === 0)) {
      this.secretsSeen.delete(userId);
    }
    this.write(userId, agent, {
      status: 'IDLE',
      action: null,
      mcp: null,
      api: null,
      engine: null,
      since: null,
      lastActiveAt: new Date().toISOString(),
    });
  }

  /**
   * Envolve um trabalho: marca ativo, corre, e garante o regresso a parado mesmo que
   * rebente. Sem o finally, um erro deixava o agente verde para sempre.
   */
  async track<T>(
    userId: string,
    agent: AgentKey,
    action: string,
    work: () => Promise<T>,
    request?: AgentRequest,
  ): Promise<T> {
    if (request?.text.trim()) {
      this.log({
        userId,
        agent,
        kind: 'REQUEST',
        text: request.text.trim().slice(0, MAX_REQUEST_LENGTH),
        requestedBy: request.from,
      });
    }
    this.start(userId, agent, action);
    this.log({
      userId,
      agent,
      kind: 'START',
      text: action,
      requestedBy: request?.from ?? null,
    });
    const started = Date.now();
    const frame: RunFrame = {
      userId,
      agent,
      sum: emptySum(),
      parent: this.runs.getStore(),
    };
    try {
      const result = await this.runs.run(frame, work);
      this.log({
        userId,
        agent,
        kind: 'DONE',
        text: this.secretsSeen.has(userId)
          ? '(resumo não guardado: o trabalho leu segredos)'
          : (resultSummary(result) ?? ''),
        durationMs: Date.now() - started,
        ...this.takeUsage(frame),
      });
      return result;
    } catch (error) {
      this.log({
        userId,
        agent,
        kind: 'FAILED',
        text: error instanceof Error ? error.message : String(error),
        durationMs: Date.now() - started,
        ...this.takeUsage(frame),
      });
      throw error;
    } finally {
      this.finish(userId, agent);
    }
  }

  /**
   * O trabalho automático (o cron das regras, o "Executar agora") não vem de um agente:
   * fica com o agente da equipa que tem a ferramenta dessa área, ou com o CEO se
   * ninguém a tiver.
   */
  async trackOwner<T>(
    userId: string,
    tool: string,
    action: string,
    work: () => Promise<T>,
  ): Promise<T> {
    const owner = await this.agents
      .findOwnerOfTool(userId, tool)
      .catch(() => null);
    return this.track(userId, owner ?? 'ceo', action, work);
  }

  /** Limpa o registo com mais de 30 dias, todas as noites. */
  @Cron('0 30 4 * * *', { name: 'Limpar a atividade dos agentes' })
  async pruneLogs(): Promise<void> {
    if (!instanceActive()) return;
    const limit = new Date(Date.now() - LOG_KEEP_DAYS * 24 * 60 * 60_000);
    await this.logs.deleteOlderThan(limit);
  }

  /** Grava uma linha do registo, já sem o que parece um segredo. */
  private log(entry: NewAgentLog): void {
    const safe = { ...entry, text: redactSecrets(entry.text) };
    this.logQueue = this.logQueue
      .then(async () => this.logChanges.next(await this.logs.create(safe)))
      .catch((error: unknown) =>
        this.logger.warn(
          `Não consegui guardar o registo do agente ${entry.agent}: ${String(error)}`,
        ),
      );
  }

  private forUser(userId: string): UserAgents {
    let entry = this.users.get(userId);
    if (!entry) {
      entry = { state: new Map(), running: new Map() };
      this.users.set(userId, entry);
    }
    return entry;
  }

  private write(
    userId: string,
    agent: AgentKey,
    patch: Partial<AgentActivity>,
  ): void {
    const { state } = this.forUser(userId);
    state.set(agent, { ...this.current(userId, agent), ...patch });
    this.changes.next({ userId, snapshot: this.snapshot(userId) });
  }

  private current(userId: string, agent: AgentKey): AgentActivity {
    return (
      this.forUser(userId).state.get(agent) ?? {
        agent,
        status: 'IDLE',
        action: null,
        mcp: null,
        api: null,
        engine: null,
        since: null,
        lastActiveAt: null,
      }
    );
  }
}
