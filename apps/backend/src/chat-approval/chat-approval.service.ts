import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  ChatApproval,
  ChatApprovalKind,
  ChatApprovalStatus,
  Prisma,
} from 'src/generated/prisma/client/client';
import { PrismaConnectedAccountRepository } from 'src/connected-account/repositories/prisma/prisma-connected-account-repository';
import { PrismaAgentRepository } from 'src/agent/repositories/prisma/prisma-agent-repository';
import { AppUpdateService } from 'src/app-update/app-update.service';
import { sendEmailDraft } from 'src/assistant/tools/emailMessages';
import { applyAgentChange } from 'src/assistant/tools/manageTeam';
import { createHash } from 'crypto';
import type {
  AgentChangePayload,
  EmailSendPayload,
  ToolRule,
  ToolRunPayload,
  UpdateInstallPayload,
} from './chat-approval.types';
import { chatDecisionBlock } from './helpers/chatDecisionBlock';
import { toolRunFailed } from './helpers/toolRunFailed';
import { latestApprovalIntent } from './helpers/latestApprovalIntent';
import { AUTO_MODE_MS, effectiveMode } from './helpers/effectiveMode';
import { approvalIntent } from './helpers/approvalIntent';
import {
  PermissionMode,
  readSession,
  writeSession,
} from 'src/assistant/chatSessions';

type Payload =
  EmailSendPayload | AgentChangePayload | UpdateInstallPayload | ToolRunPayload;

/** Um cartão por decidir há mais do que isto já não vale: ele decidia sem contexto. */
const CARD_TTL_MS = 6 * 60 * 60_000;

/** O resultado de uma ferramenta guardado no cartão (o resto fica no chat). */
const RESULT_MAX = 4000;

/** Os cartões decididos há menos disto aparecem ao Jarvis com o resultado. */
const RECENT_MS = 60 * 60_000;

/** Quanto uma ferramenta espera pelo sim dele antes de seguir sem ele (o cartão fica). */
const WAIT_MS = 15 * 60_000;

/** Até quando um cartão decidido com a ferramenta à espera conta como "já continuou". */
const AWAITED_MS = 10 * 60_000;

/** Como a ferramenta à espera fica a saber o que ele decidiu. */
export interface ToolRunWait {
  signal?: AbortSignal;
  /** O cartão existe (o chat põe-no no sítio da ferramenta). */
  onCard?: (approvalId: string) => void;
  onDecided?: (approvalId: string, approved: boolean) => void;
}

/** Até quando, depois do clique, o Jarvis continua o plano por causa de um cartão. */
const CONTINUE_MS = 10 * 60_000;

/** O resultado do cartão que vai no pedido para o Jarvis continuar. */
const CONTINUE_RESULT_MAX = 1500;

/**
 * O que um agente quer fazer e só acontece com o sim do utilizador: enviar um email,
 * mudar a equipa, instalar uma atualização. Fica um cartão no chat com [Aprovar]
 * [Recusar]; o Jarvis só decide por ele quando ele o diz numa mensagem nova da mesma
 * conversa (approval_decide). Num disparo não há cartão: estas ações são recusadas.
 */
@Injectable()
export class ChatApprovalService {
  /**
   * O que corre quando ele aprova um cartão de ferramenta: a chamada tal e qual, já com
   * as permissões verificadas. Só em memória (o pedido pode ter segredos e o contexto da
   * volta não se grava): com o servidor reiniciado, o cartão falha e ele pede outra vez.
   */
  private readonly toolRuns = new Map<string, () => Promise<string>>();

  /** Os cartões de ferramenta por decidir de antes disto perderam o pedido. */
  private readonly startedAt = new Date();

  /**
   * As ferramentas à espera do sim dele (como o pedido de permissão do Claude Code): a
   * chamada fica parada até ele carregar no cartão, e o modelo recebe logo o resultado.
   */
  private readonly waiters = new Map<string, (row: ChatApproval) => void>();

