export type WorkflowNodeType = 'trigger' | 'gmail' | 'ai' | 'agent' | 'if' | 'wait' | 'notify' | 'chat' | 'todo' | 'board' | 'forEach' | 'filter' | 'switch' | 'stop';

export type WorkflowRunStatus = 'QUEUED' | 'RUNNING' | 'WAITING' | 'DONE' | 'FAILED' | 'CANCELLED';
export type WorkflowStepStatus = 'RUNNING' | 'DONE' | 'FAILED' | 'SKIPPED' | 'WAITING';

export const OPEN_RUN_STATUSES: WorkflowRunStatus[] = ['QUEUED', 'RUNNING', 'WAITING'];

export type WorkflowNodeConfig = Record<string, unknown>;

export interface WorkflowNode {
  id: string;
  type: WorkflowNodeType;
  name: string;
  note: string;
  x: number;
  y: number;
  config: WorkflowNodeConfig;
}

export interface WorkflowEdge {
  id: string;
  from: string;
  port: string;
  to: string;
}

export interface WorkflowProjectRef {
  id: string;
  name: string;
}

export interface WorkflowRunRef {
  id: string;
  status: WorkflowRunStatus;
  startedAt: string;
  finishedAt: string | null;
  error: string | null;
}

export interface WorkflowSettings {
  maxSendsPerDay?: number;
  quietFrom?: string;
  quietTo?: string;
  retentionDays?: number;
}

export interface Workflow {
  id: string;
  name: string;
  description: string;
  prompt: string;
  agentKey: string | null;
  projectId: string | null;
  project: WorkflowProjectRef | null;
  docIds: string[];
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  enabled: boolean;
  maxParallel: number;
  settings?: WorkflowSettings | null;
  nextRunAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowSummary extends Workflow {
  lastRun: WorkflowRunRef | null;
  openRuns: number;
}

export interface WorkflowPayload {
  name?: string;
  description?: string;
  prompt?: string;
  agentKey?: string | null;
  projectId?: string | null;
  docIds?: string[];
  nodes?: WorkflowNode[];
  edges?: WorkflowEdge[];
  enabled?: boolean;
  maxParallel?: number;
  settings?: WorkflowSettings;
}

export interface WorkflowRunListItem {
  id: string;
  workflowId: string;
  status: WorkflowRunStatus;
  trigger: string;
  waitUntil: string | null;
  error: string | null;
  tokensIn: number;
  tokensOut: number;
  startedAt: string;
  finishedAt: string | null;
  workflow: { name: string; project: WorkflowProjectRef | null };
  steps: { nodeId: string; nodeName: string; nodeType: string; status: WorkflowStepStatus; summary: string | null }[];
  _count: { steps: number };
}

export interface WorkflowRunStep {
  id: string;
  nodeId: string;
  nodeName: string;
  nodeType: string;
  status: WorkflowStepStatus;
  port: string | null;
  output: Record<string, unknown> | null;
  summary: string | null;
  error: string | null;
  attempt: number;
  waitUntil: string | null;
  tokensIn: number;
  tokensOut: number;
  startedAt: string;
  finishedAt: string | null;
  logs?: { id: string; kind: string; text: string; createdAt: string }[];
}

export interface WorkflowRunDetail {
  id: string;
  workflowId: string;
  status: WorkflowRunStatus;
  trigger: string;
  graph: { nodes: WorkflowNode[]; edges: WorkflowEdge[] };
  pending: string[];
  waitUntil: string | null;
  error: string | null;
  tokensIn: number;
  tokensOut: number;
  startedAt: string;
  finishedAt: string | null;
  steps: WorkflowRunStep[];
  workflow: { id: string; name: string; project: WorkflowProjectRef | null };
  parentRunId?: string | null;
}

export interface WorkflowAgendaItem {
  kind: 'workflow' | 'schedule' | 'wait';
  id: string;
  workflowId: string | null;
  name: string;
  project: WorkflowProjectRef | null;
  at: string;
  detail: string | null;
  nodes: WorkflowNode[] | null;
  repeat?: string;
  time?: string | null;
  weekday?: number | null;
  monthDay?: number | null;
}

export interface WorkflowTestResult {
  output: Record<string, unknown>;
  port: string;
  summary: string;
  tokens: number;
  dryRun?: boolean;
}
