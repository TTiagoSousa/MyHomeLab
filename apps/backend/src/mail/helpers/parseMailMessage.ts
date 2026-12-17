import { decodeBase64Url } from 'src/email-rule/google/gmail-message.client';
import { GmailPart, GmailThreadMessage } from '../gmail/mailbox.client';
import { MailMessage } from '../mail.types';
import { decodeEntities } from './decodeEntities';
import { mailHeader } from './mailHeader';

function walk(part: GmailPart | undefined, visit: (part: GmailPart) => void) {
  if (!part) return;
  visit(part);
  for (const child of part.parts ?? []) walk(child, visit);
}

/** Uma mensagem (formato full) já decodificada: o texto, o HTML (se houver) e os anexos. */
export function parseMailMessage(message: GmailThreadMessage): MailMessage {
  const headers = message.payload?.headers;
  const plain: string[] = [];
  const html: string[] = [];
  const attachments: MailMessage['attachments'] = [];
  walk(message.payload, (part) => {
    if (part.filename && part.body?.attachmentId) {
      attachments.push({
        attachmentId: part.body.attachmentId,
        filename: part.filename,
        mimeType: part.mimeType ?? 'application/octet-stream',
        size: part.body.size ?? 0,
      });
      return;
    }
    if (!part.body?.data) return;
    const text = decodeBase64Url(part.body.data).toString('utf8');
    if (part.mimeType === 'text/plain') plain.push(text);
    else if (part.mimeType === 'text/html') html.push(text);
  });
  const internal = Number(message.internalDate);
  const labelIds = message.labelIds ?? [];
  return {
    id: message.id,
    from: mailHeader(headers, 'From'),
    to: mailHeader(headers, 'To'),
    cc: mailHeader(headers, 'Cc'),
    bcc: mailHeader(headers, 'Bcc'),
    replyTo: mailHeader(headers, 'Reply-To'),
    subject: mailHeader(headers, 'Subject'),
    date: new Date(Number.isFinite(internal) ? internal : 0).toISOString(),
    messageId: mailHeader(headers, 'Message-ID'),
    references: mailHeader(headers, 'References'),
    snippet: decodeEntities(message.snippet ?? ''),
    text: plain.join('\n\n').trim(),
    html: html.length ? html.join('\n') : null,
    unread: labelIds.includes('UNREAD'),
    labelIds,
    attachments,
  };
}
