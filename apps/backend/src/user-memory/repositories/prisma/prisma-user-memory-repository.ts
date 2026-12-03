import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  ChatRole,
  DocOwner,
  MemoryKind,
  Prisma,
  UserMemory,
} from 'src/generated/prisma/client/client';
import {
  ConversationLine,
  IdleConversation,
  MemoryNoteDoc,
  UserMemoryRepository,
} from '../user-memory-repository';

const asNote = (value: unknown) => {
  const note = (value ?? {}) as { saved?: unknown; forgotten?: unknown };
  const list = (items: unknown) =>
    Array.isArray(items)
      ? items.filter((item): item is string => typeof item === 'string')
      : [];
  return { saved: list(note.saved), forgotten: list(note.forgotten) };
};

@Injectable()
export class PrismaUserMemoryRepository implements UserMemoryRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAll(userId: string): Promise<UserMemory[]> {
    return this.prisma.userMemory.findMany({
      where: { userId },
      orderBy: [{ kind: 'asc' }, { createdAt: 'asc' }],
    });
  }

  findById(id: string): Promise<UserMemory | null> {
    return this.prisma.userMemory.findUnique({ where: { id } });
  }

  async isEnabled(userId: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { memoryEnabled: true },
    });
    return user?.memoryEnabled ?? false;
  }

  async setEnabled(userId: string, enabled: boolean): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { memoryEnabled: enabled },
    });
  }

  create(data: {
    userId: string;
    kind: MemoryKind;
    text: string;
    source: string;
    conversationId?: string | null;
  }): Promise<UserMemory> {
    return this.prisma.userMemory.create({ data });
  }

  update(
    id: string,
    data: { kind?: MemoryKind; text?: string; source?: string },
  ): Promise<UserMemory> {
    return this.prisma.userMemory.update({ where: { id }, data });
  }

  async delete(id: string): Promise<void> {
    await this.prisma.userMemory.delete({ where: { id } });
  }

  async deleteAll(userId: string): Promise<number> {
    const { count } = await this.prisma.userMemory.deleteMany({
      where: { userId },
    });
    return count;
  }

  agentNotes(userId: string): Promise<MemoryNoteDoc[]> {
    return this.prisma.doc.findMany({
      where: { userId, owner: DocOwner.AGENT },
      select: { id: true, title: true, summary: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
      take: 50,
    });
  }

  async existingConversations(
    userId: string,
    ids: string[],
  ): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const rows = await this.prisma.conversation.findMany({
      where: { userId, id: { in: ids } },
      select: { id: true },
    });
    return new Set(rows.map((row) => row.id));
  }

  async addNote(
    messageId: string,
    note: { saved: string[]; forgotten: string[] },
  ): Promise<void> {
    const message = await this.prisma.chatMessage.findUnique({
      where: { id: messageId },
      select: { memoryNote: true },
    });
    if (!message) return;
    const before = asNote(message.memoryNote);
    const merged = {
      saved: [...new Set([...before.saved, ...note.saved])],
      forgotten: [...new Set([...before.forgotten, ...note.forgotten])],
    };
    await this.prisma.chatMessage.update({
      where: { id: messageId },
      data: { memoryNote: merged },
    });
  }

  idleConversations(
    quietSince: Date,
    notBefore: Date,
    take: number,
  ): Promise<IdleConversation[]> {
    return this.prisma.$queryRaw<IdleConversation[]>`
      SELECT c.id, c."userId", c."memoryLearnedAt", c."lastMessageAt"
      FROM "Conversation" c
      JOIN "User" u ON u.id = c."userId"
      WHERE u."memoryEnabled"
        AND c."lastMessageAt" < ${quietSince}
        AND c."lastMessageAt" > ${notBefore}
        AND (c."memoryLearnedAt" IS NULL OR c."memoryLearnedAt" < c."lastMessageAt")
      ORDER BY c."lastMessageAt" ASC
      LIMIT ${take}`;
  }

  async conversationLines(
    conversationId: string,
    after: Date | null,
    take: number,
  ): Promise<ConversationLine[]> {
    const rows = await this.prisma.chatMessage.findMany({
      where: {
        conversationId,
        ...(after ? { createdAt: { gt: after } } : {}),
      },
      select: { id: true, role: true, content: true },
      orderBy: { createdAt: 'desc' },
      take,
    });
    return rows.reverse().map((row) => ({
      id: row.id,
      role: row.role === ChatRole.USER ? 'user' : 'assistant',
      content: row.content,
    }));
  }

  async markLearned(conversationId: string, at: Date): Promise<void> {
    await this.prisma.conversation.updateMany({
      where: { id: conversationId },
      data: { memoryLearnedAt: at },
    });
  }

  async usersToTidy(min: number, before: Date): Promise<string[]> {
    const groups = await this.prisma.userMemory.groupBy({
      by: ['userId'],
      where: {
        user: {
          memoryEnabled: true,
          OR: [{ memoryTidiedAt: null }, { memoryTidiedAt: { lt: before } }],
        },
      },
      _count: { _all: true },
    });
    return groups
      .filter((group) => group._count._all >= min)
      .map((group) => group.userId);
  }

  tidyInfo(userId: string) {
    return this.prisma.user
      .findUnique({
        where: { id: userId },
        select: { memoryTidiedAt: true, memoryTidyNote: true },
      })
      .then((user) =>
        user
          ? { tidiedAt: user.memoryTidiedAt, note: user.memoryTidyNote }
          : null,
      );
  }

  async saveTidy(userId: string, at: Date, note: unknown): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        memoryTidiedAt: at,
        memoryTidyNote: note as Prisma.InputJsonValue,
      },
    });
  }
}
