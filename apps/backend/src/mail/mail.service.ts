import { Injectable } from '@nestjs/common';
import { modifyThread } from 'src/email-rule/google/gmail-api.client';
import { PrismaConnectedAccountRepository } from 'src/connected-account/repositories/prisma/prisma-connected-account-repository';
import {
  deleteLabel,
  getAttachment,
} from 'src/email-rule/google/gmail-message.client';
import {
  MailAccountLabels,
  MailAction,
  MailLabelCount,
  MailThread,
} from './mail.types';
import { MailAccount, gmailAccountsFor } from './helpers/gmailAccountsFor';
import { listMailLabels } from './helpers/listMailLabels';
import { MailThreadQuery, listMailThreads } from './helpers/listMailThreads';
import { getMailThread } from './helpers/getMailThread';
import {
  MAIL_ACTION_LABELS,
  modifyMailThreads,
} from './helpers/modifyMailThreads';
import { OutgoingMail, sendMail } from './helpers/sendMail';
import { mailOverview, mailTodayStart } from './helpers/mailOverview';
import { saveMailLabel } from './helpers/saveMailLabel';
import { mailUnread } from './helpers/mailUnread';
import { countMailLabels } from './helpers/countMailLabels';
import {
  listStoredThreads,
  storedCursor,
  storedThreadItem,
} from './helpers/listStoredThreads';
import { fromMailboxMessage } from './helpers/mailboxRows';
import { PrismaMailboxRepository } from './repositories/prisma/prisma-mailbox-repository';
import { MailboxSyncService } from './sync/mailbox-sync.service';

/** Quanto tempo se guardam as etiquetas lidas (os números mudam quando ele mexe). */
const LABELS_TTL_MS = 60_000;

/** Quanto tempo se guardam os números de cada etiqueta dele. */
const COUNTS_TTL_MS = 3 * 60_000;

/**
 * O Email: a caixa do Gmail (uma ou várias contas) lida e mexida no MyHomeLab. As contas
 * com a cópia na base pronta leem-se dela (a lista, as conversas, os números e a
 * pesquisa que a base sabe fazer); as outras perguntam ao Gmail. As ações vão sempre ao
 * Gmail e logo a seguir à base. As etiquetas (nomes e cores) guardam-se um minuto por
 * conta e os números de cada etiqueta dele três minutos (cada um custa um pedido);
 * qualquer mudança feita daqui apaga as cópias dessa conta.
 */
@Injectable()
export class MailService {
  private readonly labelsCache = new Map<
    string,
    { at: number; value: MailAccountLabels }
  >();

  private readonly countsCache = new Map<
    string,
    { at: number; value: MailLabelCount }
  >();

  constructor(
    private readonly accounts: PrismaConnectedAccountRepository,
    private readonly mailbox: PrismaMailboxRepository,
    private readonly sync: MailboxSyncService,
  ) {}

  private async stored(accounts: MailAccount[]) {
    return this.sync.readyAccounts(accounts.map((account) => account.id));
  }

  /** Os números de todas as etiquetas das contas copiadas, contados na base. */
  private async storedCounts(accountIds: string[]) {
    const counts = new Map<string, { total: number; unread: number }>();
    for (const row of await this.mailbox.labelCounts(accountIds)) {
      counts.set(`${row.accountId}:${row.label}`, row);
    }
    return counts;
  }

  /** Traz já as mudanças das contas copiadas (depois de uma ação feita daqui). */
  private async refresh(accounts: MailAccount[], accountIds: string[]) {
    const stored = await this.stored(accounts);
    await Promise.all(
      accounts
        .filter(
          (account) =>
            stored.has(account.id) && accountIds.includes(account.id),
        )
        .map((account) => this.sync.refresh(account)),
    );
  }

  /** O estado da cópia de cada conta (a mostrar enquanto a primeira não acaba). */
  async syncStatus(userId: string) {
    const accounts = await gmailAccountsFor(userId, this.accounts);
    const syncs = await this.mailbox.findSyncs(
      accounts.map((account) => account.id),
    );
    return accounts.map((account) => {
      const sync = syncs.find((item) => item.accountId === account.id);
      return {
        accountId: account.id,
        email: account.email,
        ready: sync?.ready ?? false,
        copied: sync?.copied ?? 0,
        total: sync?.total ?? 0,
        syncedAt: sync?.syncedAt?.toISOString() ?? null,
        error: sync?.error ?? null,
      };
    });
  }

  private forget(accountIds: string[]) {
    for (const id of accountIds) this.labelsCache.delete(id);
    for (const key of [...this.countsCache.keys()]) {
      if (accountIds.some((id) => key.startsWith(`${id}:`))) {
        this.countsCache.delete(key);
      }
    }
  }

