export type WorkflowNodeType = 'trigger' | 'gmail' | 'ai' | 'agent' | 'if' | 'wait' | 'notify' | 'chat' | 'todo' | 'calendar' | 'board' | 'forEach' | 'filter' | 'switch' | 'stop' | 'set' | 'merge' | 'subworkflow' | 'proxmox' | 'homeassistant' | 'opengym' | 'trek' | 'adguard' | 'nextcloud' | 'forgejo' | 'dispatcharr' | 'gametracker' | 'immich' | 'stirling' | 'clickhouse' | 'nginx' | 'coolify' | 'pbs' | 'frigate' | 'jellyfin' | 'mediaapp' | 'giteamirror' | 'github' | 'zigbeedongle' | 'netbird' | 'ping' | 'doc' | 'update';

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

export interface WorkflowOnError {
  notify?: boolean;
  workflowId?: string;
}

export interface WorkflowSettings {
  maxSendsPerDay?: number;
  maxTokensPerDay?: number;
  quietFrom?: string;
  quietTo?: string;
  retentionDays?: number;
  onError?: WorkflowOnError;
  serial?: boolean;
}

export interface WorkflowSettingsPayload {
  maxSendsPerDay?: number | null;
  maxTokensPerDay?: number | null;
  quietFrom?: string | null;
  quietTo?: string | null;
  retentionDays?: number | null;
  onError?: WorkflowOnError | null;
  serial?: boolean | null;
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
  tagIds: string[];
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

export interface WorkflowTag {
  id: string;
  name: string;
  icon: string;
}

export interface WorkflowTagPayload {
  name?: string;
  icon?: string;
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
  tagIds?: string[];
  nodes?: WorkflowNode[];
  edges?: WorkflowEdge[];
  enabled?: boolean;
  maxParallel?: number;
  settings?: WorkflowSettingsPayload;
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
  parentRunId: string | null;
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
  seed?: Record<string, Record<string, unknown>> | null;
  children?: WorkflowRunChild[];
}

export interface WorkflowRunChild {
  id: string;
  workflowId: string;
  status: WorkflowRunStatus;
  trigger: string;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
  nodeId: string | null;
  index: number | null;
  itemPreview: string | null;
  workflow: { name: string };
}

export interface WorkflowVersion {
  id: string;
  createdAt: string;
  createdBy: string;
  nodeCount: number;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

export interface WorkflowTemplate {
  key: string;
  name: string;
  description: string;
  nodes: Pick<WorkflowNode, 'id' | 'type' | 'config'>[];
}

export interface WorkflowSimulationStep {
  nodeId: string;
  nodeName: string;
  status: 'DONE' | 'FAILED';
  port: string | null;
  output: Record<string, unknown>;
  summary: string;
  error: string | null;
  dryRun: boolean;
  tokens: number;
}

export interface WorkflowSimulation {
  status: 'done' | 'failed';
  error: string | null;
  steps: WorkflowSimulationStep[];
}

export interface WorkflowAgendaItem {
  kind: 'workflow' | 'schedule' | 'wait' | 'cron';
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
