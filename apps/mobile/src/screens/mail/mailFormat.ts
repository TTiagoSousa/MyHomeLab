import i18n, { dateLocale } from '../../i18n';
import type { MailAccountLabels, MailAttachment, MailMessage, MailThread, OutgoingMail } from '../../api/mail';

export type ComposeMode = 'new' | 'reply' | 'replyAll' | 'forward';

export interface ComposeDraft extends OutgoingMail {
  mode: ComposeMode;
}

export const SYSTEM_FOLDERS = ['INBOX', 'STARRED', 'IMPORTANT', 'SENT', 'DRAFT', 'ALL', 'SPAM', 'TRASH'] as const;

export const parseAddress = (value: string) => {
  const match = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(value);
  if (match) return { name: match[1].trim() || match[2].trim(), email: match[2].trim() };
  return { name: value.trim(), email: value.trim() };
};

export const splitAddresses = (value: string) => {
  const parts: string[] = [];
  let current = '';
  let quoted = false;
  for (const char of value) {
    if (char === '"') quoted = !quoted;
    if ((char === ',' || char === ';') && !quoted) {
      parts.push(current);
      current = '';
    } else current += char;
  }
  parts.push(current);
  return parts.map((part) => part.trim()).filter(Boolean);
};

export const isEmailAddress = (value: string) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(parseAddress(value).email);

const sameDay = (left: Date, right: Date) => left.toDateString() === right.toDateString();

export const listDate = (iso: string) => {
  const date = new Date(iso);
  const now = new Date();
  if (sameDay(date, now)) return date.toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, yesterday)) return i18n.t('mail.yesterday');
  if (date.getFullYear() === now.getFullYear()) return date.toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' });
  return date.toLocaleDateString(dateLocale(), { day: '2-digit', month: '2-digit', year: '2-digit' });
};

