/** O Email: a caixa do Gmail lida e mexida a partir do MyHomeLab (uma ou várias contas). */

export interface MailLabel {
  id: string;
  name: string;
  /** "system" (INBOX, SENT…) ou "user" (as dele). */
  type: 'system' | 'user';
  color: string | null;
  textColor: string | null;
  /** null: ainda não contado (as etiquetas dele contam-se à parte, quando aparecem). */
  threadsTotal: number | null;
  threadsUnread: number | null;
}

export interface MailLabelCount {
  accountId: string;
  id: string;
  threadsTotal: number;
  threadsUnread: number;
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
  /** Quem escreveu a última mensagem (o nome, ou o endereço se não houver nome). */
  from: string;
  fromEmail: string;
  to: string;
  snippet: string;
  /** A última mensagem, em ISO. */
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
  /** Para a página seguinte (null: não há mais). */
  cursor: string | null;
  /** As contas que falharam nesta página (as outras vêm na mesma). */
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

export interface MailOverview {
  unread: number;
  today: number;
  starred: number;
  labels: {
    accountId: string;
    id: string;
    name: string;
    color: string | null;
    unread: number;
  }[];
}

export const MAIL_ACTIONS = [
  'archive',
  'inbox',
  'read',
  'unread',
  'star',
  'unstar',
  'trash',
  'untrash',
  'spam',
  'notSpam',
  'labels',
] as const;

export type MailAction = (typeof MAIL_ACTIONS)[number];
