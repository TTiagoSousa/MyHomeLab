import { Injectable } from '@nestjs/common';
import { Prisma } from 'src/generated/prisma/client/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { MailAttachment } from '../../mail.types';
import {
  MailboxMessageRow,
  MailboxThreadRow,
  buildMailboxThread,
} from '../../helpers/mailboxRows';
import { MailSearch, searchWords } from '../../helpers/parseMailSearch';

/** Onde a cópia de uma conta vai (a tabela MailboxSync). */
export interface MailboxSyncState {
  accountId: string;
  historyId: string | null;
  pageToken: string | null;
  ready: boolean;
  copied: number;
  total: number;
  syncedAt: Date | null;
  error: string | null;
}

/** A posição na lista guardada: a última conversa mostrada (por data, conta e id). */
export interface MailboxListCursor {
  date: string;
  accountId: string;
  id: string;
}

export interface MailboxThreadFilter {
  /** As contas a ler e, de cada uma, as etiquetas que a conversa tem de ter (todas). */
  scope: { accountId: string; labelIds: string[] }[];
  search: MailSearch | null;
  cursor: MailboxListCursor | null;
  limit: number;
}

const HIDDEN = ['TRASH', 'SPAM'];

const likeTerm = (value: string) => `%${value.replace(/[\\%_]/g, '\\$&')}%`;

/** O que a lista e as conversas precisam de cada mensagem (sem texto nem HTML). */
const THREAD_SOURCE = {
  id: true,
  threadId: true,
  labelIds: true,
  date: true,
  from: true,
  to: true,
  subject: true,
  snippet: true,
  attachments: true,
} as const;

/** A cópia do Gmail na base: o estado de cada conta, as mensagens e as conversas. */
@Injectable()
export class PrismaMailboxRepository {
  constructor(private readonly prisma: PrismaService) {}

  findSyncs(accountIds: string[]): Promise<MailboxSyncState[]> {
    return this.prisma.mailboxSync.findMany({
      where: { accountId: { in: accountIds } },
    });
  }

  async findSync(accountId: string): Promise<MailboxSyncState | null> {
    return this.prisma.mailboxSync.findUnique({ where: { accountId } });
  }

  async saveSync(
    accountId: string,
    data: Partial<Omit<MailboxSyncState, 'accountId'>>,
  ): Promise<MailboxSyncState> {
    return this.prisma.mailboxSync.upsert({
      where: { accountId },
      create: { accountId, ...data },
      update: data,
    });
  }

