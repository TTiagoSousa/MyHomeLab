import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AiCredentialService } from 'src/ai-credential/ai-credential.service';
import { AiUsageService } from 'src/ai-credential/ai-usage.service';
import { runAgent, SUBAGENT_MODEL } from 'src/assistant/claude-agent.client';
import { MemoryKind, UserMemory } from 'src/generated/prisma/client/client';
import { PrismaUserMemoryRepository } from './repositories/prisma/prisma-user-memory-repository';
import { CreateMemoryDto } from './dto/create-memory.dto';
import { UpdateMemoryDto } from './dto/update-memory.dto';
import { memoryBlock } from './helpers/memoryBlock';
import { LEARN_PROMPT, learnRequest } from './helpers/learnRequest';
import { parseMemoryChanges } from './helpers/parseMemoryChanges';

/** O que a memória aprendeu ou esqueceu com uma pergunta (aparece por baixo da resposta). */
export interface MemoryNote {
  saved: string[];
  forgotten: string[];
}

// "Sim", "ok", "A) Instalar": não há nada para aprender e poupa-se o pedido.
const MIN_LEARN_LENGTH = 20;

const view = (item: UserMemory) => ({
  id: item.id,
  kind: item.kind,
  text: item.text,
  source: item.source,
  createdAt: item.createdAt,
  updatedAt: item.updatedAt,
});

/**
 * A memória do assistente, por utilizador: depois de cada pergunta no chat, um modelo
 * leve vê se há alguma coisa dele que valha a pena lembrar (como fala, do que gosta, o que
 * tem) e guarda-a; o Jarvis recebe-a no fim de cada pedido. Ele vê, muda e apaga tudo em
 * Assistente → Definições → Memória, e pode desligá-la.
 */
@Injectable()
export class UserMemoryService {
  private readonly logger = new Logger(UserMemoryService.name);
  // Uma aprendizagem de cada vez por utilizador: duas perguntas seguidas não se pisam.
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(
    private readonly repository: PrismaUserMemoryRepository,
    private readonly ai: AiCredentialService,
    private readonly usage: AiUsageService,
  ) {}

  async list(userId: string) {
    const [enabled, memories, notes] = await Promise.all([
      this.repository.isEnabled(userId),
      this.repository.findAll(userId),
      this.repository.agentNotes(userId),
    ]);
    return { enabled, memories: memories.map(view), notes };
  }

  async create(userId: string, dto: CreateMemoryDto) {
    const created = await this.repository.create({
      userId,
      kind: dto.kind ?? MemoryKind.ABOUT,
      text: dto.text.replace(/\s+/g, ' ').trim(),
      source: 'user',
    });
    return view(created);
  }

  async update(userId: string, id: string, dto: UpdateMemoryDto) {
    await this.find(userId, id);
    const updated = await this.repository.update(id, {
      kind: dto.kind,
      text: dto.text?.replace(/\s+/g, ' ').trim(),
    });
    return view(updated);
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

  /**
   * Aprende com o que ele escreveu agora (o resto da conversa é só contexto). Devolve o
   * que mudou, ou null se não mudou nada. Nunca falha para fora: a memória é um extra.
   */
  learn(
    userId: string,
    input: {
      conversationId: string;
      message: string;
      context: { role: 'user' | 'assistant'; content: string }[];
    },
  ): Promise<MemoryNote | null> {
    if (input.message.trim().length < MIN_LEARN_LENGTH) {
      return Promise.resolve(null);
    }
    const previous = this.queues.get(userId) ?? Promise.resolve();
    const run = previous
      .catch(() => undefined)
      .then(() => this.learnNow(userId, input))
      .catch((error: unknown) => {
        this.logger.warn(
          `Memória (${userId}): ${error instanceof Error ? error.message : String(error)}`,
        );
        return null;
      });
    this.queues.set(userId, run);
    void run.finally(() => {
      if (this.queues.get(userId) === run) this.queues.delete(userId);
    });
    return run;
  }

  async saveNote(messageId: string, note: MemoryNote) {
    await this.repository.saveNote(messageId, note);
  }

  private async learnNow(
    userId: string,
    input: {
      conversationId: string;
      message: string;
      context: { role: 'user' | 'assistant'; content: string }[];
    },
  ): Promise<MemoryNote | null> {
    if (!(await this.repository.isEnabled(userId))) return null;
    const current = await this.repository.findAll(userId);
    const client = await this.ai.getClient(userId);
    const result = await runAgent(
      client,
      LEARN_PROMPT,
      [],
      [
        {
          role: 'user',
          content: learnRequest(current, input.context, input.message),
        },
      ],
      {
        model: SUBAGENT_MODEL,
        effort: 'low',
        onUsage: (used) =>
          void this.usage.record(userId, 'memoria', 'learn', used),
      },
    );
    const changes = parseMemoryChanges(result.replyText, current);
    const byId = new Map(current.map((item) => [item.id, item]));
    for (const id of changes.remove) await this.repository.delete(id);
    for (const item of changes.update) {
      await this.repository.update(item.id, {
        kind: item.kind,
        text: item.text,
      });
    }
    for (const item of changes.add) {
      await this.repository.create({
        userId,
        kind: item.kind,
        text: item.text,
        source: 'agent',
        conversationId: input.conversationId,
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
