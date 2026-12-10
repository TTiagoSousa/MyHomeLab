import * as api from '../api/endpoints';
import { isCutOff } from '../api/errorText';
import type { AskReply } from '../api/types';

const POLL_MS = 5_000;
const GIVE_UP_MS = 30 * 60_000;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const replyIn = async (conversationId: string, text: string, askedAt: number): Promise<AskReply | null> => {
  const messages = await api.conversationMessages(conversationId);
  let question = -1;
  messages.forEach((message, index) => {
    if (message.role === 'user' && message.content === text && new Date(message.createdAt).getTime() >= askedAt - 60_000) {
      question = index;
    }
  });
  const answer = question >= 0 ? messages.slice(question + 1).find((message) => message.role === 'assistant') : undefined;
  return answer ? { reply: answer.content, conversationId, files: answer.files, actions: answer.actions } : null;
};

export const awaitReply = async (conversationId: string, text: string, askedAt: number): Promise<AskReply> => {
  while (Date.now() - askedAt < GIVE_UP_MS) {
    await pause(POLL_MS);
    try {
      const reply = await replyIn(conversationId, text, askedAt);
      if (reply) return reply;
    } catch (error) {
      if (!isCutOff(error)) throw error;
    }
  }
  throw new Error('AI_REPLY_TIMEOUT');
};
