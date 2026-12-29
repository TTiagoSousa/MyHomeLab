import { GMAIL_OPERATIONS, GMAIL_SENDS } from 'src/workflow/workflow.types';

type Access = 'read' | 'write';

/** O que um workflow faz quando corre: os passos que só correm com o sim dele e as permissões. */
export interface WorkflowNodeEffects {
  /** Os passos que enviam, apagam, desligam ou instalam ("nome (tipo operação)"). */
  risky: string[];
  /** As áreas das permissões do Jarvis que os passos usam. */
  requirements: [area: string, access: Access][];
}

/** Por tipo de nó: as operações que enviam, apagam, desligam ou não se desfazem. */
const RISKY_OPERATIONS: Record<string, string[]> = {
  gmail: [
    ...GMAIL_SENDS.filter((operation) => operation !== 'draft.create'),
    'message.trash',
    'thread.trash',
    'draft.delete',
    'label.delete',
  ],
  proxmox: ['guest.shutdown', 'guest.stop', 'snapshot.delete', 'disk.grow'],
  homeassistant: [
    'service.call',
    'event.fire',
    'config.save',
    'config.delete',
    'backup.delete',
    'backup.restore',
  ],
  opengym: ['routine.delete'],
  github: ['issue.close'],
  update: ['update.install'],
};

/** Por tipo de nó: a área das permissões que usa. */
const NODE_AREA: Record<string, string> = {
  proxmox: 'serverControl',
  homeassistant: 'homeAssistant',
  opengym: 'opengym',
  trek: 'trek',
  adguard: 'adguard',
  nextcloud: 'nextcloud',
  forgejo: 'forgejo',
  dispatcharr: 'dispatcharr',
  gametracker: 'gametracker',
  immich: 'immich',
  stirling: 'stirling',
  clickhouse: 'clickhouse',
  nginx: 'nginxProxyManager',
  coolify: 'coolify',
  pbs: 'backups',
  frigate: 'updates',
  jellyfin: 'jellyfin',
  mediaapp: 'updates',
  giteamirror: 'giteaMirror',
  github: 'github',
  zigbeedongle: 'homeAssistant',
  netbird: 'netbird',
  update: 'updates',
};

/** A última palavra das operações que só leem ("disks.list", "guest.status"…); o resto escreve. */
const READ_VERBS = new Set([
  'list',
  'get',
  'getMany',
  'info',
  'logs',
  'status',
  'check',
  'render',
  'events',
  'read',
  'current',
  'snapshot',
]);

const readsOnly = (operation: string) =>
  READ_VERBS.has(operation.split('.').pop() ?? '');

const stringOf = (value: unknown) => (typeof value === 'string' ? value : '');

/**
 * O que os nós de um workflow vão fazer: um workflow criado ou mudado pelo Jarvis corre
 * depois sem ele a ver, por isso as permissões e os cartões contam aqui como se fosse o
 * Jarvis a fazer cada passo.
 */
export function workflowNodeEffects(nodes: unknown): WorkflowNodeEffects {
  const effects: WorkflowNodeEffects = { risky: [], requirements: [] };
  if (!Array.isArray(nodes)) return effects;
  for (const node of nodes as Record<string, unknown>[]) {
    const type = stringOf(node?.type);
    const config = (node?.config ?? {}) as Record<string, unknown>;
    const operation = stringOf(config.operation);
    const name = stringOf(node?.name) || stringOf(node?.id) || type;
    if (RISKY_OPERATIONS[type]?.includes(operation)) {
      effects.risky.push(`${name} (${type} ${operation})`);
    }
    // O "Issue nova no GitHub" lê as issues do repositório.
    if (type === 'trigger' && config.mode === 'github') {
      effects.requirements.push(['github', 'read']);
      continue;
    }
    if (type === 'gmail') {
      const gmail =
        GMAIL_OPERATIONS[operation as keyof typeof GMAIL_OPERATIONS];
      if (GMAIL_SENDS.includes(operation)) {
        effects.requirements.push(['emailSend', 'write']);
      } else {
        effects.requirements.push(['email', gmail?.write ? 'write' : 'read']);
      }
      continue;
    }
    const area = NODE_AREA[type];
    if (area) {
      effects.requirements.push([
        area,
        readsOnly(operation) ? 'read' : 'write',
      ]);
    }
  }
  return effects;
}
