import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  DocOwner,
  MemoryKind,
  Prisma,
  UserMemory,
} from 'src/generated/prisma/client/client';
import { MemoryNoteDoc, UserMemoryRepository } from '../user-memory-repository';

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
    source: 'agent' | 'user';
    conversationId?: string | null;
  }): Promise<UserMemory> {
    return this.prisma.userMemory.create({ data });
  }

  update(
    id: string,
    data: { kind?: MemoryKind; text?: string },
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

  async saveNote(messageId: string, note: unknown): Promise<void> {
    await this.prisma.chatMessage.update({
      where: { id: messageId },
      data: { memoryNote: note as Prisma.InputJsonValue },
    });
  }
}
