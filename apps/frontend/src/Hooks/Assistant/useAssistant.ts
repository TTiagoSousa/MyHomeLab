import { useEffect, useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import i18n from "../../i18n";
import { useAlert } from "../../Contexts/Alert_Context";
import { aiErrorMessage } from "../Ai/useAiProviders";
import { awaitReply, awaitTurnEnd, isCutOff } from "./awaitReply";
import { clearPendingAsk, listenPendingAsks, pendingAsk, startPendingAsk, type Ask_Reply, type Memory_Note, type Pending_Ask } from "./pendingAsk";
import type { Chat_File } from "./chatFiles";
import type { Chat_Step } from "./chatStepTypes";

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  docsUsed?: { id: string; title: string }[];
  files?: Chat_File[];
  memoryNote?: Memory_Note;
  actions?: string[];
  steps?: Chat_Step[];
}

interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  docsUsed?: { id: string; title: string }[];
  files?: Chat_File[];
  memoryNote?: Memory_Note;
  actions?: string[];
  steps?: Chat_Step[];
}

const userMessage = (text: string, files?: Chat_File[]): AssistantMessage => ({ id: crypto.randomUUID(), role: 'user', text, files });

const localFiles = (files: File[]): Chat_File[] =>
  files.map((file) => ({ id: '', name: file.name, mimeType: file.type, size: file.size }));

const chatBody = (conversationId: string, requestId: string, text: string, files: File[]) => {
  if (!files.length) return { message: text, conversationId, requestId };
  const form = new FormData();
  form.append('message', text);
  form.append('conversationId', conversationId);
  form.append('requestId', requestId);
  files.forEach((file) => form.append('files', file, file.name));
  return form;
};

const chatErrorMessage = (error: any) =>
  error?.response?.data?.code === 'CHAT_BUSY' ? i18n.t('assistant:errors.chatBusy') : aiErrorMessage(error);

const withPending = (saved: AssistantMessage[], pendingText?: string) => {
  if (pendingText === undefined) return saved;
  const last = saved[saved.length - 1];
  return last?.role === 'user' && last.text === pendingText ? saved : [...saved, userMessage(pendingText)];
};

export const useAssistant = (conversationId: string | null, onConversation: (id: string) => void) => {
  const [chat, setChat] = useState<{ conversationId: string | null; messages: AssistantMessage[] }>({ conversationId, messages: [] });
  const [loading, setLoading] = useState(false);
  const { setAlert } = useAlert();

  const setMessages = (update: (previous: AssistantMessage[]) => AssistantMessage[]) =>
    setChat((current) => (current.conversationId === conversationId ? { conversationId, messages: update(current.messages) } : current));

  const showError = (error: any) => setAlert({ open: true, message: chatErrorMessage(error), type: 'error' });

  const fetchMessages = async (pendingText?: string) => {
    if (!conversationId) {
      setMessages(() => (pendingText ? [userMessage(pendingText)] : []));
      return;
    }
    try {
      const response = await http.get<ChatEntry[]>(End_Points.Assistant_Conversation_Messages_Endpoint(conversationId), {
        withCredentials: true,
      });
      const saved = response.data.map((entry): AssistantMessage => ({ id: entry.id, role: entry.role, text: entry.content, docsUsed: entry.docsUsed, files: entry.files, memoryNote: entry.memoryNote, actions: entry.actions, steps: entry.steps }));
      setMessages(() => withPending(saved, pendingText));
    } catch (error: any) {
      showError(error);
    }
  };

  const followRunningTurn = async () => {
    if (!conversationId) return;
    try {
      const response = await http.get<{ running: boolean }>(End_Points.Assistant_Conversation_Turn_Endpoint(conversationId, 0), { withCredentials: true });
      if (!response.data.running || pendingAsk(conversationId)) return;
      setLoading(true);
      startPendingAsk(crypto.randomUUID(), conversationId, '', awaitTurnEnd(conversationId));
    } catch {
      return;
    }
  };

  const finishAsk = (ask: Pending_Ask) => {
    clearPendingAsk(ask);
    setLoading(false);
    if (ask.error || !ask.reply) {
      showError(ask.error);
      fetchMessages();
      return;
    }
    const reply = ask.reply;
    if (reply.more) {
      fetchMessages();
      onConversation(reply.conversationId);
      return;
    }
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: 'assistant', text: reply.reply, docsUsed: reply.docsUsed, memoryNote: reply.memoryNote, files: reply.files, actions: reply.actions }]);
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
    fetchMessages();
    followRunningTurn();
  }, [conversationId]);

  const createConversation = async (firstMessage: string) => {
    const response = await http.post<{ id: string }>(End_Points.Assistant_Conversations_Endpoint(), { message: firstMessage }, { withCredentials: true });
    return response.data.id;
  };

  const sendDuringTurn = async (text: string) => {
    if (!conversationId || !text.trim()) return;
    const local = userMessage(text);
    setMessages((prev) => [...prev, local]);
    try {
      const response = await http.post<Ask_Reply>(End_Points.Assistant_Chat_Endpoint(), chatBody(conversationId, crypto.randomUUID(), text, []), { withCredentials: true });
      const savedId = response.data.received;
      if (savedId) setMessages((prev) => prev.map((message) => (message === local ? { ...message, id: savedId } : message)));
    } catch (error: any) {
      setMessages((prev) => prev.filter((message) => message !== local));
      showError(error);
    }
  };

  const sendMessage = async (text: string, files: File[] = []) => {
    if (!text.trim() && !files.length) return;
    if (loading) {
      if (!files.length) sendDuringTurn(text);
      return;
    }

    setMessages((prev) => [...prev, userMessage(text, files.length ? localFiles(files) : undefined)]);
    setLoading(true);
    const askedAt = Date.now();

    let target = conversationId;
    if (!target) {
      try {
        target = await createConversation(text.trim() || files.map((file) => file.name).join(', '));
      } catch (error: any) {
        setLoading(false);
        showError(error);
        setMessages(() => []);
        return;
      }
    }
    const targetId = target;
    const requestId = crypto.randomUUID();

    const request = http
      .post<Ask_Reply>(End_Points.Assistant_Chat_Endpoint(), chatBody(targetId, requestId, text, files), { withCredentials: true })
      .then((response) => response.data)
      .catch((error) => (isCutOff(error) ? awaitReply(targetId, text, askedAt) : Promise.reject(error)));
    startPendingAsk(requestId, targetId, text, request);
    if (targetId !== conversationId) onConversation(targetId);
  };

  const continueAfterCard = async (approvalId: string) => {
    if (!conversationId) return;
    const targetId = conversationId;
    const requestId = crypto.randomUUID();
    const request = http
      .post<Ask_Reply>(End_Points.Assistant_Conversation_Continue_Endpoint(targetId), { approvalId, requestId }, { withCredentials: true })
      .then((response) => response.data);
    if (loading) {
      request.catch(showError);
      return;
    }
    setLoading(true);
    startPendingAsk(requestId, targetId, '', request);
  };

  return { messages: chat.messages, loading, sendMessage, continueAfterCard };
};
