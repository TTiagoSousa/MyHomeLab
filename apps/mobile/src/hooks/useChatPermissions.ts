import { useEffect, useState } from 'react';
import * as api from '../api/endpoints';
import { errorText } from '../api/errorText';
import type { ChatPermissions, PermissionMode } from '../api/types';
import { useNotice } from '../context/NoticeContext';

const DEFAULT_PERMISSIONS: ChatPermissions = { mode: 'ask', allow: [] };

export const useChatPermissions = (conversationId: string | null, refreshKey: number) => {
  const [permissions, setPermissions] = useState<ChatPermissions>(DEFAULT_PERMISSIONS);
  const { notify } = useNotice();

  const fetchPermissions = async () => {
    if (!conversationId) {
      setPermissions(DEFAULT_PERMISSIONS);
      return;
    }
    try {
      setPermissions(await api.chatPermissions(conversationId));
    } catch {
      setPermissions(DEFAULT_PERMISSIONS);
    }
  };

  useEffect(() => {
    fetchPermissions();
  }, [conversationId, refreshKey]);

  const setMode = async (mode: PermissionMode) => {
    if (!conversationId) return;
    const previous = permissions;
    setPermissions({ ...permissions, mode });
    try {
      setPermissions(await api.setPermissionMode(conversationId, mode));
    } catch (error) {
      setPermissions(previous);
      notify(errorText(error), 'error');
    }
  };

  const forgetRules = async () => {
    if (!conversationId) return;
    try {
      setPermissions(await api.forgetPermissionRules(conversationId));
    } catch (error) {
      notify(errorText(error), 'error');
    }
  };

  return { mode: permissions.mode, allow: permissions.allow, setMode, forgetRules };
};
