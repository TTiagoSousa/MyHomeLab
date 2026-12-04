import { NodeType } from '../workflow.types';
import { NodeRunner } from './nodeContext';
import { runTrigger } from './runTrigger';
import { runGmail } from './runGmail';
import { runAi } from './runAi';
import { runAgent } from './runAgent';
import { runIf } from './runIf';
import { runFilter, runForEach, runStop, runSwitch } from './runFlow';
import { runBoard, runChat, runNotify, runTodo, runWait } from './runActions';

/** O que o motor corre para cada tipo de nó. */
export const NODE_RUNNERS: Record<NodeType, NodeRunner> = {
  trigger: runTrigger,
  gmail: runGmail,
  ai: runAi,
  agent: runAgent,
  if: runIf,
  wait: runWait,
  notify: runNotify,
  chat: runChat,
  todo: runTodo,
  board: runBoard,
  forEach: runForEach,
  filter: runFilter,
  switch: runSwitch,
  stop: runStop,
};
