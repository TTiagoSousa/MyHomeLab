import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { useAlert } from "../../Contexts/Alert_Context";
import { aiErrorMessage } from "../Ai/useAiProviders";

export type Permission_Mode = 'ask' | 'auto';

interface Chat_Permissions {
  mode: Permission_Mode;
  autoUntil: string | null;
  allow: string[];
}

const NO_PERMISSIONS: Chat_Permissions = { mode: 'ask', autoUntil: null, allow: [] };

export const useChatPermissions = (conversationId: string | null, refreshKey: number) => {
  const [permissions, setPermissions] = useState<Chat_Permissions>(NO_PERMISSIONS);
  const { setAlert } = useAlert();

  const fetchPermissions = async () => {
    if (!conversationId) {
      setPermissions(NO_PERMISSIONS);
      return;
    }
    try {
      const response = await http.get<Chat_Permissions>(End_Points.Chat_Approvals_Permissions_Endpoint(conversationId), { withCredentials: true });
      setPermissions(response.data);
    } catch {
      setPermissions(NO_PERMISSIONS);
    }
  };

  useEffect(() => {
    fetchPermissions();
  }, [conversationId, refreshKey]);

  const setMode = async (mode: Permission_Mode) => {
    if (!conversationId) return;
    const previous = permissions;
    setPermissions({ ...permissions, mode });
    try {
      const response = await http.put<Chat_Permissions>(End_Points.Chat_Approvals_Permissions_Endpoint(conversationId), { mode }, { withCredentials: true });
      setPermissions(response.data);
    } catch (error: any) {
      setPermissions(previous);
      setAlert({ open: true, message: aiErrorMessage(error), type: 'error' });
    }
  };

  const forgetRules = async () => {
    if (!conversationId) return;
    try {
      const response = await http.delete<Chat_Permissions>(End_Points.Chat_Approvals_Rules_Endpoint(conversationId), { withCredentials: true });
      setPermissions(response.data);
    } catch (error: any) {
      setAlert({ open: true, message: aiErrorMessage(error), type: 'error' });
    }
  };

  return { mode: permissions.mode, autoUntil: permissions.autoUntil, allow: permissions.allow, setMode, forgetRules };
};
