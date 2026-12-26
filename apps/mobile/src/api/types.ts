export interface SessionUser {
  id: string;
  username: string;
  role: string;
}

export interface AndroidRelease {
  version: string | null;
  downloadUrl: string | null;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  lastMessageAt: string;
  taskId: string | null;
  taskKey: string | null;
}

export type ChatStepStatus = 'running' | 'done' | 'error' | 'waiting';

export interface ChatStep {
  id: string;
  kind: 'text' | 'tool';
  agent: string;
  depth: number;
  text?: string;
  tool?: string;
  label?: string;
  input?: string;
  output?: string;
  status?: ChatStepStatus;
  approvalId?: string;
  at: string;
}

export interface ChatFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
}

export interface OutgoingChatFile {
  uri: string;
  name: string;
  mimeType: string;
  size: number;
}

export interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  files?: ChatFile[];
  actions?: string[];
  steps?: ChatStep[];
}

export interface AskReply {
  reply: string;
  conversationId: string;
  files?: ChatFile[];
  actions?: string[];
  stopped?: boolean;
  received?: string;
  more?: boolean;
}

export type PermissionMode = 'ask' | 'auto';

export interface ChatTurn {
  running: boolean;
  queued?: boolean;
  position?: number | null;
  busyWith?: string[];
  actions?: string[];
  stopping?: boolean;
  messages?: { id: string; seenBy: string[] }[];
  live?: { rev: number; steps: ChatStep[] };
  mode?: PermissionMode;
}

export interface ChatPermissions {
  mode: PermissionMode;
  allow: string[];
}

export type ChatApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'FAILED';

export interface EmailSendPayload {
  accountEmail: string;
  draftId: string;
  mode: 'new' | 'reply' | 'forward';
  to: string;
  cc?: string;
  subject: string;
  text: string;
  attachments: string[];
  newRecipients: string[];
}

export interface AgentChangePayload {
  action: 'create' | 'update' | 'delete';
  agentKey?: string;
  agentName: string;
  addedTools: { name: string; write: boolean }[];
  removedTools: string[];
  promptBefore?: string | null;
  promptAfter?: string | null;
  changes: { field: string; before: string | null; after: string | null }[];
}

export interface UpdateInstallPayload {
  updateId: string;
  label: string;
  comment: string;
}

export interface ToolRunPayload {
  tool: string;
  summary: string;
  rule?: { key: string; label: string };
  trusted?: boolean;
}

interface ChatApprovalBase {
  id: string;
  status: ChatApprovalStatus;
  proposedBy: string;
  result: string | null;
  conversationId: string | null;
  createdAt: string;
}

export type ChatApproval = ChatApprovalBase &
  (
    | { kind: 'EMAIL_SEND'; payload: EmailSendPayload }
    | { kind: 'AGENT_CHANGE'; payload: AgentChangePayload }
    | { kind: 'UPDATE_INSTALL'; payload: UpdateInstallPayload }
    | { kind: 'TOOL_RUN'; payload: ToolRunPayload }
  );
