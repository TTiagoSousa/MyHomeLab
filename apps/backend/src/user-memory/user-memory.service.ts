import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AiCredentialService } from 'src/ai-credential/ai-credential.service';
import { AiUsageService } from 'src/ai-credential/ai-usage.service';
import { runAgent } from 'src/assistant/claude-agent.client';
import { CHEAP_MODEL } from 'src/ai-credential/ai-client';
import { MemoryKind, UserMemory } from 'src/generated/prisma/client/client';
import { PrismaUserMemoryRepository } from './repositories/prisma/prisma-user-memory-repository';
import { CreateMemoryDto } from './dto/create-memory.dto';
import { UpdateMemoryDto } from './dto/update-memory.dto';
import { memoryBlock } from './helpers/memoryBlock';
import { LEARN_PROMPT, LearnEntry, learnRequest } from './helpers/learnRequest';
import { TIDY_PROMPT, tidyRequest } from './helpers/tidyRequest';
import { asksToRemember } from './helpers/asksToRemember';
import {
  MemoryChanges,
  parseMemoryChanges,
} from './helpers/parseMemoryChanges';

/** O que a memória aprendeu ou esqueceu (aparece por baixo de uma resposta). */
export interface MemoryNote {
  saved: string[];
  forgotten: string[];
}

/** Uma conversa estuda-se quando fica parada este tempo. */
export const LEARN_IDLE_MS = 10 * 60_000;
/** Conversas paradas há mais do que isto já não se estudam (as antigas, ao ligar). */
const LEARN_WINDOW_MS = 2 * 24 * 60 * 60_000;
const LEARN_BATCH = 3;
const LEARN_LINES = 40;
/** Uma conversa só com "sim", "ok", "A) Instalar" não tem nada para aprender. */
const MIN_USER_TEXT = 20;
const TIDY_MIN = 8;
const TIDY_EVERY_MS = 6 * 24 * 60 * 60_000;

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const view = (item: UserMemory, conversations: Set<string>) => ({
  id: item.id,
  kind: item.kind,
  text: item.text,
  source: item.source === 'agent' ? 'said' : item.source,
  conversationId:
    item.conversationId && conversations.has(item.conversationId)
      ? item.conversationId
      : null,
  createdAt: item.createdAt,
  updatedAt: item.updatedAt,
});

/**
 * A memória do assistente, por utilizador. Aprende quando uma conversa fica parada
 * (LEARN_IDLE_MS): um modelo leve lê o que ainda não leu e guarda o que vale a pena
 * lembrar dele (o que disse, ou o que deduz do que se repete). Um "lembra-te que…" ou
 * "esquece…" trata-se logo. Uma vez por semana arruma-a (junta repetidas, tira velhas).
 * O Jarvis recebe-a no fim de cada pedido; ele vê, muda e apaga tudo em Assistente →
 * Definições → Memória, e pode desligá-la. Corre no modelo mais barato (Haiku) e fora da
 * fila do Claude Code: é curta, e o chat nunca espera por ela nem perde a vez para ela.
 */
@Injectable()
export class UserMemoryService {
  private readonly logger = new Logger(UserMemoryService.name);
  // Uma aprendizagem de cada vez por utilizador: duas não se pisam.
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(
    private readonly repository: PrismaUserMemoryRepository,
    private readonly ai: AiCredentialService,
    private readonly usage: AiUsageService,
  ) {}

  async list(userId: string) {
    const [enabled, memories, notes, tidy] = await Promise.all([
      this.repository.isEnabled(userId),
      this.repository.findAll(userId),
      this.repository.agentNotes(userId),
      this.repository.tidyInfo(userId),
    ]);
    const conversations = await this.repository.existingConversations(userId, [
      ...new Set(
        memories
          .map((item) => item.conversationId)
          .filter((id): id is string => Boolean(id)),
      ),
    ]);
    return {
      enabled,
      memories: memories.map((item) => view(item, conversations)),
      notes,
      tidiedAt: tidy?.tidiedAt ?? null,
      tidyNote: (tidy?.note as MemoryNote | null) ?? null,
    };
  }

  async create(userId: string, dto: CreateMemoryDto) {
    const created = await this.repository.create({
      userId,
      kind: dto.kind ?? MemoryKind.ABOUT,
      text: dto.text.replace(/\s+/g, ' ').trim(),
      source: 'user',
    });
    return view(created, new Set());
  }

  async update(userId: string, id: string, dto: UpdateMemoryDto) {
    await this.find(userId, id);
    const updated = await this.repository.update(id, {
      kind: dto.kind,
      text: dto.text?.replace(/\s+/g, ' ').trim(),
    });
    return view(updated, new Set());
  }

  async remove(userId: string, id: string) {
    await this.find(userId, id);
    await this.repository.delete(id);
  }

  async clear(userId: string) {
    return { deleted: await this.repository.deleteAll(userId) };
  }

  async setEnabled(userId: string, enabled: boolean) {
    await this.repository.setEnabled(userId, enabled);
    return { enabled };
  }

  /** O bloco para o fim do pedido ao Jarvis ('' se está desligada ou vazia). */
  async block(userId: string): Promise<string> {
    if (!(await this.repository.isEnabled(userId))) return '';
    return memoryBlock(await this.repository.findAll(userId));
  }

  async saveNote(messageId: string, note: MemoryNote) {
    await this.repository.addNote(messageId, note);
  }

