import { Injectable } from '@nestjs/common';
import { PrismaConnectedAccountRepository } from 'src/connected-account/repositories/prisma/prisma-connected-account-repository';
import {
  deleteLabel,
  getAttachment,
} from 'src/email-rule/google/gmail-message.client';
import { MailAccountLabels, MailAction, MailLabelCount } from './mail.types';
import { gmailAccountsFor } from './helpers/gmailAccountsFor';
import { listMailLabels } from './helpers/listMailLabels';
import { MailThreadQuery, listMailThreads } from './helpers/listMailThreads';
import { getMailThread } from './helpers/getMailThread';
import { modifyMailThreads } from './helpers/modifyMailThreads';
import { OutgoingMail, sendMail } from './helpers/sendMail';
import { mailOverview } from './helpers/mailOverview';
import { saveMailLabel } from './helpers/saveMailLabel';
import { mailUnread } from './helpers/mailUnread';
import { countMailLabels } from './helpers/countMailLabels';

/** Quanto tempo se guardam as etiquetas lidas (os números mudam quando ele mexe). */
const LABELS_TTL_MS = 60_000;

/** Quanto tempo se guardam os números de cada etiqueta dele. */
const COUNTS_TTL_MS = 3 * 60_000;

/**
 * O Email: a caixa do Gmail (uma ou várias contas) lida e mexida no MyHomeLab. As
 * etiquetas guardam-se um minuto por conta e os números de cada etiqueta dele três
 * minutos (cada um custa um pedido); qualquer mudança feita daqui apaga as cópias dessa
 * conta.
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

  constructor(private readonly accounts: PrismaConnectedAccountRepository) {}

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
    const known: MailLabelCount[] = [];
    const missing = items.filter((item) => {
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
    const now = Date.now();
    const stale = accounts.filter((account) => {
      const cached = this.labelsCache.get(account.id);
      return !cached || now - cached.at > LABELS_TTL_MS;
    });
    const failed = new Map<string, MailAccountLabels>();
    for (const fresh of await listMailLabels(stale)) {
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
      return cached
        ? this.withCounts(cached)
        : { accountId: account.id, email: account.email, labels: [] };
    });
  }

  /** Por ler na entrada (o número do menu): um pedido por conta, sem as etiquetas. */
  async unread(userId: string) {
    const accounts = await gmailAccountsFor(userId, this.accounts);
    return { unread: await mailUnread(accounts), accounts: accounts.length };
  }

  async overview(userId: string, accountId?: string) {
    const accounts = await gmailAccountsFor(userId, this.accounts, accountId);
    return mailOverview(accounts, await this.labels(userId, accountId));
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
    return listMailThreads(accounts, query);
  }

  async thread(
    userId: string,
    accountId: string,
    threadId: string,
    markRead: boolean,
  ) {
    const [account] = await gmailAccountsFor(userId, this.accounts, accountId);
    const thread = await getMailThread(account, threadId, markRead);
    if (markRead) this.forget([accountId]);
    return thread;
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
    const result = await modifyMailThreads(accounts, threads, action, labels);
    this.forget(threads.map((thread) => thread.accountId));
    return result;
  }

  async send(userId: string, accountId: string, mail: OutgoingMail) {
    const [account] = await gmailAccountsFor(userId, this.accounts, accountId);
    const sent = await sendMail(account, mail);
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
    this.forget([accountId]);
  }
}
