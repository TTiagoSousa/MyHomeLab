import { Diagram, DiagramNode } from '../structure.types';

export type PingState = 'up' | 'down' | 'stale';

/** O último resultado de um alvo de um passo "Ping", com o nome do workflow e se ainda vale. */
export interface PingResultView {
  workflowId: string;
  workflowName: string;
  nodeId: string;
  key: string;
  name: string;
  url: string;
  host: string;
  accountId: string | null;
  serverConnectionId: string | null;
  vmid: number | null;
  up: boolean;
  latencyMs: number | null;
  error: string | null;
  checkedAt: Date;
  /** Dentro do tempo (≈ 2 voltas do gatilho) e com o workflow ligado. */
  fresh: boolean;
}

export interface NodeStatus {
  state: PingState;
  latencyMs: number | null;
  error: string | null;
  checkedAt: Date;
  /** ping = um alvo desta caixa; manual = escolhido por ele; derived = pelas apps lá dentro. */
  via: 'ping' | 'manual' | 'derived';
  workflowId: string;
  workflowName: string;
  target: string;
  /** Nas derivadas: quantos alvos lá dentro respondem, de quantos. */
  upCount?: number;
  total?: number;
}

export interface TargetStatus {
  workflowId: string;
  workflowName: string;
  nodeId: string;
  key: string;
  name: string;
  url: string;
  state: PingState;
  latencyMs: number | null;
  error: string | null;
  checkedAt: Date;
  /** A caixa que mostra este alvo (null = nenhuma: fica à espera de ser ligado). */
  boxId: string | null;
  via: 'auto' | 'manual' | null;
}

export interface DiagramStatus {
  nodes: Record<string, NodeStatus>;
  targets: TargetStatus[];
}

/**
 * Os hosts (já em minúsculas, sem porta) dos routers e dos servidores desta casa e das apps
 * que estão na casa sem servidor (aparelhos como o SONOFF Dongle).
 */
export interface StatusHosts {
  routers: Map<string, string>;
  servers: Map<string, string>;
  apps?: Map<string, string>;
}

export const stateOf = (result: PingResultView): PingState =>
  !result.fresh ? 'stale' : result.up ? 'up' : 'down';

const resultId = (result: {
  workflowId: string;
  nodeId: string;
  key: string;
}) => `${result.workflowId}|${result.nodeId}|${result.key}`;

/** De vários alvos da mesma caixa vale o mais recente dos que ainda contam. */
function latest(results: PingResultView[]) {
  const fresh = results.filter((result) => result.fresh);
  const pool = fresh.length ? fresh : results;
  return pool.reduce<PingResultView | null>(
    (best, result) =>
      !best || result.checkedAt > best.checkedAt ? result : best,
    null,
  );
}

function fromResult(
  result: PingResultView,
  via: NodeStatus['via'],
): NodeStatus {
  return {
    state: stateOf(result),
    latencyMs: result.latencyMs,
    error: result.error,
    checkedAt: result.checkedAt,
    via,
    workflowId: result.workflowId,
    workflowName: result.workflowName,
    target: result.name,
  };
}

/** Um CT ou um servidor pelas apps lá dentro: verde se alguma responde, vermelho se nenhuma. */
function derived(results: PingResultView[]): NodeStatus | null {
  const newest = latest(results);
  if (!newest) return null;
  const fresh = results.filter((result) => result.fresh);
  const upCount = fresh.filter((result) => result.up).length;
  const state: PingState = !fresh.length ? 'stale' : upCount ? 'up' : 'down';
  const sample =
    state === 'down'
      ? (fresh.find((result) => !result.up) ?? newest)
      : (fresh.find((result) => result.up) ?? newest);
  return {
    ...fromResult(sample, 'derived'),
    state,
    upCount,
    total: fresh.length || results.length,
  };
}

/** Os resultados que uma caixa reconhece sozinha (pelo id da app, pela chave da base ou pelo host). */
function directMatches(
  node: DiagramNode,
  results: PingResultView[],
  hosts: StatusHosts,
) {
  if (!node.ref) return [];
  const { type, id } = node.ref;
  if (type === 'app') {
    const own = results.filter((result) => result.accountId === id);
    if (own.length) return own;
    // Um aparelho da casa (sem servidor) também se reconhece por um ping ao endereço dele.
    const host = hosts.apps?.get(id);
    return host
      ? results.filter((result) => !result.accountId && result.host === host)
      : [];
  }
  if (type === 'database')
    return results.filter((result) => result.key === `db:${id}`);
  const host =
    type === 'router'
      ? hosts.routers.get(id)
      : type === 'server'
        ? hosts.servers.get(id)
        : undefined;
  return host ? results.filter((result) => result.host === host) : [];
}

/**
 * O estado de cada caixa do diagrama, tirado dos últimos resultados dos passos "Ping":
 * 1. a ligação escolhida à mão (statusFrom);
 * 2. o que a caixa reconhece sozinha: a app pelo id, a base de dados pela chave
 *    ("db:<app>:<base>", do passo de ping às bases), o router e o servidor pelo host;
 * 3. CT/VM e servidores sem ping próprio, pelas apps que correm lá dentro.
 * Devolve também cada alvo e a caixa onde aparece (sem caixa = para ligar à mão).
 */
export function diagramStatus(
  diagram: Diagram,
  results: PingResultView[],
  hosts: StatusHosts,
): DiagramStatus {
  const byId = new Map(results.map((result) => [resultId(result), result]));
  const shownIn = new Map<string, { boxId: string; via: 'auto' | 'manual' }>();
  const nodes: Record<string, NodeStatus> = {};
  const show = (
    result: PingResultView,
    boxId: string,
    via: 'auto' | 'manual',
  ) => {
    const id = resultId(result);
    if (via === 'manual' || !shownIn.has(id)) shownIn.set(id, { boxId, via });
  };

  for (const node of diagram.nodes) {
    const manual = node.statusFrom ? byId.get(resultId(node.statusFrom)) : null;
    if (manual) {
      nodes[node.id] = fromResult(manual, 'manual');
      show(manual, node.id, 'manual');
      continue;
    }
    const matches = directMatches(node, results, hosts);
    const best = latest(matches);
    if (!best) continue;
    nodes[node.id] = fromResult(best, 'ping');
    for (const result of matches) show(result, node.id, 'auto');
  }

  for (const node of diagram.nodes) {
    if (nodes[node.id] || !node.ref) continue;
    let inside: PingResultView[] = [];
    if (node.ref.type === 'guest') {
      const [serverId, vmid] = node.ref.id.split(':');
      inside = results.filter(
        (result) =>
          result.serverConnectionId === serverId &&
          String(result.vmid) === vmid,
      );
    } else if (node.ref.type === 'server') {
      inside = results.filter(
        (result) => result.serverConnectionId === node.ref?.id,
      );
    }
    const status = derived(inside);
    if (!status) continue;
    nodes[node.id] = status;
    for (const result of inside) show(result, node.id, 'auto');
  }

  return {
    nodes,
    targets: results.map((result) => {
      const shown = shownIn.get(resultId(result));
      return {
        workflowId: result.workflowId,
        workflowName: result.workflowName,
        nodeId: result.nodeId,
        key: result.key,
        name: result.name,
        url: result.url,
        state: stateOf(result),
        latencyMs: result.latencyMs,
        error: result.error,
        checkedAt: result.checkedAt,
        boxId: shown?.boxId ?? null,
        via: shown?.via ?? null,
      };
    }),
  };
}
