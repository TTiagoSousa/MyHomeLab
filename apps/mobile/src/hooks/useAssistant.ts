import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../api/client';
import * as api from '../api/endpoints';
import { chatErrorText, isCutOff } from '../api/errorText';
import type { ChatEntry, ChatFile, ChatStep, OutgoingChatFile } from '../api/types';
import { useNotice } from '../context/NoticeContext';
import { uuid } from '../utils/uuid';
import { awaitReply } from './awaitReply';
import { clearPendingAsk, isAsking, listenPendingAsks, pendingAsk, startPendingAsk, type PendingAsk } from './pendingAsk';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  files?: ChatFile[];
  actions?: string[];
  steps?: ChatStep[];
}

const localFiles = (files: OutgoingChatFile[]): ChatFile[] =>
  files.map((file) => ({ id: '', name: file.name, mimeType: file.mimeType, size: file.size }));

const userMessage = (text: string, files: OutgoingChatFile[] = []): ChatMessage => ({
  id: uuid(),
  role: 'user',
  text,
  files: files.length ? localFiles(files) : undefined,
});

const toMessage = (entry: ChatEntry): ChatMessage => ({
  id: entry.id,
  role: entry.role,
  text: entry.content,
  files: entry.files,
  actions: entry.actions,
  steps: entry.steps,
});

const withPending = (saved: ChatMessage[], pendingText?: string) => {
  if (pendingText === undefined) return saved;
  const last = saved[saved.length - 1];
  return last?.role === 'user' && last.text === pendingText ? saved : [...saved, userMessage(pendingText)];
};

export const useAssistant = (conversationId: string | null, onConversation: (id: string) => void) => {
  const [chat, setChat] = useState<{ conversationId: string | null; messages: ChatMessage[] }>({ conversationId, messages: [] });
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [watching, setWatching] = useState<string | null>(null);
  const [unsent, setUnsent] = useState<{ text: string; key: string; files?: OutgoingChatFile[] } | null>(null);
  const { notify } = useNotice();

  const busy = loading || (conversationId !== null && watching === conversationId);
  const busyRef = useRef(busy);
  busyRef.current = busy;

  const keepUnsent = (text: string, files: OutgoingChatFile[] = []) => {
    if (text.trim() || files.length) setUnsent({ text, key: uuid(), files });
  };

  const setMessages = (update: (previous: ChatMessage[]) => ChatMessage[]) =>
    setChat((current) => (current.conversationId === conversationId ? { conversationId, messages: update(current.messages) } : current));

  const showError = (error: unknown) => notify(chatErrorText(error), 'error');

  const fetchMessages = async (pendingText?: string) => {
    if (!conversationId) {
      setMessages(() => (pendingText ? [userMessage(pendingText)] : []));
      return;
    }
    try {
      const saved = (await api.conversationMessages(conversationId)).map(toMessage);
      setMessages(() => withPending(saved, pendingText));
    } catch (error) {
      showError(error);
    } finally {
      setFetching(false);
    }
  };

  const fetchRunningTurn = async () => {
    if (!conversationId) return;
    try {
      const turn = await api.conversationTurn(conversationId, 0);
      if (turn.running && !isAsking(conversationId)) setWatching(conversationId);
    } catch {
      setWatching(null);
    }
  };

  const finishAsk = (ask: PendingAsk) => {
    clearPendingAsk(ask);
    setLoading(false);
    if (ask.error || !ask.reply) {
      showError(ask.error);
      if (ask.error instanceof ApiError && !isCutOff(ask.error)) keepUnsent(ask.text);
      fetchMessages();
      fetchRunningTurn();
      return;
    }
    const reply = ask.reply;
    if (reply.reply && !reply.more) {
      setMessages((previous) => [
        ...previous,
        { id: uuid(), role: 'assistant', text: reply.reply, files: reply.files, actions: reply.actions },
      ]);
    }
    fetchMessages();
    onConversation(reply.conversationId);
  };

  useEffect(
    () =>
      listenPendingAsks((ask) => {
        if (ask.done && ask.conversationId === conversationId) finishAsk(ask);
      }),
    [conversationId],
  );

  useEffect(() => {
    setChat((current) => ({ conversationId, messages: current.conversationId ? [] : current.messages }));
    setWatching(null);
    const ask = pendingAsk(conversationId);
    if (ask && !ask.done) {
      setLoading(true);
      fetchMessages(ask.text || undefined);
      return;
    }
    setLoading(false);
    if (ask) {
      clearPendingAsk(ask);
      if (ask.error) showError(ask.error);
    }
    setFetching(Boolean(conversationId));
    fetchMessages();
    fetchRunningTurn();
  }, [conversationId]);

  const turnEnded = () => {
    if (!conversationId || watching !== conversationId || isAsking(conversationId)) return;
    setWatching(null);
    fetchMessages();
    onConversation(conversationId);
  };

  const sendDuringTurn = async (text: string) => {
    if (!conversationId) return;
    const local = userMessage(text);
    setMessages((previous) => [...previous, local]);
    try {
      const response = await api.sendChat(conversationId, uuid(), text);
      const savedId = response.received;
      if (savedId) setMessages((previous) => previous.map((message) => (message === local ? { ...message, id: savedId } : message)));
      else fetchMessages();
    } catch (error) {
      setMessages((previous) => previous.filter((message) => message !== local));
      showError(error);
      keepUnsent(text);
    }
  };

  const sendMessage = async (text: string, files: OutgoingChatFile[] = []) => {
    if (!text.trim() && !files.length) return;
    if (busy) {
      if (!files.length) sendDuringTurn(text);
      return;
    }

    setMessages((previous) => [...previous, userMessage(text, files)]);
    setLoading(true);
    const askedAt = Date.now();

    let target = conversationId;
    if (!target) {
      try {
        target = (await api.createConversation(text.trim() || files.map((file) => file.name).join(', '))).id;
      } catch (error) {
        setLoading(false);
        showError(error);
        setMessages(() => []);
        keepUnsent(text, files);
        return;
      }
    }
    const targetId = target;
    const requestId = uuid();
    const request = api
      .sendChat(targetId, requestId, text, files)
      .catch((error) => (isCutOff(error) ? awaitReply(targetId, text, askedAt) : Promise.reject(error)));
    startPendingAsk(requestId, targetId, text, request);
    if (targetId !== conversationId) onConversation(targetId);
  };

  const continueAfterCard = (approvalId: string, cardConversationId: string | null) => {
    const targetId = cardConversationId ?? conversationId;
    if (!targetId) return;
    const shown = targetId === conversationId;
    const requestId = uuid();
    const request = api.continueAfterCard(targetId, approvalId, requestId);
    if ((shown && busyRef.current) || isAsking(targetId)) {
      request.catch(showError);
      return;
    }
    if (shown) setLoading(true);
    startPendingAsk(requestId, targetId, '', request);
  };

  const refresh = () => {
    if (!conversationId || isAsking(conversationId)) return;
    fetchMessages();
    fetchRunningTurn();
  };

  return { messages: chat.messages, busy, fetching, unsent, sendMessage, continueAfterCard, turnEnded, refresh };
};
