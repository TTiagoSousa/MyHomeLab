import { modifyThread } from 'src/email-rule/google/gmail-api.client';
import { getThread } from '../gmail/mailbox.client';
import { MailThread } from '../mail.types';
import { MailAccount } from './gmailAccountsFor';
import { parseMailMessage } from './parseMailMessage';

/** A conversa inteira; ao abrir (markRead) fica lida no Gmail, como lá. */
export async function getMailThread(
  account: MailAccount,
  threadId: string,
  markRead: boolean,
): Promise<MailThread> {
  const token = await account.token();
  const thread = await getThread(token, threadId, 'full');
  const messages = (thread.messages ?? []).map(parseMailMessage);
  if (markRead && messages.some((message) => message.unread)) {
    await modifyThread(token, threadId, { removeLabelIds: ['UNREAD'] });
    for (const message of messages) {
      message.unread = false;
      message.labelIds = message.labelIds.filter((id) => id !== 'UNREAD');
    }
  }
  return {
    accountId: account.id,
    email: account.email,
    id: thread.id,
    subject: messages[0]?.subject ?? '',
    labelIds: [...new Set(messages.flatMap((message) => message.labelIds))],
    messages,
  };
}