  /** Os cartões decididos com a ferramenta à espera (a volta já continuou sozinha). */
  private readonly awaited = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly connectedAccounts: PrismaConnectedAccountRepository,
    private readonly agents: PrismaAgentRepository,
    private readonly updates: AppUpdateService,
  ) {}

  /** Uma proposta nova; uma igual por decidir na mesma conversa é substituída. */
  async create(
    userId: string,
    kind: ChatApprovalKind,
    proposedBy: string,
    payload: Payload,
    chat: { conversationId: string; turnId: string },
    sameAs?: (payload: Prisma.JsonValue) => boolean,
  ): Promise<ChatApproval> {
    if (sameAs) {
      const open = await this.prisma.chatApproval.findMany({
        where: {
          userId,
          kind,
          status: ChatApprovalStatus.PENDING,
          conversationId: chat.conversationId,
        },
      });
      const replaced = open.filter((row) => sameAs(row.payload));
      if (replaced.length) {
        const decidedAt = new Date();
        const result = 'Substituída por uma proposta nova.';
        await this.prisma.chatApproval.updateMany({
          where: {
            id: { in: replaced.map((row) => row.id) },
            status: ChatApprovalStatus.PENDING,
          },
          data: { status: ChatApprovalStatus.REJECTED, result, decidedAt },
        });
        // A ferramenta que esperava pelo cartão antigo deixa de esperar (senão ficava
        // parada até ao fim do tempo) e o pedido dele sai da memória.
        for (const row of replaced) {
          this.toolRuns.delete(row.id);
          this.wake({
            ...row,
            status: ChatApprovalStatus.REJECTED,
            result,
            decidedAt,
          });
        }
      }
    }
    return this.prisma.chatApproval.create({
      data: {
        userId,
        kind,
        proposedBy,
        payload: payload as unknown as Prisma.InputJsonValue,
        conversationId: chat.conversationId,
        turnId: chat.turnId,
      },
    });
  }

  /**
   * Um cartão de ferramenta (apagar, repor, reiniciar o router, SQL que escreve): a
   * chamada só corre quando ele aprova. Devolve o texto para o modelo.
   */
  async proposeToolRun(
    userId: string,
    proposedBy: string,
    tool: string,
    input: unknown,
    summary: string,
    chat: { conversationId: string; turnId: string },
    run: () => Promise<string>,
    options: { rule?: ToolRule | null; wait?: ToolRunWait } = {},
  ): Promise<string> {
    const inputKey = createHash('sha256')
      .update(`${tool}:${JSON.stringify(input ?? {})}`)
      .digest('hex')
      .slice(0, 32);
    const approval = await this.create(
      userId,
      ChatApprovalKind.TOOL_RUN,
      proposedBy,
      {
        tool,
        summary,
        inputKey,
        ...(options.rule ? { rule: options.rule } : {}),
      },
      chat,
      (payload) => (payload as unknown as ToolRunPayload).inputKey === inputKey,
    );
    this.toolRuns.set(approval.id, run);
    const later = `Ainda não correu: isto apaga ou não se desfaz, por isso aparece-lhe um cartão no chat (${approval.id}) com o pedido. Só corre quando ele carrega em Aprovar (ou diz que sim numa mensagem nova e o Jarvis decide com approval_decide). Diz-lhe numa frase o que vai acontecer.`;
    if (!options.wait) return later;
    const decided = await this.waitFor(approval.id, options.wait);
    if (!decided) {
      return `Ele não decidiu o cartão (${approval.id}) a tempo: ainda não correu e o cartão fica no chat. Continua com o que não depende disto e diz-lhe numa frase o que está à espera do sim dele.`;
    }
    if (decided.status === ChatApprovalStatus.REJECTED) {
      return 'Ele recusou: não correu. Não voltes a pedir o mesmo; continua com o resto do plano ou pergunta-lhe como prefere, se fizer falta.';
    }
    if (decided.status === ChatApprovalStatus.FAILED) {
      return `Ele aprovou, mas falhou: ${decided.result ?? ''}`;
    }
    return `Ele aprovou e correu. Resultado:\n${decided.result ?? ''}`;
  }

  /**
   * A ferramenta fica à espera do sim dele (como o pedido de permissão do Claude Code).
   * Null se o tempo acabar ou a volta parar: o cartão fica no chat para depois.
   */
  private waitFor(
    approvalId: string,
    wait: ToolRunWait,
  ): Promise<ChatApproval | null> {
    return new Promise((resolve) => {
      const finish = (row: ChatApproval | null) => {
        clearTimeout(timer);
        wait.signal?.removeEventListener('abort', onAbort);
        this.waiters.delete(approvalId);
        resolve(row);
      };
      const onAbort = () => finish(null);
      const timer = setTimeout(() => finish(null), WAIT_MS);
      wait.signal?.addEventListener('abort', onAbort, { once: true });
      this.waiters.set(approvalId, (row) => {
        this.awaited.set(approvalId, Date.now());
        wait.onDecided?.(
          approvalId,
          row.status !== ChatApprovalStatus.REJECTED,
        );
        finish(row);
      });
      wait.onCard?.(approvalId);
      if (wait.signal?.aborted) onAbort();
    });
  }

  /** Ele decidiu na hora (o botão): a ferramenta à espera volta a andar com o resultado. */
  private wake(row: ChatApproval): void {
    this.waiters.get(row.id)?.(row);
  }

  /** Este cartão foi decidido com a ferramenta à espera: a volta já continuou sozinha. */
  wasAwaited(approvalId: string): boolean {
    const at = this.awaited.get(approvalId);
    if (!at) return false;
    if (Date.now() - at > AWAITED_MS) {
      this.awaited.delete(approvalId);
      return false;
    }
    return true;
  }

  /** Há uma ferramenta à espera do sim dele nesta conversa (ele escreveu "sim" a meio). */
  async decideWaiting(
    userId: string,
    conversationId: string,
    message: string,
  ): Promise<number> {
    const open = (await this.pending(userId, conversationId)).filter((row) =>
      this.waiters.has(row.id),
    );
    if (!open.length) return 0;
    const intent = approvalIntent(
      message,
      open.map((row) => ({ id: row.id, text: describe(row) })),
    );
    if (typeof intent === 'string') return 0;
    for (const id of intent.ids) {
      if (intent.decision === 'approve') {
        await this.approve(userId, id).catch(() => undefined);
      } else {
        await this.reject(userId, id).catch(() => undefined);
      }
    }
    return intent.ids.length;
  }

  /**
   * O modo das permissões desta conversa: "ask" (pede o sim) ou "auto" (faz sem
   * perguntar, até ao prazo do Auto).
   */
  async modeOf(conversationId: string): Promise<PermissionMode> {
    return effectiveMode(await readSession(conversationId)).mode;
  }

  /** Muda o modo (o seletor do chat, o "faz tudo" dele, o Parar). Só nas conversas dele. */
  async setMode(
    userId: string,
    conversationId: string,
    mode: PermissionMode,
  ): Promise<PermissionMode> {
    const owned = await this.prisma.conversation.findFirst({
      where: { id: conversationId, userId },
      select: { id: true },
    });
    if (!owned) throw new NotFoundException('Conversa não encontrada');
    // O Auto liga-se com prazo (ligá-lo outra vez renova-o); o Perguntar tira o prazo.
    await writeSession(conversationId, {
      mode,
      autoUntil:
        mode === 'auto'
          ? new Date(Date.now() + AUTO_MODE_MS).toISOString()
          : undefined,
    });
    return mode;
  }

  /** O modo e as regras "não perguntes mais" desta conversa (o seletor mostra-os). */
  async permissions(userId: string, conversationId: string) {
    const owned = await this.prisma.conversation.findFirst({
      where: { id: conversationId, userId },
      select: { id: true },
    });
    if (!owned) throw new NotFoundException('Conversa não encontrada');
    const session = await readSession(conversationId);
    const { mode, autoUntil } = effectiveMode(session);
    return { mode, autoUntil, allow: session.allow ?? [] };
  }

  /** Esquece uma regra "não perguntes mais" (ou todas, sem chave). */
  async forgetRule(userId: string, conversationId: string, key?: string) {
    const current = await this.permissions(userId, conversationId);
    const allow = key ? current.allow.filter((rule) => rule !== key) : [];
    await writeSession(conversationId, { allow });
    return { ...current, allow };
  }

  /**
   * Corre sem perguntar nesta conversa: no modo Auto, ou porque ele já disse "Sim, e não
   * perguntes mais isto" para esta regra.
   */
  async runsWithoutAsking(
    conversationId: string,
    rule: ToolRule | null,
  ): Promise<boolean> {
    const session = await readSession(conversationId);
    if (effectiveMode(session).mode === 'auto') return true;
    return Boolean(rule && session.allow?.includes(rule.key));
  }

  /**
   * Com carta branca: corre já, e fica um cartão aprovado com o resultado (o que correu
   * fica à vista no chat, como se ele tivesse carregado em Aprovar).
   */
  async runTrusted(
    userId: string,
    proposedBy: string,
    tool: string,
    summary: string,
    chat: { conversationId: string; turnId: string },
    run: () => Promise<string>,
  ): Promise<string> {
    const approval = await this.prisma.chatApproval.create({
      data: {
        userId,
        kind: ChatApprovalKind.TOOL_RUN,
        proposedBy,
        status: ChatApprovalStatus.APPROVED,
        decidedAt: new Date(),
        payload: {
          tool,
          summary,
          inputKey: '',
          trusted: true,
        },
        conversationId: chat.conversationId,
        turnId: chat.turnId,
      },
    });
    let status: ChatApprovalStatus = ChatApprovalStatus.APPROVED;
    let result: string;
    try {
      result = await run();
    } catch (error) {
      status = ChatApprovalStatus.FAILED;
      result = error instanceof Error ? error.message : String(error);
    }
    await this.prisma.chatApproval.update({
      where: { id: approval.id },
      data: { status, result: result.slice(0, RESULT_MAX) },
    });
    if (status === ChatApprovalStatus.FAILED) throw new Error(result);
    return result;
  }

  /** Os cartões por decidir há mais de CARD_TTL_MS passam a recusados. */
  private async expireOld(userId: string) {
    const old = await this.prisma.chatApproval.findMany({
      where: {
        userId,
        status: ChatApprovalStatus.PENDING,
        createdAt: { lt: new Date(Date.now() - CARD_TTL_MS) },
      },
      select: { id: true },
    });
    if (!old.length) return;
    await this.prisma.chatApproval.updateMany({
      where: {
        id: { in: old.map((row) => row.id) },
        status: ChatApprovalStatus.PENDING,
      },
      data: {
        status: ChatApprovalStatus.REJECTED,
        result: 'Expirou sem decisão.',
        decidedAt: new Date(),
      },
    });
    for (const row of old) this.toolRuns.delete(row.id);
    await this.expireLost(userId);
  }

  /**
   * Um cartão de ferramenta por decidir de antes de o servidor arrancar já não tem o
   * pedido (só existia em memória): fica recusado, com o porquê, para o botão sumir e o
   * Jarvis saber que tem de o propor outra vez.
   */
  private async expireLost(userId: string) {
    const lost = await this.prisma.chatApproval.findMany({
      where: {
        userId,
        kind: ChatApprovalKind.TOOL_RUN,
        status: ChatApprovalStatus.PENDING,
        createdAt: { lt: this.startedAt },
      },
      select: { id: true },
    });
    const ids = lost
      .map((row) => row.id)
      .filter((id) => !this.toolRuns.has(id));
    if (!ids.length) return;
    await this.prisma.chatApproval.updateMany({
      where: { id: { in: ids }, status: ChatApprovalStatus.PENDING },
      data: {
        status: ChatApprovalStatus.REJECTED,
        result:
          'O MyHomeLab reiniciou antes de decidires e o pedido perdeu-se: não correu nada. O Jarvis tem de o propor outra vez.',
        decidedAt: new Date(),
      },
    });
  }

  /** As por decidir (de uma conversa, para os cartões do chat). */
  async pending(userId: string, conversationId?: string) {
    await this.expireOld(userId);
    return this.prisma.chatApproval.findMany({
      where: {
        userId,
        status: ChatApprovalStatus.PENDING,
        ...(conversationId ? { conversationId } : {}),
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  /** As por decidir de uma conversa, numa linha cada, para o Jarvis saber que existem. */
  async describePending(userId: string, conversationId: string) {
    const rows = await this.pending(userId, conversationId);
    return rows.map((row) => `- ${row.id}: ${describe(row)}`).join('\n');
  }

  /**
   * Os cartões desta conversa decididos na última hora, com o resultado, para o Jarvis
   * saber o que aconteceu quando ele diz "já cliquei" (ou o cartão falhou).
   */
  async describeRecent(userId: string, conversationId: string) {
    const rows = await this.prisma.chatApproval.findMany({
      where: {
        userId,
        conversationId,
        status: { not: ChatApprovalStatus.PENDING },
        decidedAt: { gte: new Date(Date.now() - RECENT_MS) },
      },
      orderBy: { decidedAt: 'asc' },
      take: 8,
    });
    const label: Record<ChatApprovalStatus, string> = {
      PENDING: 'por decidir',
      APPROVED: 'aprovado',
      REJECTED: 'recusado',
      FAILED: 'aprovado mas falhou',
    };
    return rows
      .map(
        (row) =>
          `- ${row.id}: ${describe(row)} → ${label[row.status]}${row.decidedAt ? ` às ${row.decidedAt.toISOString().slice(11, 16)} UTC` : ''}: ${(row.result ?? '').replace(/\s+/g, ' ').slice(0, 300)}`,
      )
      .join('\n');
  }

  /**
   * Um cartão desta conversa aprovado há pouco, numa linha com o resultado (o Jarvis
   * continua o plano a partir daqui). Null se não for aprovado nos últimos 10 minutos.
   */
  async describeDecided(
    userId: string,
    conversationId: string,
    id: string,
  ): Promise<string | null> {
    const approval = await this.prisma.chatApproval.findFirst({
      where: {
        id,
        userId,
        conversationId,
        status: {
          in: [ChatApprovalStatus.APPROVED, ChatApprovalStatus.FAILED],
        },
        decidedAt: { gte: new Date(Date.now() - CONTINUE_MS) },
      },
    });
    if (!approval) return null;
    const outcome =
      approval.status === ChatApprovalStatus.FAILED ? 'falhou' : 'correu';
    return `${describe(approval)} → ${outcome}: ${(approval.result ?? '').slice(0, CONTINUE_RESULT_MAX)}`;
  }

  /**
   * Ele carregou em Aprovar no cartão. Com `remember` ("Sim, e não perguntes mais
   * isto"), a regra do cartão passa a correr sem perguntar nesta conversa.
   */
  async approve(userId: string, id: string, remember = false) {
    const approval = await this.findPending(userId, id);
    const rule =
      approval.kind === ChatApprovalKind.TOOL_RUN
        ? (approval.payload as unknown as ToolRunPayload).rule
        : undefined;
    if (remember && rule && approval.conversationId) {
      const session = await readSession(approval.conversationId);
      const allow = new Set(session.allow ?? []);
      allow.add(rule.key);
      await writeSession(approval.conversationId, { allow: [...allow] });
    }
    return this.execute(approval);
  }

  /** Ele carregou em Recusar no cartão. */
  async reject(userId: string, id: string) {
    const approval = await this.findPending(userId, id);
    // Só recusa se ainda estiver por decidir: um "Sim" ao mesmo tempo (na app ou no
    // site) já a marcou e não pode ficar aprovada e recusada.
    const claimed = await this.prisma.chatApproval.updateMany({
      where: { id: approval.id, status: ChatApprovalStatus.PENDING },
      data: {
        status: ChatApprovalStatus.REJECTED,
        decidedAt: new Date(),
        result: 'Recusada.',
      },
    });
    if (!claimed.count) {
      throw new NotFoundException('Esta proposta já não está por decidir');
    }
    this.toolRuns.delete(approval.id);
    const row = await this.prisma.chatApproval.findUniqueOrThrow({
      where: { id: approval.id },
    });
    this.wake(row);
    return row;
  }

  /**
   * O Jarvis decide porque ele o disse no chat (approval_decide). Não chega o modelo
   * achar que ele disse: a mensagem dele desta volta tem de ser um sim ou um não curto e
   * explícito, e apontar para este cartão (o único por decidir, ou o que ele nomeia).
   */
  async decideFromChat(
    userId: string,
    id: string,
    decision: 'approve' | 'reject',
    turn: {
      source?: string;
      depth?: number;
      conversationId?: string;
      turnId: string;
      userMessage?: string;
      /** O que ele escreveu a meio desta volta (também conta para decidir). */
      turnMessages?: { text: string }[];
    },
  ): Promise<string> {
    await this.expireOld(userId);
    const approval = await this.prisma.chatApproval.findFirst({
      where: { id: id.trim(), userId },
    });
    if (!approval) return 'Não há nenhuma proposta com esse id.';
    const blocked = chatDecisionBlock(approval, turn);
    if (blocked) return blocked;
    const open = (await this.pending(userId, turn.conversationId)).filter(
      (row) => row.turnId !== turn.turnId,
    );
    const intent = latestApprovalIntent(
      [
        turn.userMessage,
        ...(turn.turnMessages ?? []).map((message) => message.text),
      ],
      open.map((row) => ({ id: row.id, text: describe(row) })),
    );
    if (typeof intent === 'string') return intent;
    if (!intent.ids.includes(approval.id)) {
      return `Recusado: a mensagem dele aponta para outro cartão (${intent.ids.join(', ')}), não para este.`;
    }
    if (intent.decision !== decision) {
      return `Recusado: a mensagem dele diz ${intent.decision === 'approve' ? 'que sim' : 'que não'}, não o contrário.`;
    }
    if (decision === 'reject') {
      await this.reject(userId, approval.id);
      return `Recusada: ${describe(approval)}.`;
    }
    const done = await this.execute(approval);
    return done.status === ChatApprovalStatus.APPROVED
      ? `Feito: ${done.result}`
      : `Não deu: ${done.result}`;
  }

  private async findPending(userId: string, id: string) {
    await this.expireOld(userId);
    const approval = await this.prisma.chatApproval.findFirst({
      where: { id, userId, status: ChatApprovalStatus.PENDING },
    });
    if (!approval) {
      throw new NotFoundException('Esta proposta já não está por decidir');
    }
    return approval;
  }

  private async execute(approval: ChatApproval) {
    // Marca primeiro: dois cliques (ou o cartão e o chat ao mesmo tempo) não enviam duas vezes.
    const claimed = await this.prisma.chatApproval.updateMany({
      where: { id: approval.id, status: ChatApprovalStatus.PENDING },
      data: { status: ChatApprovalStatus.APPROVED, decidedAt: new Date() },
    });
    if (!claimed.count) {
      throw new NotFoundException('Esta proposta já não está por decidir');
    }
    let status: ChatApprovalStatus = ChatApprovalStatus.APPROVED;
    let result: string;
    try {
      // Uma falha sai como erro; nos cartões de ferramenta, também a forma fixa
      // "Não deu: …" com que as ferramentas devolvem os próprios erros.
      result = await this.run(approval);
      if (
        approval.kind === ChatApprovalKind.TOOL_RUN &&
        toolRunFailed(result)
      ) {
        status = ChatApprovalStatus.FAILED;
      }
    } catch (error) {
      status = ChatApprovalStatus.FAILED;
      result = error instanceof Error ? error.message : String(error);
    }
    const row = await this.prisma.chatApproval.update({
      where: { id: approval.id },
      data: { status, result },
    });
    this.wake(row);
    return row;
  }

  private async run(approval: ChatApproval): Promise<string> {
    const { userId } = approval;
    if (approval.kind === ChatApprovalKind.EMAIL_SEND) {
      const email = approval.payload as unknown as EmailSendPayload;
      return sendEmailDraft(
        { accountEmail: email.accountEmail, draftId: email.draftId },
        this.connectedAccounts,
        userId,
      );
    }
    if (approval.kind === ChatApprovalKind.AGENT_CHANGE) {
      const team = await this.agents.findTeam(userId);
      return applyAgentChange(
        approval.payload as unknown as AgentChangePayload,
        { userId, team, agentRepository: this.agents },
      );
    }
    if (approval.kind === ChatApprovalKind.TOOL_RUN) {
      const run = this.toolRuns.get(approval.id);
      this.toolRuns.delete(approval.id);
      if (!run) {
        throw new Error(
          'O pedido já não está guardado (o servidor reiniciou). Pede outra vez ao Jarvis.',
        );
      }
      return (await run()).slice(0, RESULT_MAX);
    }
    const install = approval.payload as unknown as UpdateInstallPayload;
    const update = await this.updates.get(userId, install.updateId);
    return this.updates.setStatus(update, 'todo', install.comment);
  }
}

/** A proposta numa linha (para o Jarvis e para as respostas das ferramentas). */
function describe(approval: ChatApproval): string {
  if (approval.kind === ChatApprovalKind.EMAIL_SEND) {
    const email = approval.payload as unknown as EmailSendPayload;
    return `enviar o email "${email.subject}" para ${email.to}`;
  }
  if (approval.kind === ChatApprovalKind.AGENT_CHANGE) {
    const change = approval.payload as unknown as AgentChangePayload;
    const verb = { create: 'criar', update: 'mudar', delete: 'apagar' }[
      change.action
    ];
    return `${verb} o agente "${change.agentName}"`;
  }
  if (approval.kind === ChatApprovalKind.TOOL_RUN) {
    return (approval.payload as unknown as ToolRunPayload).summary;
  }
  const install = approval.payload as unknown as UpdateInstallPayload;
  return `instalar ${install.label}`;
}
