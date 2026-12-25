import type { WorkflowSummary } from '../../../Hooks/Workflows/workflowTypes';
import { nodeKind } from './nodeCatalog';

export const FILTER_KEYS = ['project', 'tag', 'state', 'how', 'app'] as const;

export type Filter_Key = (typeof FILTER_KEYS)[number];

export type Workflow_Filters = Record<Filter_Key, string>;

export const STATE_FILTERS = ['on', 'off'] as const;

export const HOW_FILTERS = ['interval', 'schedule', 'column', 'gmail', 'github', 'called', 'manual'] as const;

export const triggerMode = (workflow: Pick<WorkflowSummary, 'nodes'>) => {
  const mode = workflow.nodes.find((node) => node.type === 'trigger')?.config.mode;
  return typeof mode === 'string' && mode ? mode : 'manual';
};

export const workflowApps = (workflow: Pick<WorkflowSummary, 'nodes'>) => [
  ...new Set(workflow.nodes.filter((node) => nodeKind(node.type) === 'app' || node.type === 'ping' || node.type === 'update').map((node) => node.type)),
];

export const matchesFilters = (workflow: WorkflowSummary, filters: Workflow_Filters, search = '') => {
  const project = filters.project;
  if (project && (project === 'none' ? workflow.projectId : workflow.projectId !== project)) return false;
  if (filters.tag && !(workflow.tagIds ?? []).includes(filters.tag)) return false;
  if (filters.state && workflow.enabled !== (filters.state === 'on')) return false;
  if (filters.how && triggerMode(workflow) !== filters.how) return false;
  if (filters.app && !workflowApps(workflow).some((type) => type === filters.app)) return false;
  const needle = search.trim().toLowerCase();
  return !needle || workflow.name.toLowerCase().includes(needle) || workflow.description.toLowerCase().includes(needle);
};

export const onlyProjectFilter = (filters: Workflow_Filters) => !filters.tag && !filters.state && !filters.how && !filters.app;
