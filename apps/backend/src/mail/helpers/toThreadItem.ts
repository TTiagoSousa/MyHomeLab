import { GmailThread } from '../gmail/mailbox.client';
import { MailThreadItem } from '../mail.types';
import { mailHeader } from './mailHeader';
import { parseAddress } from './parseAddress';
import { decodeEntities } from './decodeEntities';

/** Uma conversa (formato metadata) como linha da lista: o assunto da primeira, o resto da última. */
export function toThreadItem(
  accountId: string,
  thread: GmailThread,
): MailThreadItem {
  const messages = thread.messages ?? [];
  const first = messages[0];
  const last = messages[messages.length - 1];
  const labelIds = [
    ...new Set(messages.flatMap((message) => message.labelIds ?? [])),
  ];
  const sender = parseAddress(mailHeader(last?.payload?.headers, 'From'));
  const internal = Number(last?.internalDate);
  return {
    accountId,
    id: thread.id,
    subject: mailHeader(first?.payload?.headers, 'Subject'),
    from: sender.name,
    fromEmail: sender.email,
    to: mailHeader(last?.payload?.headers, 'To'),
    snippet: decodeEntities(last?.snippet ?? ''),
    date: new Date(Number.isFinite(internal) ? internal : 0).toISOString(),
    unread: labelIds.includes('UNREAD'),
    starred: labelIds.includes('STARRED'),
    important: labelIds.includes('IMPORTANT'),
    hasAttachments: messages.some(
      (message) => message.payload?.mimeType === 'multipart/mixed',
    ),
    labelIds,
    messageCount: messages.length,
  };
}
