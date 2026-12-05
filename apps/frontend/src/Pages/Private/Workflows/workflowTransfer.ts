import type { Workflow, WorkflowEdge, WorkflowNode } from '../../../Hooks/Workflows/workflowTypes';
import type { Workflow_Draft } from './workflowDraft';

export const EXPORT_FORMAT = 'myhomelab-workflow';

const fileName = (name: string) =>
  `${
    name
      .normalize('NFD')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .toLowerCase() || 'workflow'
  }.json`;

export const exportWorkflow = (workflow: Workflow, draft: Workflow_Draft, nodes: WorkflowNode[], edges: WorkflowEdge[]) => {
  const { onError, ...settings } = workflow.settings ?? {};
  const exported = {
    format: EXPORT_FORMAT,
    version: 1,
    name: draft.name || workflow.name,
    description: draft.description,
    prompt: draft.prompt,
    agentKey: draft.agentKey || null,
    maxParallel: Number(draft.maxParallel) || 1,
    settings: { ...settings, onError: onError ? { notify: onError.notify !== false } : undefined },
    nodes,
    edges,
  };
  const blob = new Blob([JSON.stringify(exported, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName(exported.name);
  link.click();
  URL.revokeObjectURL(url);
};

export const readWorkflowFile = async (file: File): Promise<Record<string, unknown> | null> => {
  try {
    const parsed: unknown = JSON.parse(await file.text());
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    const record = parsed as Record<string, unknown>;
    return Array.isArray(record.nodes) ? record : null;
  } catch {
    return null;
  }
};
