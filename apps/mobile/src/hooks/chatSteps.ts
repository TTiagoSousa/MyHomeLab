import type { ChatStep } from '../api/types';

const stepNumber = (step: ChatStep) => Number(step.id.slice(1)) || 0;

export const mergeSteps = (current: ChatStep[], changed: ChatStep[]) => {
  if (!changed.length) return current;
  const byId = new Map(current.map((step) => [step.id, step]));
  for (const step of changed) byId.set(step.id, step);
  return [...byId.values()].sort((a, b) => stepNumber(a) - stepNumber(b));
};

export const workingSteps = (steps: ChatStep[]) => {
  const lastTool = steps.map((step) => step.kind).lastIndexOf('tool');
  return steps.filter((step, index) => step.kind === 'tool' || index < lastTool);
};

export const actionLine = (action: string) => action.replace(/^([^:]+): /, '$1 → ');
