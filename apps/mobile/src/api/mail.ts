import { request, requestBytes, requestForm } from './client';

export interface MailLabel {
  id: string;
  name: string;
  type: 'system' | 'user';
  color: string | null;
  textColor: string | null;
  threadsTotal: number | null;
  threadsUnread: number | null;
}

export interface MailAccountLabels {
  accountId: string;
  email: string;
  labels: MailLabel[];
  error?: string;
}

export interface MailThreadItem {
  accountId: string;
  id: string;
  subject: string;
  from: string;
  fromEmail: string;
  to: string;
  snippet: string;
  date: string;
  unread: boolean;
  starred: boolean;
  important: boolean;
  hasAttachments: boolean;
  labelIds: string[];
  messageCount: number;
}

export interface MailThreadPage {
  items: MailThreadItem[];
  cursor: string | null;
  errors: { accountId: string; message: string }[];
}

export interface MailAttachment {
  attachmentId: string;
  filename: string;
  mimeType: string;
  size: number;
}

export interface MailMessage {
  id: string;
  from: string;
  to: string;
  cc: string;
  bcc: string;
  replyTo: string;
  subject: string;
  date: string;
  messageId: string;
  references: string;
  snippet: string;
  text: string;
  html: string | null;
  unread: boolean;
  labelIds: string[];
  attachments: MailAttachment[];
}

export interface MailThread {
  accountId: string;
  email: string;
  id: string;
  subject: string;
  labelIds: string[];
  messages: MailMessage[];
}

export type MailAction = 'archive' | 'inbox' | 'read' | 'unread' | 'star' | 'unstar' | 'trash' | 'untrash' | 'labels';

export interface MailThreadRef {
  accountId: string;
  threadId: string;
}

export interface MailFilter {
  accountId: string;
  labelId: string;
  labelName: string;
  q: string;
}

export interface OutgoingFile {
  uri: string;
  name: string;
  mimeType: string;
  size: number;
}

export interface OutgoingMail {
  accountId: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  text: string;
  replyToMessageId?: string;
  forwardMessageId?: string;
  forwardAttachments: MailAttachment[];
}

const query = (params: Record<string, string | undefined>) => {
  const parts = Object.entries(params)
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`);
  return parts.length ? `?${parts.join('&')}` : '';
};

export const mailLabels = () => request<MailAccountLabels[]>('GET', '/mail/labels');

export const mailThreads = (filter: MailFilter, cursor: string | null) =>
  request<MailThreadPage>(
    'GET',
    `/mail/threads${query({
      accountId: filter.accountId || undefined,
      labelName: filter.labelName || undefined,
      labelId: filter.labelName ? undefined : filter.labelId || 'INBOX',
      q: filter.q || undefined,
      cursor: cursor ?? undefined,
    })}`,
  );

export const mailThread = (accountId: string, threadId: string) =>
  request<MailThread>('GET', `/mail/${encodeURIComponent(accountId)}/threads/${encodeURIComponent(threadId)}`);

export const modifyMail = (threads: MailThreadRef[], action: MailAction, add: string[] = [], remove: string[] = []) =>
  request<{ failed: unknown[] }>('POST', '/mail/modify', {
    threads,
    action,
    ...(add.length ? { addLabelIds: add } : {}),
    ...(remove.length ? { removeLabelIds: remove } : {}),
  });

export const mailAttachment = (accountId: string, messageId: string, attachment: MailAttachment) =>
  requestBytes(
    `/mail/${encodeURIComponent(accountId)}/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(
      attachment.attachmentId,
    )}${query({ filename: attachment.filename, mimeType: attachment.mimeType })}`,
  );

export const sendMail = (mail: OutgoingMail, files: OutgoingFile[]) => {
  const form = new FormData();
  form.append('to', mail.to.join(', '));
  if (mail.cc.length) form.append('cc', mail.cc.join(', '));
  if (mail.bcc.length) form.append('bcc', mail.bcc.join(', '));
  form.append('subject', mail.subject);
  form.append('text', mail.text);
  if (mail.replyToMessageId) form.append('replyToMessageId', mail.replyToMessageId);
  if (mail.forwardMessageId) {
    form.append('forwardMessageId', mail.forwardMessageId);
    form.append('forwardAttachments', mail.forwardAttachments.length ? 'true' : 'false');
  }
  files.forEach((file) => form.append('files', { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob));
  return requestForm<unknown>(`/mail/${encodeURIComponent(mail.accountId)}/send`, form);
};
