import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { mailAttachment, type MailAttachment } from '../../api/mail';

const safeName = (name: string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim() || 'anexo';

const saveAttachment = async (accountId: string, messageId: string, attachment: MailAttachment) => {
  const bytes = await mailAttachment(accountId, messageId, attachment);
  const file = new File(Paths.cache, 'mail', `${messageId}-${safeName(attachment.filename)}`);
  file.create({ intermediates: true, overwrite: true });
  await file.write(new Uint8Array(bytes));
  return file;
};

export const openAttachment = async (accountId: string, messageId: string, attachment: MailAttachment) => {
  const file = await saveAttachment(accountId, messageId, attachment);
  const mimeType = attachment.mimeType || undefined;
  const previewable = await file.canPreview({ mimeType }).catch(() => false);
  if (previewable) await file.preview({ mimeType, title: attachment.filename });
  else await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: attachment.filename });
};

export const shareAttachment = async (accountId: string, messageId: string, attachment: MailAttachment) => {
  const file = await saveAttachment(accountId, messageId, attachment);
  await Sharing.shareAsync(file.uri, { mimeType: attachment.mimeType || undefined, dialogTitle: attachment.filename });
};
