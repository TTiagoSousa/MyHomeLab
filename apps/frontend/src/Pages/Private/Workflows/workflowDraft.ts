import type { Workflow, WorkflowPayload, WorkflowSettingsPayload } from '../../../Hooks/Workflows/workflowTypes';

export interface Workflow_Draft {
  name: string;
  description: string;
  prompt: string;
  agentKey: string;
  projectId: string;
  docIds: string[];
  tagIds: string[];
  maxParallel: string;
  serial: boolean;
  maxSendsPerDay: string;
  maxTokensPerDay: string;
  quietFrom: string;
  quietTo: string;
  retentionDays: string;
  onErrorNotify: boolean;
  onErrorWorkflowId: string;
}

export const emptyDraft: Workflow_Draft = {
  name: '',
  description: '',
  prompt: '',
  agentKey: '',
  projectId: '',
  docIds: [],
  tagIds: [],
  maxParallel: '1',
  serial: false,
  maxSendsPerDay: '',
  maxTokensPerDay: '',
  quietFrom: '',
  quietTo: '',
  retentionDays: '',
  onErrorNotify: true,
  onErrorWorkflowId: '',
};

const numberText = (value: number | undefined) => (typeof value === 'number' ? String(value) : '');

export const draftFrom = (workflow: Workflow): Workflow_Draft => {
  const settings = workflow.settings ?? {};
  return {
    name: workflow.name,
    description: workflow.description,
    prompt: workflow.prompt,
    agentKey: workflow.agentKey ?? '',
    projectId: workflow.projectId ?? '',
    docIds: workflow.docIds,
    tagIds: workflow.tagIds ?? [],
    maxParallel: String(workflow.maxParallel),
    serial: settings.serial === true,
    maxSendsPerDay: numberText(settings.maxSendsPerDay),
    maxTokensPerDay: numberText(settings.maxTokensPerDay),
    quietFrom: settings.quietFrom ?? '',
    quietTo: settings.quietTo ?? '',
    retentionDays: numberText(settings.retentionDays),
    onErrorNotify: settings.onError?.notify !== false,
    onErrorWorkflowId: settings.onError?.workflowId ?? '',
  };
};

export const quietIncomplete = (draft: Workflow_Draft) => Boolean(draft.quietFrom) !== Boolean(draft.quietTo);

const draftSettings = (draft: Workflow_Draft): WorkflowSettingsPayload => {
  const quiet = Boolean(draft.quietFrom && draft.quietTo);
  return {
    maxSendsPerDay: draft.maxSendsPerDay.trim() !== '' ? Number(draft.maxSendsPerDay) : null,
    maxTokensPerDay: draft.maxTokensPerDay.trim() !== '' ? Number(draft.maxTokensPerDay) : null,
    quietFrom: quiet ? draft.quietFrom : null,
    quietTo: quiet ? draft.quietTo : null,
    retentionDays: draft.retentionDays.trim() !== '' ? Number(draft.retentionDays) : null,
    serial: draft.serial ? true : null,
    onError: { notify: draft.onErrorNotify, ...(draft.onErrorWorkflowId ? { workflowId: draft.onErrorWorkflowId } : {}) },
  };
};

export const draftPayload = (draft: Workflow_Draft): WorkflowPayload => ({
  name: draft.name.trim(),
  description: draft.description,
  prompt: draft.prompt,
  agentKey: draft.agentKey || null,
  projectId: draft.projectId || null,
  docIds: draft.docIds,
  tagIds: draft.tagIds,
  maxParallel: Number(draft.maxParallel) || 1,
  settings: draftSettings(draft),
});
