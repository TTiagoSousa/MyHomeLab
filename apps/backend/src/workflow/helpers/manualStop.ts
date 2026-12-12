import { ProxmoxTaskEntry } from 'src/proxmox/proxmox.client';

const STARTS = ['vzstart', 'qmstart'];
const STOPS = ['vzshutdown', 'vzstop', 'qmshutdown', 'qmstop'];

export interface ManualStop {
  manual: boolean;
  reason: string;
  user: string | null;
  when: string | null;
  type: string | null;
}

/**
 * Se um CT ou VM foi desligado à mão: está parado e a última tarefa de ligar/desligar
 * foi um shutdown/stop pedido por uma pessoa (não por um token da API, como o do
 * MyHomeLab). Sem tarefa de paragem (caiu, o host reiniciou, ou desligaram por dentro)
 * não conta como manual.
 */
export function manualStop(
  status: string,
  tasks: ProxmoxTaskEntry[],
): ManualStop {
  const none = { user: null, when: null, type: null };
  if (status !== 'stopped') {
    return { manual: false, reason: `está ${status}`, ...none };
  }
  const last = [...tasks]
    .filter((task) => [...STARTS, ...STOPS].includes(task.type))
    .sort((a, b) => (b.starttime ?? 0) - (a.starttime ?? 0))[0];
  if (!last || STARTS.includes(last.type)) {
    return { manual: false, reason: 'parou sem ninguém o desligar', ...none };
  }
  const user = last.user ?? '';
  const when = last.starttime
    ? new Date(last.starttime * 1000).toISOString()
    : null;
  const byToken = Boolean(last.tokenid) || user.includes('!');
  return {
    manual: !byToken,
    reason: byToken
      ? `desligado por um token da API (${user})`
      : `desligado à mão por ${user || 'alguém'}`,
    user: user || null,
    when,
    type: last.type,
  };
}
