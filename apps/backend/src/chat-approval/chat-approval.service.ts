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
  ToolRunPayload,
  UpdateInstallPayload,
} from './chat-approval.types';
import { chatDecisionBlock } from './helpers/chatDecisionBlock';
import { approvalIntent } from './helpers/approvalIntent';

type Payload =
  EmailSendPayload | AgentChangePayload | UpdateInstallPayload | ToolRunPayload;

/** Um cartão por decidir há mais do que isto já não vale: ele decidia sem contexto. */
const CARD_TTL_MS = 6 * 60 * 60_000;

/** O resultado de uma ferramenta guardado no cartão (o resto fica no chat). */
const RESULT_MAX = 4000;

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
        await this.prisma.chatApproval.updateMany({
          where: { id: { in: replaced.map((row) => row.id) } },
          data: {
            status: ChatApprovalStatus.REJECTED,
            result: 'Substituída por uma proposta nova.',
            decidedAt: new Date(),
          },
        });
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
  ): Promise<string> {
    const inputKey = createHash('sha256')
      .update(`${tool}:${JSON.stringify(input ?? {})}`)
      .digest('hex')
      .slice(0, 32);
    const approval = await this.create(
      userId,
      ChatApprovalKind.TOOL_RUN,
      proposedBy,
      { tool, summary, inputKey },
      chat,
      (payload) => (payload as unknown as ToolRunPayload).inputKey === inputKey,
    );
    this.toolRuns.set(approval.id, run);
    return `Ainda não correu: isto apaga ou não se desfaz, por isso aparece-lhe um cartão no chat (${approval.id}) com o pedido. Só corre quando ele carrega em Aprovar (ou diz que sim numa mensagem nova e o Jarvis decide com approval_decide). Diz-lhe numa frase o que vai acontecer.`;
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

  /** Ele carregou em Aprovar no cartão. */
  async approve(userId: string, id: string) {
    const approval = await this.findPending(userId, id);
    return this.execute(approval);
  }

  /** Ele carregou em Recusar no cartão. */
  async reject(userId: string, id: string) {
    const approval = await this.findPending(userId, id);
    this.toolRuns.delete(approval.id);
    return this.prisma.chatApproval.update({
      where: { id: approval.id },
      data: {
        status: ChatApprovalStatus.REJECTED,
        decidedAt: new Date(),
        result: 'Recusada.',
      },
    });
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
    const intent = approvalIntent(
      turn.userMessage,
      open.map((row) => ({ id: row.id, text: describe(row) })),
    );
    if (typeof intent === 'string') return intent;
    if (intent.id !== approval.id) {
      return `Recusado: a mensagem dele aponta para outro cartão (${intent.id}), não para este.`;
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
      result = await this.run(approval);
      if (/^(Não deu|Não há|Esse rascunho já não existe)/.test(result)) {
        status = ChatApprovalStatus.FAILED;
      }
    } catch (error) {
      status = ChatApprovalStatus.FAILED;
      result = error instanceof Error ? error.message : String(error);
    }
    return this.prisma.chatApproval.update({
      where: { id: approval.id },
      data: { status, result },
    });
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
        return 'Não deu: o pedido já não está guardado (o servidor reiniciou). Pede outra vez ao Jarvis.';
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
