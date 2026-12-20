import { BadRequestException } from '@nestjs/common';
import { modifyThread } from 'src/email-rule/google/gmail-api.client';
import {
  trashThread,
  untrashThread,
} from 'src/email-rule/google/gmail-message.client';
import { mapWithLimit } from 'src/utils/concurrency/mapWithLimit';
import { MailAction } from '../mail.types';
import { MailAccount } from './gmailAccountsFor';

/** O que cada ação muda nas etiquetas (o lixo e o spam também, para a cópia na base). */
export const MAIL_ACTION_LABELS: Partial<
  Record<MailAction, { addLabelIds?: string[]; removeLabelIds?: string[] }>
> = {
  archive: { removeLabelIds: ['INBOX'] },
  inbox: { addLabelIds: ['INBOX'] },
  read: { removeLabelIds: ['UNREAD'] },
  unread: { addLabelIds: ['UNREAD'] },
  star: { addLabelIds: ['STARRED'] },
  unstar: { removeLabelIds: ['STARRED'] },
  spam: { addLabelIds: ['SPAM'], removeLabelIds: ['INBOX'] },
  notSpam: { addLabelIds: ['INBOX'], removeLabelIds: ['SPAM'] },
  trash: { addLabelIds: ['TRASH'] },
  untrash: { removeLabelIds: ['TRASH'] },
};

/**
 * Faz a ação nas conversas escolhidas (podem ser de contas diferentes). O lixo é o do
 * Gmail (30 dias), nunca apagar de vez. Devolve quantas mudaram e as que falharam.
 */
export async function modifyMailThreads(
  accounts: MailAccount[],
  threads: { accountId: string; threadId: string }[],
  action: MailAction,
  labels: { add?: string[]; remove?: string[] } = {},
): Promise<{
  changed: number;
  failed: { threadId: string; message: string }[];
  done: { accountId: string; threadId: string }[];
}> {
  if (action === 'labels' && !labels.add?.length && !labels.remove?.length) {
    throw new BadRequestException('Escolhe as etiquetas a pôr ou a tirar.');
  }
  const byId = new Map(accounts.map((account) => [account.id, account]));
  const failed: { threadId: string; message: string }[] = [];
  const done: { accountId: string; threadId: string }[] = [];
  await mapWithLimit(threads, 5, async ({ accountId, threadId }) => {
    const account = byId.get(accountId);
    if (!account) {
      failed.push({ threadId, message: 'Conta de email não encontrada' });
      return;
    }
    try {
      const token = await account.token();
      if (action === 'trash') await trashThread(token, threadId);
      else if (action === 'untrash') await untrashThread(token, threadId);
      else {
        await modifyThread(
          token,
          threadId,
          action === 'labels'
            ? { addLabelIds: labels.add, removeLabelIds: labels.remove }
            : (MAIL_ACTION_LABELS[action] ?? {}),
        );
      }
      done.push({ accountId, threadId });
    } catch (error) {
      failed.push({
        threadId,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  });
  return { changed: done.length, failed, done };
}
