import { useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { useAlert } from "../../Contexts/Alert_Context";
import i18n from "../../i18n";
import { mailErrorMessage } from "./mailErrorMessage";
import { MAIL_CHANGED, type ComposeDraft, type MailAction, type MailAttachment } from "./mailTypes";

const changed = () => window.dispatchEvent(new Event(MAIL_CHANGED));

export const useMailActions = () => {
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const { setAlert } = useAlert();

  const fail = (error: any) => setAlert({ open: true, message: mailErrorMessage(error), type: 'error' });

  const modify = async (threads: { accountId: string; threadId: string }[], action: MailAction, labels: { add?: string[]; remove?: string[] } = {}) => {
    if (!threads.length) return false;
    setBusy(true);
    try {
      const response = await http.post(
        End_Points.Mail_Modify_Endpoint(),
        { threads, action, ...(labels.add?.length ? { addLabelIds: labels.add } : {}), ...(labels.remove?.length ? { removeLabelIds: labels.remove } : {}) },
        { withCredentials: true },
      );
      changed();
      if (response.data.failed.length) {
        setAlert({ open: true, message: i18n.t('mail:alerts.partial', { count: response.data.failed.length }), type: 'error' });
        return false;
      }
      return true;
    } catch (error: any) {
      fail(error);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const send = async (draft: ComposeDraft, files: File[]) => {
    setSending(true);
    try {
      const form = new FormData();
      form.append('to', draft.to.join(', '));
      if (draft.cc.length) form.append('cc', draft.cc.join(', '));
      if (draft.bcc.length) form.append('bcc', draft.bcc.join(', '));
      form.append('subject', draft.subject);
      form.append('text', draft.text);
      if (draft.replyToMessageId) form.append('replyToMessageId', draft.replyToMessageId);
      if (draft.forwardMessageId) {
        form.append('forwardMessageId', draft.forwardMessageId);
        form.append('forwardAttachments', draft.forwardAttachments.length ? 'true' : 'false');
      }
      files.forEach((file) => form.append('files', file));
      await http.post(End_Points.Mail_Send_Endpoint(draft.accountId), form, { withCredentials: true });
      changed();
      setAlert({ open: true, message: i18n.t('mail:alerts.sent'), type: 'success' });
      return true;
    } catch (error: any) {
      fail(error);
      return false;
    } finally {
      setSending(false);
    }
  };

  const createLabelFor = async (accountId: string, name: string) => {
    try {
      const response = await http.post(End_Points.Mail_Account_Labels_Endpoint(accountId), { name }, { withCredentials: true });
      return (response.data?.id as string | undefined) ?? null;
    } catch (error: any) {
      fail(error);
      return null;
    }
  };

  const saveLabel = async (accountId: string, payload: { name?: string; color?: string | null }, labelId?: string) => {
    setBusy(true);
    try {
      if (labelId) await http.patch(End_Points.Mail_Label_Endpoint(accountId, labelId), payload, { withCredentials: true });
      else await http.post(End_Points.Mail_Account_Labels_Endpoint(accountId), payload, { withCredentials: true });
      changed();
      setAlert({ open: true, message: i18n.t(labelId ? 'mail:alerts.labelSaved' : 'mail:alerts.labelCreated'), type: 'success' });
      return true;
    } catch (error: any) {
      fail(error);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const deleteLabel = async (accountId: string, labelId: string) => {
    setBusy(true);
    try {
      await http.delete(End_Points.Mail_Label_Endpoint(accountId, labelId), { withCredentials: true });
      changed();
      setAlert({ open: true, message: i18n.t('mail:alerts.labelDeleted'), type: 'success' });
      return true;
    } catch (error: any) {
      fail(error);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const download = async (accountId: string, messageId: string, attachment: MailAttachment) => {
    try {
      const response = await http.get(End_Points.Mail_Attachment_Endpoint(accountId, messageId, attachment.attachmentId), {
        params: { filename: attachment.filename, mimeType: attachment.mimeType },
        responseType: 'blob',
        withCredentials: true,
      });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = attachment.filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (error: any) {
      fail(error);
    }
  };

  return { busy, sending, modify, send, saveLabel, createLabelFor, deleteLabel, download };
};
