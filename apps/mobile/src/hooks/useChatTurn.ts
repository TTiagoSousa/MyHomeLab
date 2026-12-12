import { useEffect, useRef, useState } from 'react';
import * as api from '../api/endpoints';
import { errorText } from '../api/errorText';
import type { ChatStep, ChatTurn } from '../api/types';
import { useNotice } from '../context/NoticeContext';
import { mergeSteps } from './chatSteps';

const POLL_MS = 1_000;

export const useChatTurn = (conversationId: string | null, active: boolean) => {
  const [turn, setTurn] = useState<ChatTurn | null>(null);
  const [steps, setSteps] = useState<ChatStep[]>([]);
  const [stopping, setStopping] = useState(false);
  const revRef = useRef(0);
  const watchedRef = useRef(conversationId);
  const { notify } = useNotice();

  const fetchTurn = async () => {
    if (!conversationId) return;
    try {
      const status = await api.conversationTurn(conversationId, revRef.current);
      if (watchedRef.current !== conversationId) return;
      const live = status.live;
      if (live) {
        if (live.rev < revRef.current) setSteps(live.steps);
        else setSteps((current) => mergeSteps(current, live.steps));
        revRef.current = live.rev;
      }
      setTurn(status);
    } catch {
      if (watchedRef.current === conversationId) setTurn(null);
    }
  };

  useEffect(() => {
    watchedRef.current = active ? conversationId : null;
    setTurn(null);
    setSteps([]);
    setStopping(false);
    revRef.current = 0;
    if (!active || !conversationId) return;
    fetchTurn();
    const timer = setInterval(fetchTurn, POLL_MS);
    return () => clearInterval(timer);
  }, [conversationId, active]);

  const stopTurn = async () => {
    if (!conversationId) return;
    setStopping(true);
    try {
      await api.stopConversation(conversationId);
    } catch (error) {
      setStopping(false);
      notify(errorText(error), 'error');
    }
  };

  return { turn, steps, stopping: stopping || Boolean(turn?.stopping), stopTurn };
};
