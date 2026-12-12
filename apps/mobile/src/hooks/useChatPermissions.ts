import { useEffect, useRef, useState } from 'react';
import * as api from '../api/endpoints';
import { errorText } from '../api/errorText';
import type { ChatPermissions, PermissionMode } from '../api/types';
import { useNotice } from '../context/NoticeContext';

const DEFAULT_PERMISSIONS: ChatPermissions = { mode: 'ask', allow: [] };

export const useChatPermissions = (conversationId: string | null, refreshKey: number) => {
  const [permissions, setPermissions] = useState<ChatPermissions>(DEFAULT_PERMISSIONS);
  const shownRef = useRef(conversationId);
  const { notify } = useNotice();

  const fetchPermissions = async () => {
    if (!conversationId) {
      setPermissions(DEFAULT_PERMISSIONS);
      return;
    }
    try {
      const found = await api.chatPermissions(conversationId);
      if (shownRef.current === conversationId) setPermissions(found);
    } catch {
      if (shownRef.current === conversationId) setPermissions(DEFAULT_PERMISSIONS);
    }
  };

  useEffect(() => {
    if (shownRef.current !== conversationId) setPermissions(DEFAULT_PERMISSIONS);
    shownRef.current = conversationId;
    fetchPermissions();
  }, [conversationId, refreshKey]);

  const setMode = async (mode: PermissionMode) => {
    if (!conversationId) return;
    const previous = permissions;
    setPermissions({ ...permissions, mode });
    try {
      const saved = await api.setPermissionMode(conversationId, mode);
      if (shownRef.current === conversationId) setPermissions(saved);
    } catch (error) {
      if (shownRef.current === conversationId) setPermissions(previous);
      notify(errorText(error), 'error');
    }
  };

  const forgetRules = async () => {
    if (!conversationId) return;
    try {
      const saved = await api.forgetPermissionRules(conversationId);
      if (shownRef.current === conversationId) setPermissions(saved);
    } catch (error) {
      notify(errorText(error), 'error');
    }
  };

  return { mode: permissions.mode, allow: permissions.allow, setMode, forgetRules };
};
