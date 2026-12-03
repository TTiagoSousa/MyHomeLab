import { MemoryKind, UserMemory } from 'src/generated/prisma/client/client';

export interface MemoryNoteDoc {
  id: string;
  title: string;
  summary: string | null;
  updatedAt: Date;
}

export interface UserMemoryRepository {
  findAll(userId: string): Promise<UserMemory[]>;
  findById(id: string): Promise<UserMemory | null>;
  isEnabled(userId: string): Promise<boolean>;
  setEnabled(userId: string, enabled: boolean): Promise<void>;
  create(data: {
    userId: string;
    kind: MemoryKind;
    text: string;
    source: 'agent' | 'user';
    conversationId?: string | null;
  }): Promise<UserMemory>;
  update(
    id: string,
    data: { kind?: MemoryKind; text?: string },
  ): Promise<UserMemory>;
  delete(id: string): Promise<void>;
  deleteAll(userId: string): Promise<number>;
  /** As notas que os agentes escrevem para si (documentos deles). */
  agentNotes(userId: string): Promise<MemoryNoteDoc[]>;
  saveNote(messageId: string, note: unknown): Promise<void>;
}
