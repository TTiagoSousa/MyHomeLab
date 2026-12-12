import { useEffect, useRef, useState } from 'react';
import * as api from '../api/endpoints';
import { errorText } from '../api/errorText';
import type { ChatApproval } from '../api/types';
import { useNotice } from '../context/NoticeContext';
import i18n from '../i18n';

export const useChatApprovals = (conversationId: string | null) => {
  const [approvals, setApprovals] = useState<ChatApproval[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const shownRef = useRef(conversationId);
  const { notify } = useNotice();

  const fetchApprovals = async () => {
    if (!conversationId) {
      setApprovals([]);
      return;
    }
    try {
      const found = await api.chatApprovals(conversationId);
      if (shownRef.current === conversationId) setApprovals(found);
    } catch {
      if (shownRef.current === conversationId) setApprovals([]);
    }
  };

  useEffect(() => {
    shownRef.current = conversationId;
    setApprovals([]);
    fetchApprovals();
  }, [conversationId]);

  const approveApproval = async (id: string, remember = false): Promise<ChatApproval | null> => {
    setBusyId(id);
    try {
      const done = await api.approveApproval(id, remember);
      await fetchApprovals();
      if (done.status === 'FAILED') notify(i18n.t('approvals.failed', { reason: done.result ?? '' }), 'error');
      else notify(i18n.t(`approvals.done.${done.kind}`), 'success');
      return done;
    } catch (error) {
      notify(errorText(error), 'error');
      return null;
    } finally {
      setBusyId(null);
    }
  };

  const rejectApproval = async (id: string) => {
    setBusyId(id);
    try {
      await api.rejectApproval(id);
      await fetchApprovals();
      notify(i18n.t('approvals.rejected'), 'info');
    } catch (error) {
      notify(errorText(error), 'error');
    } finally {
      setBusyId(null);
    }
  };

  return { approvals, busyId, fetchApprovals, approveApproval, rejectApproval };
};