  /** Apaga a cópia da conta (mensagens, conversas e estado) para começar de novo. */
  async resetAccount(accountId: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.mailboxThread.deleteMany({ where: { accountId } }),
      this.prisma.mailboxMessage.deleteMany({ where: { accountId } }),
      this.prisma.mailboxSync.deleteMany({ where: { accountId } }),
    ]);
  }

  countMessages(accountId: string): Promise<number> {
    return this.prisma.mailboxMessage.count({ where: { accountId } });
  }

  async existingIds(accountId: string, ids: string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const rows = await this.prisma.mailboxMessage.findMany({
      where: { accountId, id: { in: ids } },
      select: { id: true },
    });
    return new Set(rows.map((row) => row.id));
  }

  /** Guarda (ou substitui) as mensagens; devolve as conversas onde estão. */
  async saveMessages(
    accountId: string,
    rows: MailboxMessageRow[],
  ): Promise<string[]> {
    if (!rows.length) return [];
    await this.prisma.$transaction([
      this.prisma.mailboxMessage.deleteMany({
        where: { accountId, id: { in: rows.map((row) => row.id) } },
      }),
      this.prisma.mailboxMessage.createMany({
        data: rows.map((row) => ({
          ...row,
          attachments: row.attachments as unknown as Prisma.InputJsonValue,
        })),
      }),
    ]);
    return [...new Set(rows.map((row) => row.threadId))];
  }

  /**
   * Muda as etiquetas de mensagens guardadas. Devolve as conversas onde estão e os ids
   * que não estão na base (é preciso ir buscá-los ao Gmail).
   */
  async setLabels(
    accountId: string,
    changes: Map<string, string[]>,
  ): Promise<{ threadIds: string[]; unknown: string[] }> {
    const ids = [...changes.keys()];
    if (!ids.length) return { threadIds: [], unknown: [] };
    const stored = await this.prisma.mailboxMessage.findMany({
      where: { accountId, id: { in: ids } },
      select: { id: true, threadId: true },
    });
    await this.prisma.$transaction(
      stored.map((row) =>
        this.prisma.mailboxMessage.update({
          where: { accountId_id: { accountId, id: row.id } },
          data: { labelIds: changes.get(row.id) ?? [] },
        }),
      ),
    );
    const known = new Set(stored.map((row) => row.id));
    return {
      threadIds: [...new Set(stored.map((row) => row.threadId))],
      unknown: ids.filter((id) => !known.has(id)),
    };
  }

  /** Muda as etiquetas de todas as mensagens das conversas (o que uma ação daqui fez no Gmail). */
  async relabelThreads(
    accountId: string,
    threadIds: string[],
    change: { add?: string[]; remove?: string[] },
  ): Promise<void> {
    const rows = await this.prisma.mailboxMessage.findMany({
      where: { accountId, threadId: { in: threadIds } },
      select: { id: true, labelIds: true },
    });
    const updates = new Map<string, string[]>();
    for (const row of rows) {
      const labels = new Set(row.labelIds);
      for (const id of change.remove ?? []) labels.delete(id);
      for (const id of change.add ?? []) labels.add(id);
      updates.set(row.id, [...labels]);
    }
    await this.setLabels(accountId, updates);
    await this.rebuildThreads(accountId, threadIds);
  }

  /** Tira a etiqueta (apagada no Gmail) de todas as mensagens e conversas da conta. */
  async dropLabel(accountId: string, labelId: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.$executeRaw`
        UPDATE "MailboxMessage" SET "labelIds" = array_remove("labelIds", ${labelId})
        WHERE "accountId" = ${accountId} AND "labelIds" @> ARRAY[${labelId}]::text[]`,
      this.prisma.$executeRaw`
        UPDATE "MailboxThread" SET "labelIds" = array_remove("labelIds", ${labelId})
        WHERE "accountId" = ${accountId} AND "labelIds" @> ARRAY[${labelId}]::text[]`,
    ]);
  }

  async deleteMessages(accountId: string, ids: string[]): Promise<string[]> {
    if (!ids.length) return [];
    const rows = await this.prisma.mailboxMessage.findMany({
      where: { accountId, id: { in: ids } },
      select: { threadId: true },
    });
    await this.prisma.mailboxMessage.deleteMany({
      where: { accountId, id: { in: ids } },
    });
    return [...new Set(rows.map((row) => row.threadId))];
  }

  /** Refaz as linhas da lista destas conversas a partir das mensagens guardadas. */
  async rebuildThreads(accountId: string, threadIds: string[]): Promise<void> {
    if (!threadIds.length) return;
    const messages = await this.prisma.mailboxMessage.findMany({
      where: { accountId, threadId: { in: threadIds } },
      select: THREAD_SOURCE,
    });
    const rows = threadIds
      .map((threadId) =>
        buildMailboxThread(
          accountId,
          threadId,
          messages
            .filter((message) => message.threadId === threadId)
            .map((message) => ({
              ...message,
              attachments: message.attachments as unknown as MailAttachment[],
            })),
        ),
      )
      .filter((row): row is MailboxThreadRow => row !== null);
    await this.prisma.$transaction([
      this.prisma.mailboxThread.deleteMany({
        where: { accountId, id: { in: threadIds } },
      }),
      this.prisma.mailboxThread.createMany({ data: rows }),
    ]);
  }

  /** As linhas da lista destas conversas (as que já estão na base). */
  threadsByIds(accountId: string, ids: string[]): Promise<MailboxThreadRow[]> {
    if (!ids.length) return Promise.resolve([]);
    return this.prisma.mailboxThread.findMany({
      where: { accountId, id: { in: ids } },
    });
  }

  async threadMessages(
    accountId: string,
    threadId: string,
  ): Promise<MailboxMessageRow[]> {
    const rows = await this.prisma.mailboxMessage.findMany({
      where: { accountId, threadId },
      orderBy: { date: 'asc' },
    });
    return rows.map((row) => ({
      ...row,
      attachments: row.attachments as unknown as MailAttachment[],
    }));
  }

  /** Uma página da lista: as conversas do âmbito, com a pesquisa, da mais recente para trás. */
  async listThreads(filter: MailboxThreadFilter): Promise<MailboxThreadRow[]> {
    if (!filter.scope.length) return [];
    const scope = Prisma.join(
      filter.scope.map((item) =>
        item.labelIds.length
          ? Prisma.sql`(t."accountId" = ${item.accountId} AND t."labelIds" @> ${item.labelIds}::text[])`
          : Prisma.sql`t."accountId" = ${item.accountId}`,
      ),
      ' OR ',
    );
    const conditions: Prisma.Sql[] = [Prisma.sql`(${scope})`];
    const wantsHidden = filter.scope.some((item) =>
      item.labelIds.some((id) => HIDDEN.includes(id)),
    );
    if (!wantsHidden) conditions.push(Prisma.sql`t."live" = true`);
    const search = filter.search;
    if (search?.unread !== undefined) {
      conditions.push(Prisma.sql`t."unread" = ${search.unread}`);
    }
    if (search?.starred) conditions.push(Prisma.sql`t."starred" = true`);
    if (search?.important) conditions.push(Prisma.sql`t."important" = true`);
    if (search?.attachments) {
      conditions.push(Prisma.sql`t."hasAttachments" = true`);
    }
    const inMessage: Prisma.Sql[] = [];
    const words = search ? search.words.flatMap(searchWords) : [];
    if (words.length) {
      const query = words.map((word) => `${word}:*`).join(' & ');
      inMessage.push(
        Prisma.sql`m."search" @@ to_tsquery('simple'::regconfig, ${query})`,
      );
    }
    for (const value of search?.from ?? []) {
      inMessage.push(Prisma.sql`m."from" ILIKE ${likeTerm(value)}`);
    }
    for (const value of search?.to ?? []) {
      const term = likeTerm(value);
      inMessage.push(
        Prisma.sql`(m."to" ILIKE ${term} OR m."cc" ILIKE ${term} OR m."bcc" ILIKE ${term})`,
      );
    }
    for (const value of search?.subject ?? []) {
      inMessage.push(Prisma.sql`m."subject" ILIKE ${likeTerm(value)}`);
    }
    if (inMessage.length) {
      conditions.push(
        Prisma.sql`EXISTS (SELECT 1 FROM "MailboxMessage" m WHERE m."accountId" = t."accountId" AND m."threadId" = t."id" AND ${Prisma.join(inMessage, ' AND ')})`,
      );
    }
    if (filter.cursor) {
      const { date, accountId, id } = filter.cursor;
      conditions.push(
        Prisma.sql`(t."date", t."accountId", t."id") < (${new Date(date).toISOString().replace('Z', '')}::timestamp,${accountId}, ${id})`,
      );
    }
    return this.prisma.$queryRaw<MailboxThreadRow[]>`
      SELECT t."accountId", t."id", t."subject", t."from", t."fromEmail", t."to", t."snippet",
             t."date", t."unread", t."starred", t."important", t."hasAttachments",
             t."labelIds", t."live", t."messageCount"
      FROM "MailboxThread" t
      WHERE ${Prisma.join(conditions, ' AND ')}
      ORDER BY t."date" DESC, t."accountId" DESC, t."id" DESC
      LIMIT ${filter.limit}`;
  }

  /** Quantas conversas (e por ler) há em cada etiqueta de cada conta. */
  labelCounts(
    accountIds: string[],
  ): Promise<
    { accountId: string; label: string; total: number; unread: number }[]
  > {
    if (!accountIds.length) return Promise.resolve([]);
    return this.prisma.$queryRaw`
      SELECT t."accountId", l.label,
             count(*)::int AS total,
             (count(*) FILTER (WHERE t."unread"))::int AS unread
      FROM "MailboxThread" t, unnest(t."labelIds") AS l(label)
      WHERE t."accountId" IN (${Prisma.join(accountIds)})
        AND (t."live" OR l.label IN ('TRASH', 'SPAM'))
      GROUP BY t."accountId", l.label`;
  }

  /** Quantas conversas chegaram à entrada desde aquela hora. */
  inboxSince(accountIds: string[], since: Date): Promise<number> {
    return this.prisma.mailboxThread.count({
      where: {
        accountId: { in: accountIds },
        live: true,
        labelIds: { has: 'INBOX' },
        date: { gte: since },
      },
    });
  }
}
