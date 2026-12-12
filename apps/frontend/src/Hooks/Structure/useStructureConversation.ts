import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { useAlert } from "../../Contexts/Alert_Context";
import i18n from "../../i18n";

export const useStructureConversation = (houseId: string | null) => {
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const { setAlert } = useAlert();

  useEffect(() => {
    setConversationId(null);
  }, [houseId]);

  const openConversation = async () => {
    if (!houseId || conversationId) return conversationId;
    setOpening(true);
    try {
      const response = await http.post<{ id: string }>(End_Points.Assistant_Structure_Conversation_Endpoint(houseId), {}, { withCredentials: true });
      setConversationId(response.data.id);
      return response.data.id;
    } catch (error: any) {
      setAlert({ open: true, message: error.response?.data?.message || error.message || i18n.t('common:errors.generic'), type: 'error' });
      return null;
    } finally {
      setOpening(false);
    }
  };

  return { conversationId, opening, openConversation };
};
