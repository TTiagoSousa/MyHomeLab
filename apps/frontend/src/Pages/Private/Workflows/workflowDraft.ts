import type { Workflow, WorkflowPayload, WorkflowSettings } from '../../../Hooks/Workflows/workflowTypes';

export interface Workflow_Draft {
  name: string;
  description: string;
  prompt: string;
  agentKey: string;
  projectId: string;
  docIds: string[];
  maxParallel: string;
  maxSendsPerDay: string;
  quietFrom: string;
  quietTo: string;
  retentionDays: string;
}

export const emptyDraft: Workflow_Draft = {
  name: '',
  description: '',
  prompt: '',
  agentKey: '',
  projectId: '',
  docIds: [],
  maxParallel: '1',
  maxSendsPerDay: '',
  quietFrom: '',
  quietTo: '',
  retentionDays: '',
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
    maxParallel: String(workflow.maxParallel),
    maxSendsPerDay: numberText(settings.maxSendsPerDay),
    quietFrom: settings.quietFrom ?? '',
    quietTo: settings.quietTo ?? '',
    retentionDays: numberText(settings.retentionDays),
  };
};

const draftSettings = (draft: Workflow_Draft): WorkflowSettings => {
  const settings: WorkflowSettings = {};
  if (draft.maxSendsPerDay.trim() !== '') settings.maxSendsPerDay = Number(draft.maxSendsPerDay);
  if (draft.quietFrom && draft.quietTo) {
    settings.quietFrom = draft.quietFrom;
    settings.quietTo = draft.quietTo;
  }
  if (draft.retentionDays.trim() !== '') settings.retentionDays = Number(draft.retentionDays);
  return settings;
};

export const draftPayload = (draft: Workflow_Draft): WorkflowPayload => ({
  name: draft.name.trim(),
  description: draft.description,
  prompt: draft.prompt,
  agentKey: draft.agentKey || null,
  projectId: draft.projectId || null,
  docIds: draft.docIds,
  maxParallel: Number(draft.maxParallel) || 1,
  settings: draftSettings(draft),
});