  private cachedCount(accountId: string, labelId: string) {
    const cached = this.countsCache.get(`${accountId}:${labelId}`);
    return cached && Date.now() - cached.at <= COUNTS_TTL_MS
      ? cached.value
      : null;
  }

  /** As etiquetas da conta com os números que já se contaram (os outros ficam null). */
  private withCounts(item: MailAccountLabels): MailAccountLabels {
    return {
      ...item,
      labels: item.labels.map((label) => {
        if (label.type === 'system') return label;
        const count = this.cachedCount(item.accountId, label.id);
        return count
          ? {
              ...label,
              threadsTotal: count.threadsTotal,
              threadsUnread: count.threadsUnread,
            }
          : label;
      }),
    };
  }

  /** Os números de algumas etiquetas dele (as que aparecem): os guardados e os que faltam. */
  async labelCounts(
    userId: string,
    items: { accountId: string; id: string }[],
  ): Promise<MailLabelCount[]> {
    const accounts = await gmailAccountsFor(userId, this.accounts);
    const stored = await this.stored(accounts);
    const counts = await this.storedCounts([...stored]);
    const known: MailLabelCount[] = [];
    const missing = items.filter((item) => {
      if (stored.has(item.accountId)) {
        const count = counts.get(`${item.accountId}:${item.id}`);
        known.push({
          accountId: item.accountId,
          id: item.id,
          threadsTotal: count?.total ?? 0,
          threadsUnread: count?.unread ?? 0,
        });
        return false;
      }
      const cached = this.cachedCount(item.accountId, item.id);
      if (cached) known.push(cached);
      return !cached;
    });
    const fresh = await countMailLabels(accounts, missing);
    const now = Date.now();
    for (const count of fresh) {
      this.countsCache.set(`${count.accountId}:${count.id}`, {
        at: now,
        value: count,
      });
    }
    return [...known, ...fresh];
  }

  async labels(
    userId: string,
    accountId?: string,
  ): Promise<MailAccountLabels[]> {
    const accounts = await gmailAccountsFor(userId, this.accounts, accountId);
    const stored = await this.stored(accounts);
    const counts = await this.storedCounts([...stored]);
    const now = Date.now();
    const stale = accounts.filter((account) => {
      const cached = this.labelsCache.get(account.id);
      return !cached || now - cached.at > LABELS_TTL_MS;
    });
    const failed = new Map<string, MailAccountLabels>();
    for (const fresh of await listMailLabels(stale, stored)) {
      if (fresh.error) {
        this.labelsCache.delete(fresh.accountId);
        failed.set(fresh.accountId, fresh);
      } else {
        this.labelsCache.set(fresh.accountId, { at: now, value: fresh });
      }
    }
    return accounts.map((account) => {
      const failure = failed.get(account.id);
      if (failure) return failure;
      const cached = this.labelsCache.get(account.id)?.value;
      if (!cached) {
        return { accountId: account.id, email: account.email, labels: [] };
      }
      if (!stored.has(account.id)) return this.withCounts(cached);
      return {
        ...cached,
        labels: cached.labels.map((label) => {
          const count = counts.get(`${account.id}:${label.id}`);
          return {
            ...label,
            threadsTotal: count?.total ?? 0,
            threadsUnread: count?.unread ?? 0,
          };
        }),
      };
    });
  }

  /** Por ler na entrada (o número do menu): um pedido por conta, sem as etiquetas. */
  async unread(userId: string) {
    const accounts = await gmailAccountsFor(userId, this.accounts);
    const stored = await this.stored(accounts);
    const counts = await this.storedCounts([...stored]);
    const local = [...stored].reduce(
      (sum, id) => sum + (counts.get(`${id}:INBOX`)?.unread ?? 0),
      0,
    );
    const remote = await mailUnread(
      accounts.filter((account) => !stored.has(account.id)),
    );
    return { unread: local + remote, accounts: accounts.length };
  }

  async overview(userId: string, accountId?: string) {
    const accounts = await gmailAccountsFor(userId, this.accounts, accountId);
    const stored = await this.stored(accounts);
    const storedToday = stored.size
      ? await this.mailbox.inboxSince([...stored], mailTodayStart())
      : 0;
    return mailOverview(
      accounts.filter((account) => !stored.has(account.id)),
      await this.labels(userId, accountId),
      storedToday,
    );
  }

  async threads(
    userId: string,
    query: MailThreadQuery & { accountId?: string },
  ) {
    const accounts = await gmailAccountsFor(
      userId,
      this.accounts,
      query.accountId,
    );
    const stored = await this.stored(accounts);
    if (
      accounts.length &&
      accounts.every((account) => stored.has(account.id)) &&
      storedCursor.is(query.cursor)
    ) {
      if (query.labelName || /\blabel:/i.test(query.q ?? '')) {
        await this.labels(userId, query.accountId);
      }
      const page = await listStoredThreads(
        this.mailbox,
        accounts,
        query,
        (name) => this.labelIdsByName(accounts, name),
      );
      if (page) return page;
    }
    return listMailThreads(accounts, query, async (accountId, ids) => {
      const rows = await this.mailbox.threadsByIds(accountId, ids);
      return new Map(rows.map((row) => [row.id, storedThreadItem(row)]));
    });
  }

