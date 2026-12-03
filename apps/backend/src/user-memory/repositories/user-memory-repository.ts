import { MemoryKind, UserMemory } from 'src/generated/prisma/client/client';

export interface MemoryNoteDoc {
  id: string;
  title: string;
  summary: string | null;
  updatedAt: Date;
}

/** Uma conversa parada há algum tempo com mensagens que a memória ainda não leu. */
export interface IdleConversation {
  id: string;
  userId: string;
  memoryLearnedAt: Date | null;
  lastMessageAt: Date;
}

export interface ConversationLine {
  id: string;
  role: 'user' | 'assistant';
  content: string;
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
    source: string;
    conversationId?: string | null;
  }): Promise<UserMemory>;
  update(
    id: string,
    data: { kind?: MemoryKind; text?: string; source?: string },
  ): Promise<UserMemory>;
  delete(id: string): Promise<void>;
  deleteAll(userId: string): Promise<number>;
  /** As notas que os agentes escrevem para si (documentos deles). */
  agentNotes(userId: string): Promise<MemoryNoteDoc[]>;
  /** Das conversas dadas, as que ainda existem (as outras foram apagadas). */
  existingConversations(userId: string, ids: string[]): Promise<Set<string>>;
  /** A nota "Memória atualizada" de uma resposta, juntada à que já lá estiver. */
  addNote(
    messageId: string,
    note: { saved: string[]; forgotten: string[] },
  ): Promise<void>;
  idleConversations(
    quietSince: Date,
    notBefore: Date,
    take: number,
  ): Promise<IdleConversation[]>;
  /** As mensagens depois de `after` (null = todas), as últimas `take`, pela ordem. */
  conversationLines(
    conversationId: string,
    after: Date | null,
    take: number,
  ): Promise<ConversationLine[]>;
  markLearned(conversationId: string, at: Date): Promise<void>;
  /** Quem tem a memória ligada, pelo menos `min` memórias e não é arrumado desde `before`. */
  usersToTidy(min: number, before: Date): Promise<string[]>;
  tidyInfo(
    userId: string,
  ): Promise<{ tidiedAt: Date | null; note: unknown } | null>;
  saveTidy(userId: string, at: Date, note: unknown): Promise<void>;
}
