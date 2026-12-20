import {
  MAIL_BATCH_SIZE,
  batchGetMessages,
  listMailHistory,
} from '../../gmail/mailbox-sync.client';
import { MailAccount } from '../../helpers/gmailAccountsFor';
import { toMailboxMessage } from '../../helpers/mailboxRows';
import { PrismaMailboxRepository } from '../../repositories/prisma/prisma-mailbox-repository';

/**
 * Traz as mudanças do Gmail desde o último historyId: as mensagens novas vêm inteiras,
 * as apagadas saem, as que mudaram de etiquetas ficam com as etiquetas novas (e as que
 * não estavam na base vêm inteiras). No fim refaz as conversas tocadas e guarda o
 * historyId novo.
 */
export async function applyMailHistory(
  account: MailAccount,
  mailbox: PrismaMailboxRepository,
): Promise<void> {
  const sync = await mailbox.findSync(account.id);
  if (!sync?.historyId) return;
  const token = await account.token();
  const changes = await listMailHistory(token, sync.historyId);
  const touched = new Set<string>();

  for (const id of await mailbox.deleteMessages(account.id, changes.deleted)) {
    touched.add(id);
  }

  const known = new Map<string, string[]>();
  const refetch = new Set(changes.added);
  for (const [id, labelIds] of changes.relabeled) {
    if (labelIds) known.set(id, labelIds);
    else refetch.add(id);
  }
  const relabeled = await mailbox.setLabels(account.id, known);
  relabeled.threadIds.forEach((id) => touched.add(id));
  relabeled.unknown.forEach((id) => refetch.add(id));

  const ids = [...refetch];
  for (let start = 0; start < ids.length; start += MAIL_BATCH_SIZE) {
    const { messages, missing } = await batchGetMessages(
      await account.token(),
      ids.slice(start, start + MAIL_BATCH_SIZE),
    );
    const saved = await mailbox.saveMessages(
      account.id,
      messages.map((message) => toMailboxMessage(account.id, message)),
    );
    saved.forEach((id) => touched.add(id));
    for (const id of await mailbox.deleteMessages(account.id, missing)) {
      touched.add(id);
    }
  }

  await mailbox.rebuildThreads(account.id, [...touched]);
  await mailbox.saveSync(account.id, {
    historyId: changes.historyId,
    syncedAt: new Date(),
    error: null,
  });
}
