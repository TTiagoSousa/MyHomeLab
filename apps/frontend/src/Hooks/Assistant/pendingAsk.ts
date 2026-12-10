import type { Chat_File } from "./chatFiles";

export interface Memory_Note {
  saved: string[];
  forgotten: string[];
}

export interface Ask_Reply {
  reply: string;
  conversationId: string;
  docsUsed?: { id: string; title: string }[];
  memoryNote?: Memory_Note;
  files?: Chat_File[];
  actions?: string[];
  stopped?: boolean;
  received?: string;
  more?: boolean;
}

export interface Pending_Ask {
  requestId: string;
  conversationId: string;
  text: string;
  done: boolean;
  reply?: Ask_Reply;
  error?: unknown;
}

let asks: Pending_Ask[] = [];
const listeners = new Set<(ask: Pending_Ask) => void>();

export const pendingAsks = () => asks;

export const pendingAsk = (conversationId: string | null) =>
  conversationId ? asks.find((ask) => ask.conversationId === conversationId) ?? null : null;

export const clearPendingAsk = (ask: Pending_Ask) => {
  asks = asks.filter((item) => item !== ask);
};

export const startPendingAsk = (requestId: string, conversationId: string, text: string, request: Promise<Ask_Reply>) => {
  const ask: Pending_Ask = { requestId, conversationId, text, done: false };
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

export const listenPendingAsks = (listener: (ask: Pending_Ask) => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