  /**
   * Ele pediu agora para lembrar ou esquecer alguma coisa: trata-se já (o resto da
   * conversa é só contexto). Sem esse pedido devolve null — a conversa estuda-se quando
   * ficar parada. Nunca falha para fora: a memória é um extra.
   */
  learnNow(
    userId: string,
    input: { conversationId: string; message: string; context: LearnEntry[] },
  ): Promise<MemoryNote | null> {
    if (!asksToRemember(input.message)) return Promise.resolve(null);
    return this.inQueue(userId, () =>
      this.study(userId, input.conversationId, input.context, input.message),
    );
  }

  /** As conversas paradas há LEARN_IDLE_MS com mensagens por ler (o agendador chama-o). */
  async learnIdle(now = new Date()): Promise<void> {
    const idle = await this.repository.idleConversations(
      new Date(now.getTime() - LEARN_IDLE_MS),
      new Date(now.getTime() - LEARN_WINDOW_MS),
      LEARN_BATCH,
    );
    for (const conversation of idle) {
      const lines = await this.repository.conversationLines(
        conversation.id,
        conversation.memoryLearnedAt,
        LEARN_LINES,
      );
      // Marca já: uma falha não a faz voltar de minuto a minuto.
      await this.repository.markLearned(
        conversation.id,
        conversation.lastMessageAt,
      );
      const userText = lines
        .filter((line) => line.role === 'user')
        .reduce((total, line) => total + line.content.trim().length, 0);
      if (userText < MIN_USER_TEXT) continue;
      const note = await this.inQueue(conversation.userId, () =>
        this.study(conversation.userId, conversation.id, lines),
      );
      const lastReply = [...lines]
        .reverse()
        .find((line) => line.role === 'assistant');
      if (note && lastReply) {
        await this.repository
          .addNote(lastReply.id, note)
          .catch(() => undefined);
      }
    }
  }

  /** A arrumação semanal de quem tem memórias que cheguem (o agendador chama-o). */
  async tidyAll(now = new Date()): Promise<void> {
    const users = await this.repository.usersToTidy(
      TIDY_MIN,
      new Date(now.getTime() - TIDY_EVERY_MS),
    );
    for (const userId of users) {
      await this.inQueue(userId, () => this.tidy(userId, now));
    }
  }

  private inQueue(
    userId: string,
    work: () => Promise<MemoryNote | null>,
  ): Promise<MemoryNote | null> {
    const previous = this.queues.get(userId) ?? Promise.resolve();
    const run = previous
      .catch(() => undefined)
      .then(work)
      .catch((error: unknown) => {
        this.logger.warn(`Memória (${userId}): ${errorText(error)}`);
        return null;
      });
    this.queues.set(userId, run);
    void run.finally(() => {
      if (this.queues.get(userId) === run) this.queues.delete(userId);
    });
    return run;
  }

  private async ask(userId: string, prompt: string, request: string) {
    const client = await this.ai.getClient(userId);
    const result = await runAgent(
      client,
      prompt,
      [],
      [{ role: 'user', content: request }],
      {
        model: CHEAP_MODEL,
        effort: 'low',
        queued: false,
        onUsage: (used) =>
          void this.usage.record(userId, 'memoria', 'learn', used),
      },
    );
    return result.replyText;
  }

  private async study(
    userId: string,
    conversationId: string,
    conversation: LearnEntry[],
    focus?: string,
  ): Promise<MemoryNote | null> {
    if (!(await this.repository.isEnabled(userId))) return null;
    const current = await this.repository.findAll(userId);
    const reply = await this.ask(
      userId,
      LEARN_PROMPT,
      learnRequest(current, conversation, focus),
    );
    return this.apply(
      userId,
      current,
      parseMemoryChanges(reply, current),
      conversationId,
    );
  }

  private async tidy(userId: string, now: Date): Promise<MemoryNote | null> {
    const current = await this.repository.findAll(userId);
    const reply = await this.ask(userId, TIDY_PROMPT, tidyRequest(current));
    const note = await this.apply(
      userId,
      current,
      parseMemoryChanges(reply, current, false),
      null,
    );
    await this.repository.saveTidy(
      userId,
      now,
      note ?? { saved: [], forgotten: [] },
    );
    return note;
  }

  private async apply(
    userId: string,
    current: UserMemory[],
    changes: MemoryChanges,
    conversationId: string | null,
  ): Promise<MemoryNote | null> {
    const byId = new Map(current.map((item) => [item.id, item]));
    for (const id of changes.remove) await this.repository.delete(id);
    for (const item of changes.update) {
      await this.repository.update(item.id, {
        kind: item.kind,
        text: item.text,
        source: item.source,
      });
    }
    for (const item of changes.add) {
      await this.repository.create({
        userId,
        kind: item.kind,
        text: item.text,
        source: item.source,
        conversationId,
      });
    }
    const note: MemoryNote = {
      saved: [...changes.add, ...changes.update].map((item) => item.text),
      forgotten: changes.remove.map((id) => byId.get(id)!.text),
    };
    return note.saved.length || note.forgotten.length ? note : null;
  }

  private async find(userId: string, id: string) {
    const item = await this.repository.findById(id);
    if (!item || item.userId !== userId) {
      throw new NotFoundException('Esta memória já não existe.');
    }
    return item;
  }
}
