export type Chat_Step_Status = 'running' | 'done' | 'error' | 'waiting';

export interface Chat_Step {
  id: string;
  kind: 'text' | 'tool';
  agent: string;
  depth: number;
  text?: string;
  tool?: string;
  label?: string;
  input?: string;
  output?: string;
  status?: Chat_Step_Status;
  approvalId?: string;
  at: string;
}

export const mergeSteps = (current: Chat_Step[], changed: Chat_Step[]) => {
  if (!changed.length) return current;
  const byId = new Map(current.map((step) => [step.id, step]));
  for (const step of changed) byId.set(step.id, step);
  return [...byId.values()].sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
};
