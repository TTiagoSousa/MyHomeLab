import { GmailThreadMessage } from '../gmail/mailbox.client';
import { MailAttachment, MailMessage } from '../mail.types';
import { parseAddress } from './parseAddress';
import { parseMailMessage } from './parseMailMessage';

/** Uma mensagem como fica na base (a tabela MailboxMessage, sem a coluna da pesquisa). */
export interface MailboxMessageRow {
  accountId: string;
  id: string;
  threadId: string;
  labelIds: string[];
  date: Date;
  from: string;
  to: string;
  cc: string;
  bcc: string;
  replyTo: string;
  subject: string;
  messageId: string;
  references: string;
  snippet: string;
  text: string;
  html: string | null;
  attachments: MailAttachment[];
}

/** Uma conversa como fica na base (a tabela MailboxThread). */
export interface MailboxThreadRow {
  accountId: string;
  id: string;
  subject: string;
  from: string;
  fromEmail: string;
  to: string;
  snippet: string;
  date: Date;
  unread: boolean;
  starred: boolean;
  important: boolean;
  hasAttachments: boolean;
  labelIds: string[];
  live: boolean;
  messageCount: number;
}

/** O que a conversa precisa de cada mensagem (sem o texto nem o HTML). */
export type MailboxThreadSource = Pick<
  MailboxMessageRow,
  | 'id'
  | 'labelIds'
  | 'date'
  | 'from'
  | 'to'
  | 'subject'
  | 'snippet'
  | 'attachments'
>;

/** O Postgres recusa o carácter nulo em texto (aparece em emails mal formados). */
const clean = (value: string) => value.split(String.fromCharCode(0)).join('');

export function toMailboxMessage(
  accountId: string,
  message: GmailThreadMessage,
): MailboxMessageRow {
  const parsed = parseMailMessage(message);
  return {
    accountId,
    id: message.id,
    threadId: message.threadId,
    labelIds: parsed.labelIds,
    date: new Date(parsed.date),
    from: clean(parsed.from),
    to: clean(parsed.to),
    cc: clean(parsed.cc),
    bcc: clean(parsed.bcc),
    replyTo: clean(parsed.replyTo),
    subject: clean(parsed.subject),
    messageId: clean(parsed.messageId),
    references: clean(parsed.references),
    snippet: clean(parsed.snippet),
    text: clean(parsed.text),
    html: parsed.html === null ? null : clean(parsed.html),
    attachments: parsed.attachments.map((item) => ({
      ...item,
      filename: clean(item.filename),
    })),
  };
}

/** Uma mensagem guardada como o Email a mostra (a mesma forma que vinha do Gmail). */
export function fromMailboxMessage(row: MailboxMessageRow): MailMessage {
  return {
    id: row.id,
    from: row.from,
    to: row.to,
    cc: row.cc,
    bcc: row.bcc,
    replyTo: row.replyTo,
    subject: row.subject,
    date: row.date.toISOString(),
    messageId: row.messageId,
    references: row.references,
    snippet: row.snippet,
    text: row.text,
    html: row.html,
    unread: row.labelIds.includes('UNREAD'),
    labelIds: row.labelIds,
    attachments: row.attachments,
  };
}

const HIDDEN = ['TRASH', 'SPAM'];

/**
 * A linha da lista a partir das mensagens da conversa: o assunto da primeira, o
 * remetente, o excerto e a data da última. As mensagens no lixo ou no spam só contam
 * para as pastas TRASH/SPAM (como no Gmail, uma conversa com uma mensagem no lixo
 * continua na entrada pelas outras). Null quando já não há mensagens.
 */
export function buildMailboxThread(
  accountId: string,
  threadId: string,
  messages: MailboxThreadSource[],
): MailboxThreadRow | null {
  if (!messages.length) return null;
  const ordered = [...messages].sort(
    (left, right) => left.date.getTime() - right.date.getTime(),
  );
  const visible = ordered.filter(
    (message) => !message.labelIds.some((id) => HIDDEN.includes(id)),
  );
  const shown = visible.length ? visible : ordered;
  const first = shown[0];
  const last = shown[shown.length - 1];
  const labels = new Set(shown.flatMap((message) => message.labelIds));
  for (const hidden of HIDDEN) {
    if (ordered.some((message) => message.labelIds.includes(hidden))) {
      labels.add(hidden);
    }
  }
  const sender = parseAddress(last.from);
  return {
    accountId,
    id: threadId,
    subject: first.subject,
    from: sender.name,
    fromEmail: sender.email,
    to: last.to,
    snippet: last.snippet,
    date: last.date,
    unread: shown.some((message) => message.labelIds.includes('UNREAD')),
    starred: labels.has('STARRED'),
    important: labels.has('IMPORTANT'),
    hasAttachments: shown.some((message) => message.attachments.length > 0),
    labelIds: [...labels],
    live: visible.length > 0,
    messageCount: shown.length,
  };
}
