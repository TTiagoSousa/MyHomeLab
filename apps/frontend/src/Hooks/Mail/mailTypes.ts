export interface MailLabel {
  id: string;
  name: string;
  type: 'system' | 'user';
  color: string | null;
  textColor: string | null;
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
  labels: { accountId: string; id: string; name: string; color: string | null; unread: number }[];
}

export type MailAction = 'archive' | 'inbox' | 'read' | 'unread' | 'star' | 'unstar' | 'trash' | 'untrash' | 'spam' | 'notSpam' | 'labels';

export interface MailFilter {
  accountId: string;
  labelId: string;
  labelName: string;
  q: string;
}

export type ComposeMode = 'new' | 'reply' | 'replyAll' | 'forward';

export interface ComposeDraft {
  mode: ComposeMode;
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

export const MAIL_LABEL_COLORS = ['#fb4c2f', '#ffad47', '#fad165', '#16a766', '#43d692', '#4a86e8', '#a479e2', '#f691b3'];

export const MAIL_CHANGED = 'mail:changed';
