import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import * as api from '../api/endpoints';
import { errorText } from '../api/errorText';
import type { Conversation } from '../api/types';
import { listenPendingAsks, pendingAsks } from '../hooks/pendingAsk';
import { useNotice } from './NoticeContext';

interface ConversationsValue {
  conversations: Conversation[];
  loading: boolean;
  activeId: string | null;
  answeringIds: string[];
  openConversation: (id: string) => void;
  startConversation: () => void;
  fetchConversations: () => Promise<void>;
  renameConversation: (id: string, title: string) => Promise<boolean>;
  deleteConversation: (id: string) => Promise<boolean>;
}

const ConversationsContext = createContext<ConversationsValue | null>(null);

const runningIds = () => pendingAsks().filter((ask) => !ask.done).map((ask) => ask.conversationId);

export const ConversationsProvider = ({ children }: { children: ReactNode }) => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [answeringIds, setAnsweringIds] = useState<string[]>(runningIds());
  const { notify } = useNotice();

  const fetchConversations = async () => {
    try {
      setConversations(await api.conversations());
    } catch (error) {
      notify(errorText(error), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConversations();
    return listenPendingAsks((ask) => {
      if (ask.done) fetchConversations();
      setAnsweringIds(runningIds());
    });
  }, []);

  const renameConversation = async (id: string, title: string) => {
    try {
      await api.renameConversation(id, title);
      await fetchConversations();
      return true;
    } catch (error) {
      notify(errorText(error), 'error');
      return false;
    }
  };

  const deleteConversation = async (id: string) => {
    try {
      await api.deleteConversation(id);
      if (id === activeId) setActiveId(null);
      await fetchConversations();
      return true;
    } catch (error) {
      notify(errorText(error), 'error');
      return false;
    }
  };

  return (
    <ConversationsContext.Provider
      value={{
        conversations,
        loading,
        activeId,
        answeringIds,
        openConversation: setActiveId,
        startConversation: () => setActiveId(null),
        fetchConversations,
        renameConversation,
        deleteConversation,
      }}
    >
      {children}
    </ConversationsContext.Provider>
  );
};

export const useConversations = () => {
  const value = useContext(ConversationsContext);
  if (!value) throw new Error('useConversations outside ConversationsProvider');
  return value;
};
