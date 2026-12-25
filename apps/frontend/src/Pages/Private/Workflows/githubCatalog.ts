export type Github_Group = 'issues' | 'code';

export type Github_Field = 'state' | 'labels' | 'limit' | 'number' | 'title' | 'body' | 'status' | 'branch';

interface Github_Operation {
  op: string;
  group: Github_Group;
  write: boolean;
  fields: Github_Field[];
  outputs: string[];
}

export const GITHUB_GROUPS: Github_Group[] = ['issues', 'code'];

export const GITHUB_STATES = ['open', 'closed', 'all'];

export const GITHUB_RUN_STATUSES = ['', 'failure', 'success', 'in_progress', 'queued', 'completed'];

export const GITHUB_OPERATIONS: Github_Operation[] = [
  { op: 'issues.list', group: 'issues', write: false, fields: ['state', 'labels', 'limit'], outputs: ['count', 'issues', 'text'] },
  { op: 'issue.get', group: 'issues', write: false, fields: ['number'], outputs: ['number', 'title', 'body', 'state', 'url', 'labels', 'author', 'createdAt', 'comments', 'text'] },
  { op: 'issue.create', group: 'issues', write: true, fields: ['title', 'body', 'labels'], outputs: ['number', 'url', 'title'] },
  { op: 'issue.comment', group: 'issues', write: true, fields: ['number', 'body'], outputs: ['number', 'url', 'commentId'] },
  { op: 'issue.close', group: 'issues', write: true, fields: ['number'], outputs: ['number', 'state', 'url'] },
  { op: 'issue.reopen', group: 'issues', write: true, fields: ['number'], outputs: ['number', 'state', 'url'] },
  { op: 'pulls.list', group: 'code', write: false, fields: ['state', 'limit'], outputs: ['count', 'pulls', 'text'] },
  { op: 'runs.list', group: 'code', write: false, fields: ['status', 'branch', 'limit'], outputs: ['count', 'runs', 'failed', 'text'] },
];

export const GITHUB_TRIGGER_OUTPUTS = ['number', 'title', 'body', 'url', 'labels', 'author', 'repo', 'createdAt', 'issue', 'accountId', 'date', 'time'];

export const githubOperation = (op: unknown) => GITHUB_OPERATIONS.find((item) => item.op === op) ?? GITHUB_OPERATIONS[0];

export const githubLimit = (op: string) => (op === 'runs.list' ? { fallback: 10, max: 50 } : { fallback: 30, max: 100 });
