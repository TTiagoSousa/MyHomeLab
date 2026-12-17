import { BadRequestException } from '@nestjs/common';
import {
  getAttachment,
  getFullMessage,
} from 'src/email-rule/google/gmail-message.client';
import { sendMimeMessage } from '../gmail/mailbox.client';
import { MailAccount } from './gmailAccountsFor';
import { MimeFile, buildMimeMessage } from './buildMimeMessage';

/** O máximo de anexos num email (o Gmail recusa acima de 25 MB). */
export const MAIL_MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

export interface OutgoingMail {
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  text: string;
  /** Responder a esta mensagem (fica na mesma conversa, com In-Reply-To e References). */
  replyToMessageId?: string;
  /** Reencaminhar esta mensagem; com forwardAttachments, leva os anexos dela. */
  forwardMessageId?: string;
  forwardAttachments?: boolean;
  files: MimeFile[];
}

/** Envia pela conta escolhida (o From é sempre o endereço dela). */
export async function sendMail(
  account: MailAccount,
  mail: OutgoingMail,
): Promise<{ id: string; threadId: string }> {
  if (!mail.to.trim() && !mail.cc?.trim() && !mail.bcc?.trim()) {
    throw new BadRequestException('Falta para quem vai o email.');
  }
  const token = await account.token();
  const files = [...mail.files];
  let threadId: string | null = null;
  let inReplyTo: string | undefined;
  let references: string | undefined;

  if (mail.replyToMessageId) {
    const original = await getFullMessage(token, mail.replyToMessageId);
    threadId = original.threadId;
    if (original.messageId) {
      inReplyTo = original.messageId;
      references = [original.references, original.messageId]
        .filter(Boolean)
        .join(' ');
    }
  }

  if (mail.forwardMessageId && mail.forwardAttachments) {
    const original = await getFullMessage(token, mail.forwardMessageId);
    for (const attachment of original.attachments) {
      files.push({
        filename: attachment.filename,
        mimeType: attachment.mimeType,
        data: await getAttachment(
          token,
          mail.forwardMessageId,
          attachment.attachmentId,
        ),
      });
    }
  }

  const total = files.reduce((sum, file) => sum + file.data.length, 0);
  if (total > MAIL_MAX_ATTACHMENT_BYTES) {
    throw new BadRequestException(
      'Os anexos passam de 25 MB: o Gmail não deixa enviar. Tira algum ou manda um link.',
    );
  }

  const mime = buildMimeMessage({
    from: account.email,
    to: mail.to,
    cc: mail.cc,
    bcc: mail.bcc,
    subject: mail.subject,
    text: mail.text,
    inReplyTo,
    references,
    files,
  });
  return sendMimeMessage(token, mime, threadId);
}
