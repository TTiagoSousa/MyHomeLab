import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { useAlert } from "../../Contexts/Alert_Context";
import { aiErrorMessage } from "../Ai/useAiProviders";

export interface Chat_Turn {
  running: boolean;
  queued?: boolean;
  position?: number | null;
  busyWith?: string[];
  actions?: string[];
  stopping?: boolean;
}

const POLL_MS = 2_500;

export const useChatTurn = (conversationId: string | null, active: boolean) => {
  const [turn, setTurn] = useState<Chat_Turn | null>(null);
  const [stopping, setStopping] = useState(false);
  const { setAlert } = useAlert();

  const fetchTurn = async () => {
    if (!conversationId) return;
    try {
      const response = await http.get<Chat_Turn>(End_Points.Assistant_Conversation_Turn_Endpoint(conversationId), { withCredentials: true });
      setTurn(response.data);
    } catch {
      setTurn(null);
    }
  };

  useEffect(() => {
    setTurn(null);
    setStopping(false);
    if (!active || !conversationId) return;
    fetchTurn();
    const timer = setInterval(fetchTurn, POLL_MS);
    return () => clearInterval(timer);
  }, [conversationId, active]);

  const stopTurn = async () => {
    if (!conversationId) return;
    setStopping(true);
    try {
      await http.post(End_Points.Assistant_Conversation_Stop_Endpoint(conversationId), {}, { withCredentials: true });
    } catch (error: any) {
      setStopping(false);
      setAlert({ open: true, message: aiErrorMessage(error), type: 'error' });
    }
  };

  return { turn, stopping: stopping || Boolean(turn?.stopping), stopTurn };
};