  /** O id da etiqueta dele com aquele nome em cada conta (das etiquetas já lidas). */
  private labelIdsByName(accounts: MailAccount[], name: string) {
    const wanted = name.toLowerCase();
    const ids = new Map<string, string>();
    for (const account of accounts) {
      const label = this.labelsCache
        .get(account.id)
        ?.value.labels.find((item) => item.name.toLowerCase() === wanted);
      if (label) ids.set(account.id, label.id);
    }
    return ids;
  }

  async thread(
    userId: string,
    accountId: string,
    threadId: string,
    markRead: boolean,
  ) {
    const [account] = await gmailAccountsFor(userId, this.accounts, accountId);
    const stored = (await this.stored([account])).has(account.id)
      ? await this.storedThread(account, threadId, markRead)
      : null;
    const thread = stored ?? (await getMailThread(account, threadId, markRead));
    if (markRead) this.forget([accountId]);
    return thread;
  }

  /** A conversa lida da base; null se ainda lá não estiver (acabada de chegar). */
  private async storedThread(
    account: MailAccount,
    threadId: string,
    markRead: boolean,
  ): Promise<MailThread | null> {
    const rows = await this.mailbox.threadMessages(account.id, threadId);
    if (!rows.length) return null;
    const messages = rows.map(fromMailboxMessage);
    if (markRead && messages.some((message) => message.unread)) {
      await modifyThread(await account.token(), threadId, {
        removeLabelIds: ['UNREAD'],
      });
      await this.mailbox.relabelThreads(account.id, [threadId], {
        remove: ['UNREAD'],
      });
      for (const message of messages) {
        message.unread = false;
        message.labelIds = message.labelIds.filter((id) => id !== 'UNREAD');
      }
    }
    return {
      accountId: account.id,
      email: account.email,
      id: threadId,
      subject: messages[0]?.subject ?? '',
      labelIds: [...new Set(messages.flatMap((message) => message.labelIds))],
      messages,
    };
  }

  async attachment(
    userId: string,
    accountId: string,
    messageId: string,
    attachmentId: string,
  ): Promise<Buffer> {
    const [account] = await gmailAccountsFor(userId, this.accounts, accountId);
    return getAttachment(await account.token(), messageId, attachmentId);
  }

  async modify(
    userId: string,
    threads: { accountId: string; threadId: string }[],
    action: MailAction,
    labels: { add?: string[]; remove?: string[] },
  ) {
    const accounts = await gmailAccountsFor(userId, this.accounts);
    const { done, ...result } = await modifyMailThreads(
      accounts,
      threads,
      action,
      labels,
    );
    const stored = await this.stored(accounts);
    const change =
      action === 'labels'
        ? { add: labels.add, remove: labels.remove }
        : {
            add: MAIL_ACTION_LABELS[action]?.addLabelIds,
            remove: MAIL_ACTION_LABELS[action]?.removeLabelIds,
          };
    for (const accountId of new Set(done.map((item) => item.accountId))) {
      if (!stored.has(accountId)) continue;
      await this.mailbox.relabelThreads(
        accountId,
        done
          .filter((item) => item.accountId === accountId)
          .map((item) => item.threadId),
        change,
      );
    }
    const touched = threads.map((thread) => thread.accountId);
    await this.refresh(accounts, touched);
    this.forget(touched);
    return result;
  }

  async send(userId: string, accountId: string, mail: OutgoingMail) {
    const [account] = await gmailAccountsFor(userId, this.accounts, accountId);
    const sent = await sendMail(account, mail);
    await this.refresh([account], [accountId]);
    this.forget([accountId]);
    return sent;
  }

  async saveLabel(
    userId: string,
    accountId: string,
    changes: { name?: string; color?: string | null },
    labelId?: string,
  ) {
    const [account] = await gmailAccountsFor(userId, this.accounts, accountId);
    const label = await saveMailLabel(account, changes, labelId);
    this.forget([accountId]);
    return label;
  }

  /** Apaga a etiqueta no Gmail; os emails ficam, só perdem a etiqueta. */
  async deleteLabel(userId: string, accountId: string, labelId: string) {
    const [account] = await gmailAccountsFor(userId, this.accounts, accountId);
    await deleteLabel(await account.token(), labelId);
    await this.mailbox.dropLabel(accountId, labelId);
    this.forget([accountId]);
  }
}