export const fullDate = (iso: string) =>
  new Date(iso).toLocaleString(dateLocale(), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

export const initialsOf = (name: string) => {
  const words = name.replace(/["'<>@].*$/, '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  return (words.length > 1 ? words[0][0] + words[words.length - 1][0] : words[0].slice(0, 2)).toUpperCase();
};

export const formatSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

const decodeEntities = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const value = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(value) ? String.fromCodePoint(value) : whole;
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });

export const htmlToText = (html: string) =>
  decodeEntities(
    html
      .replace(/<(style|script|head|title)[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<a\s[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, label: string) => {
        const text = label.replace(/<[^>]+>/g, '').trim();
        return !text || text === href || href.startsWith('mailto:') ? text || href : `${text} (${href})`;
      })
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<li[^>]*>/gi, '\n• ')
      .replace(/<\/(p|div|tr|h[1-6]|li|table|blockquote)>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

export const bodyOf = (message: MailMessage) => message.text.trim() || (message.html ? htmlToText(message.html) : '') || message.snippet;

const withPrefix = (subject: string, prefix: string) =>
  new RegExp(`^${prefix}:`, 'i').test(subject.trim()) ? subject : `${prefix}: ${subject}`;

const quoted = (message: MailMessage) =>
  `\n\n${i18n.t('mail.compose.quoteHeader', { date: fullDate(message.date), from: message.from })}\n${bodyOf(message)
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n')}`;

const own = (address: string, mine: string) => parseAddress(address).email.toLowerCase() === mine.toLowerCase();

export const emptyDraft = (accountId: string): ComposeDraft => ({
  mode: 'new',
  accountId,
  to: [],
  cc: [],
  bcc: [],
  subject: '',
  text: '',
  forwardAttachments: [],
});

export const replyDraft = (thread: MailThread, message: MailMessage, all: boolean): ComposeDraft => {
  const sentByMe = own(message.from, thread.email);
  const primary = sentByMe ? splitAddresses(message.to) : [message.replyTo || message.from];
  const others = all
    ? [...(sentByMe ? [] : splitAddresses(message.to)), ...splitAddresses(message.cc)].filter(
        (address) => !own(address, thread.email) && !primary.some((known) => own(known, parseAddress(address).email)),
      )
    : [];
  return {
    mode: all ? 'replyAll' : 'reply',
    accountId: thread.accountId,
    to: primary,
    cc: others,
    bcc: [],
    subject: withPrefix(message.subject || thread.subject, 'Re'),
    text: quoted(message),
    replyToMessageId: message.id,
    forwardAttachments: [],
  };
};

export const forwardDraft = (thread: MailThread, message: MailMessage): ComposeDraft => ({
  mode: 'forward',
  accountId: thread.accountId,
  to: [],
  cc: [],
  bcc: [],
  subject: withPrefix(message.subject || thread.subject, 'Fwd'),
  text: [
    '',
    '',
    i18n.t('mail.compose.forwardHeader'),
    i18n.t('mail.compose.forwardFrom', { value: message.from }),
    i18n.t('mail.compose.forwardDate', { value: fullDate(message.date) }),
    i18n.t('mail.compose.forwardSubject', { value: message.subject }),
    i18n.t('mail.compose.forwardTo', { value: message.to }),
    '',
    bodyOf(message),
  ].join('\n'),
  forwardMessageId: message.id,
  forwardAttachments: message.attachments,
});

export const isPreviewable = (attachment: MailAttachment) =>
  /^(image\/|application\/pdf|text\/)/.test(attachment.mimeType);

export const ACCOUNT_TONES = ['#6B93FF', '#4CC38A', '#E0A43C', '#F27474', '#B28DFF'];

export const accountTone = (accounts: MailAccountLabels[], accountId: string) => {
  const index = accounts.findIndex((account) => account.accountId === accountId);
  return ACCOUNT_TONES[(index < 0 ? 0 : index) % ACCOUNT_TONES.length];
};

export const accountEmail = (accounts: MailAccountLabels[], accountId: string) =>
  accounts.find((account) => account.accountId === accountId)?.email ?? '';

export interface LabelNode {
  key: string;
  id: string | null;
  name: string;
  depth: number;
  color: string | null;
  unread: number;
  parents: string[];
  hasChildren: boolean;
}

export const accountNodeKey = (accountId: string) => `account:${accountId}`;

export const labelTree = (account: MailAccountLabels, depthOffset = 0): LabelNode[] => {
  const byKey = new Map<string, LabelNode>();
  const base = accountNodeKey(account.accountId);
  account.labels
    .filter((label) => label.type === 'user')
    .sort((left, right) => left.name.localeCompare(right.name, dateLocale()))
    .forEach((label) => {
      const parts = label.name.split('/').filter(Boolean);
      parts.forEach((segment, index) => {
        const key = `${base}/${parts.slice(0, index + 1).join('/').toLowerCase()}`;
        const parents = [
          ...(depthOffset ? [base] : []),
          ...parts.slice(0, index).map((_, position) => `${base}/${parts.slice(0, position + 1).join('/').toLowerCase()}`),
        ];
        const known = byKey.get(key);
        const node: LabelNode = known ?? {
          key,
          id: null,
          name: segment,
          depth: index + depthOffset,
          color: null,
          unread: 0,
          parents,
          hasChildren: false,
        };
        if (index === parts.length - 1) {
          node.id = label.id;
          node.color = label.color;
          node.unread = label.threadsUnread ?? 0;
        } else node.hasChildren = true;
        byKey.set(key, node);
      });
    });
  return [...byKey.values()].sort((left, right) => {
    const leftParts = left.key.split('/');
    const rightParts = right.key.split('/');
    for (let index = 0; index < Math.min(leftParts.length, rightParts.length); index += 1) {
      const order = leftParts[index].localeCompare(rightParts[index], dateLocale());
      if (order) return order;
    }
    return leftParts.length - rightParts.length;
  });
};

export const accountUnreadInLabels = (account: MailAccountLabels) =>
  account.labels.filter((label) => label.type === 'user').reduce((sum, label) => sum + (label.threadsUnread ?? 0), 0);

export const systemUnread = (accounts: MailAccountLabels[], accountId: string, labelId: string) =>
  accounts
    .filter((account) => !accountId || account.accountId === accountId)
    .reduce((sum, account) => sum + (account.labels.find((label) => label.id === labelId)?.threadsUnread ?? 0), 0);
