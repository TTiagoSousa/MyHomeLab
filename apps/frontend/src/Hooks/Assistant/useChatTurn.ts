import { useEffect, useRef, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { useAlert } from "../../Contexts/Alert_Context";
import { aiErrorMessage } from "../Ai/useAiProviders";
import { mergeSteps, type Chat_Step } from "./chatStepTypes";

export interface Chat_Turn {
  running: boolean;
  queued?: boolean;
  position?: number | null;
  busyWith?: string[];
  actions?: string[];
  stopping?: boolean;
  messages?: { id: string; seenBy: string[] }[];
  live?: { rev: number; steps: Chat_Step[] };
  mode?: 'ask' | 'auto';
}

const POLL_MS = 1_000;

export const useChatTurn = (conversationId: string | null, active: boolean) => {
  const [turn, setTurn] = useState<Chat_Turn | null>(null);
  const [steps, setSteps] = useState<Chat_Step[]>([]);
  const [stopping, setStopping] = useState(false);
  const revRef = useRef(0);
  const shownConversation = useRef(conversationId);
  const { setAlert } = useAlert();

  const fetchTurn = async () => {
    if (!conversationId) return;
    try {
      const response = await http.get<Chat_Turn>(End_Points.Assistant_Conversation_Turn_Endpoint(conversationId, revRef.current), { withCredentials: true });
      if (shownConversation.current !== conversationId) return;
      const live = response.data.live;
      if (live) {
        if (live.rev < revRef.current) setSteps(live.steps);
        else setSteps((current) => mergeSteps(current, live.steps));
        revRef.current = live.rev;
      }
      setTurn(response.data);
    } catch {
      if (shownConversation.current === conversationId) setTurn(null);
    }
  };

  useEffect(() => {
    shownConversation.current = conversationId;
    setTurn(null);
    setSteps([]);
    setStopping(false);
    revRef.current = 0;
    if (!active || !conversationId) return;
    fetchTurn();
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') fetchTurn();
    };
    const timer = setInterval(refreshIfVisible, POLL_MS);
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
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

  return { turn, steps, stopping: stopping || Boolean(turn?.stopping), stopTurn };
};
