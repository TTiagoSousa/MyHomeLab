import type { AskReply } from '../api/types';

export interface PendingAsk {
  requestId: string;
  conversationId: string;
  text: string;
  done: boolean;
  reply?: AskReply;
  error?: unknown;
}

let asks: PendingAsk[] = [];
const listeners = new Set<(ask: PendingAsk) => void>();

export const pendingAsks = () => asks;

export const pendingAsk = (conversationId: string | null) =>
  conversationId ? (asks.find((ask) => ask.conversationId === conversationId) ?? null) : null;

export const isAsking = (conversationId: string | null) => Boolean(pendingAsk(conversationId) && !pendingAsk(conversationId)?.done);

export const clearPendingAsk = (ask: PendingAsk) => {
  asks = asks.filter((item) => item !== ask);
};

export const startPendingAsk = (requestId: string, conversationId: string, text: string, request: Promise<AskReply>) => {
  const ask: PendingAsk = { requestId, conversationId, text, done: false };
  asks = [...asks.filter((item) => item.conversationId !== conversationId), ask];
  listeners.forEach((listener) => listener(ask));
  request
    .then((reply) => {
      ask.reply = reply;
    })
    .catch((error) => {
      ask.error = error;
    })
    .finally(() => {
      ask.done = true;
      listeners.forEach((listener) => listener(ask));
    });
  return ask;
};

export const listenPendingAsks = (listener: (ask: PendingAsk) => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
