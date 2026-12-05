import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import type { Ask_Reply, Memory_Note } from "./pendingAsk";
import type { Chat_File } from "./chatFiles";

interface Saved_Message {
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  docsUsed?: { id: string; title: string }[];
  memoryNote?: Memory_Note;
  files?: Chat_File[];
  actions?: string[];
}

const POLL_MS = 5_000;
const GIVE_UP_MS = 30 * 60_000;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const isCutOff = (error: any) => {
  const status = error?.response?.status;
  return !error?.response || status === 502 || status === 503 || status === 504 || error?.code === 'ECONNABORTED';
};

const replyIn = async (conversationId: string, text: string, askedAt: number): Promise<Ask_Reply | null> => {
  const response = await http.get<Saved_Message[]>(End_Points.Assistant_Conversation_Messages_Endpoint(conversationId), { withCredentials: true });
  const messages = response.data;
  const question = messages.findLastIndex(
    (message) => message.role === 'user' && message.content === text && new Date(message.createdAt).getTime() >= askedAt - 60_000,
  );
  const answer = question >= 0 ? messages.slice(question + 1).find((message) => message.role === 'assistant') : undefined;
  return answer
    ? { reply: answer.content, conversationId, docsUsed: answer.docsUsed, memoryNote: answer.memoryNote, files: answer.files, actions: answer.actions }
    : null;
};

export const awaitReply = async (conversationId: string, text: string, askedAt: number): Promise<Ask_Reply> => {
  while (Date.now() - askedAt < GIVE_UP_MS) {
    await pause(POLL_MS);
    try {
      const reply = await replyIn(conversationId, text, askedAt);
      if (reply) return reply;
    } catch (error) {
      if (!isCutOff(error)) throw error;
    }
  }
  throw Object.assign(new Error('AI_REPLY_TIMEOUT'), { code: 'AI_REPLY_TIMEOUT' });
};
