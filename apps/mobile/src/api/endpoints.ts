import { request, requestForm } from './client';
import type {
  AndroidRelease,
  AskReply,
  ChatApproval,
  ChatEntry,
  ChatPermissions,
  ChatTurn,
  Conversation,
  OutgoingChatFile,
  PermissionMode,
  SessionUser,
} from './types';

const CHAT_TIMEOUT_MS = 15 * 60_000;

const byConversation = (conversationId: string) => `conversationId=${encodeURIComponent(conversationId)}`;

export const login = (username: string, password: string) =>
  request<{ message: string }>('POST', '/auth/login', { username, password });

export const me = () => request<SessionUser>('GET', '/auth/me');

export const logout = () => request<{ message: string }>('POST', '/auth/logout');

export const androidRelease = () => request<AndroidRelease>('GET', '/app/android');

export const conversations = (limit: number) => request<Conversation[]>('GET', `/assistant/conversations?limit=${limit}`);

export const createConversation = (message: string) =>
  request<{ id: string }>('POST', '/assistant/conversations', { message });

export const conversationMessages = (id: string) =>
  request<ChatEntry[]>('GET', `/assistant/conversations/${id}/messages`);

export const renameConversation = (id: string, title: string) =>
  request<Conversation>('PATCH', `/assistant/conversations/${id}`, { title });

export const deleteConversation = (id: string) => request<null>('DELETE', `/assistant/conversations/${id}`);

export const conversationTurn = (id: string, since: number) =>
  request<ChatTurn>('GET', `/assistant/conversations/${id}/turn?since=${since}`);

export const stopConversation = (id: string) =>
  request<{ stopped: boolean }>('POST', `/assistant/conversations/${id}/stop`, {});

export const continueAfterCard = (id: string, approvalId: string, requestId: string) =>
  request<AskReply>('POST', `/assistant/conversations/${id}/continue`, { approvalId, requestId }, CHAT_TIMEOUT_MS);

export const sendChat = (conversationId: string, requestId: string, message: string, files: OutgoingChatFile[] = []) => {
  if (!files.length) return request<AskReply>('POST', '/assistant/chat', { message, conversationId, requestId }, CHAT_TIMEOUT_MS);
  const form = new FormData();
  form.append('message', message);
  form.append('conversationId', conversationId);
  form.append('requestId', requestId);
  files.forEach((file) => form.append('files', { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob));
  return requestForm<AskReply>('/assistant/chat', form, CHAT_TIMEOUT_MS);
};

export const chatApprovals = (conversationId: string) =>
  request<ChatApproval[]>('GET', `/chat-approvals?${byConversation(conversationId)}`);

export const approveApproval = (id: string, remember: boolean) =>
  request<ChatApproval>('POST', `/chat-approvals/${id}/approve`, remember ? { remember: true } : {});

export const rejectApproval = (id: string) => request<ChatApproval>('POST', `/chat-approvals/${id}/reject`, {});

export const chatPermissions = (conversationId: string) =>
  request<ChatPermissions>('GET', `/chat-approvals/permissions?${byConversation(conversationId)}`);

export const setPermissionMode = (conversationId: string, mode: PermissionMode) =>
  request<ChatPermissions>('PUT', `/chat-approvals/permissions?${byConversation(conversationId)}`, { mode });

export const forgetPermissionRules = (conversationId: string) =>
  request<ChatPermissions>('DELETE', `/chat-approvals/permissions/rules?${byConversation(conversationId)}`);
