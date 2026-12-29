import { NodeResult, NodeType } from '../workflow.types';
import { NodeContext, NodeRunner } from './nodeContext';
import { resumeSendAndWait } from './runGmailMore';
import { runTrigger } from './runTrigger';
import { runGmail } from './runGmail';
import { runAi } from './runAi';
import { runAgent } from './runAgent';
import { runIf } from './runIf';
import { runFilter, runForEach, runStop, runSwitch } from './runFlow';
import { runBoard, runChat, runNotify, runTodo, runWait } from './runActions';
import { runSet } from './runSet';
import { runMerge } from './runMerge';
import { runSubworkflow } from './runSubworkflow';
import { runProxmox } from './runProxmox';
import { runHomeAssistant } from './runHomeAssistant';
import { runOpenGym } from './runOpenGym';
import { runTrek } from './runTrek';
import { runAdguard } from './runAdguard';
import { runNextcloud } from './runNextcloud';
import { runForgejo } from './runForgejo';
import { runDispatcharr } from './runDispatcharr';
import { runFrigate } from './runFrigate';
import { runJellyfin } from './runJellyfin';
import { runMediaApp } from './runMediaApp';
import { runGiteaMirror } from './runGiteaMirror';
import { runGithub } from './runGithub';
import { runZigbeeDongle } from './runZigbeeDongle';
import { runNetbird } from './runNetbird';
import { runGameTracker } from './runGameTracker';
import { runImmich } from './runImmich';
import { runStirling } from './runStirling';
import { runClickhouse } from './runClickhouse';
import { runNginx } from './runNginx';
import { runCoolify } from './runCoolify';
import { runPbs } from './runPbs';
import { runPing } from './runPing';
import { runDoc } from './runDoc';
import { resumeUpdate, runUpdate } from './runUpdate';
import { runCalendar } from './runCalendar';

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
  calendar: runCalendar,
  board: runBoard,
  forEach: runForEach,
  filter: runFilter,
  switch: runSwitch,
  stop: runStop,
  set: runSet,
  merge: runMerge,
  subworkflow: runSubworkflow,
  proxmox: runProxmox,
  homeassistant: runHomeAssistant,
  opengym: runOpenGym,
  trek: runTrek,
  adguard: runAdguard,
  nextcloud: runNextcloud,
  forgejo: runForgejo,
  dispatcharr: runDispatcharr,
  gametracker: runGameTracker,
  immich: runImmich,
  stirling: runStirling,
  clickhouse: runClickhouse,
  nginx: runNginx,
  coolify: runCoolify,
  pbs: runPbs,
  frigate: runFrigate,
  jellyfin: runJellyfin,
  mediaapp: runMediaApp,
  giteamirror: runGiteaMirror,
  github: runGithub,
  zigbeedongle: runZigbeeDongle,
  netbird: runNetbird,
  ping: runPing,
  doc: runDoc,
  update: runUpdate,
};

/**
 * Os nós que, ao acabar uma espera, voltam a correr para ver se já podem seguir (o
 * "Enviar e esperar pela resposta" e as fases de uma atualização). Devolvem null quando
 * o passo só esperava a hora.
 */
export async function resumeNode(
  context: NodeContext,
  saved: Record<string, unknown>,
  summary: string,
): Promise<NodeResult | null> {
  if (
    context.node.type === 'gmail' &&
    context.node.config.operation === 'message.sendAndWait'
  ) {
    return resumeSendAndWait(context, saved, summary);
  }
  if (context.node.type === 'update') return resumeUpdate(context, saved);
  return null;
}
