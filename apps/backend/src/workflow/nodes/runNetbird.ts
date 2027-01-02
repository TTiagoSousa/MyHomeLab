import {
  ConnectedAccount,
  ConnectionProvider,
  NotificationKind,
} from 'src/generated/prisma/client/client';
import { refreshNetbirdAccount } from 'src/connected-account/helpers/refreshNetbirdAccount';
import { NetbirdPeerView } from 'src/netbird/netbirdStatus';
import { NetbirdOperation, netbirdOperation } from '../netbirdOperations';
import { NodeResult } from '../workflow.types';
import { NodeContext, NodeRunner, configText } from './nodeContext';

/**
 * O nó "NetBird", sem IA e só de leitura: o estado da VPN (peers, grupos, políticas, rotas)
 * e os peers ligados ou em baixo. "peers.check" abre um aviso por peer em baixo e fecha os
 * dos que voltaram; no NetBird nada muda.
 */

/** O NetBird escolhido (ou o único ligado). */
async function target(context: NodeContext) {
  const accounts = (
    await context.deps.accounts.findAllByUser(
      context.userId,
      ConnectionProvider.NETBIRD,
    )
  ).filter((account) => account.isActive && account.baseUrl);
  if (!accounts.length) {
    throw new Error(
      'Não há nenhum NetBird ligado. Liga-o em Apps ligadas → NetBird.',
    );
  }
  const chosen = configText(context, 'accountId');
  const account = chosen
    ? accounts.find((item) => item.id === chosen)
    : accounts.length === 1
      ? accounts[0]
      : undefined;
  if (!account) {
    throw new Error(
      chosen
        ? 'O NetBird escolhido já não está ligado: escolhe outro no passo.'
        : `Há ${accounts.length} NetBird ligados: escolhe um no passo.`,
    );
  }
  return account;
}

/** Os grupos do passo (nomes separados por vírgula); vazio = todos os peers. */
function inGroups(context: NodeContext, peers: NetbirdPeerView[]) {
  const wanted = configText(context, 'groups')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  if (!wanted.length) return peers;
  return peers.filter((peer) =>
    peer.groups.some((group) => wanted.includes(group.toLowerCase())),
  );
}

const peerLine = (peer: NetbirdPeerView) =>
  `${peer.name} (${peer.ip})${peer.connected ? '' : ` · visto ${peer.lastSeen ?? '?'}`}`;

async function statusGet(
  account: ConnectedAccount,
  context: NodeContext,
): Promise<NodeResult> {
  const status = await refreshNetbirdAccount(
    account.id,
    context.userId,
    context.deps.accounts,
  );
  const name = account.displayName ?? 'NetBird';
  const offline = status.peers.filter((peer) => !peer.connected);
  return {
    output: {
      name,
      peers: status.peers.length,
      online: status.peersOnline,
      offline: offline.length,
      offlinePeers: offline.map((peer) => peer.name),
      groups: status.groups.length,
      policies: status.policies.length,
      policiesEnabled: status.policies.filter((policy) => policy.enabled)
        .length,
      routes: status.routes.length,
      networks: status.networks.length,
      loginExpired: status.peers.filter((peer) => peer.loginExpired).length,
      approvalRequired: status.peers.filter((peer) => peer.approvalRequired)
        .length,
    },
    summary: `${name}: ${status.peersOnline}/${status.peers.length} peers ligados, ${status.policies.length} políticas`,
  };
}

async function peersList(
  account: ConnectedAccount,
  context: NodeContext,
): Promise<NodeResult> {
  const status = await refreshNetbirdAccount(
    account.id,
    context.userId,
    context.deps.accounts,
  );
  const filter = configText(context, 'filter') || 'all';
  const peers = inGroups(context, status.peers).filter((peer) =>
    filter === 'online'
      ? peer.connected
      : filter === 'offline'
        ? !peer.connected
        : true,
  );
  return {
    output: {
      count: peers.length,
      peers,
      names: peers.map((peer) => peer.name),
      text: peers.map(peerLine).join('\n'),
    },
    summary: `${peers.length} peers${filter === 'all' ? '' : filter === 'online' ? ' ligados' : ' em baixo'}`,
  };
}

/** Um aviso por peer em baixo (sem repetir); os que voltaram fecham o aviso deles. */
async function peersCheck(
  account: ConnectedAccount,
  context: NodeContext,
): Promise<NodeResult> {
  const status = await refreshNetbirdAccount(
    account.id,
    context.userId,
    context.deps.accounts,
  );
  const peers = inGroups(context, status.peers);
  const down = peers.filter((peer) => !peer.connected);
  const up = peers.filter((peer) => peer.connected);
  const subject = (peer: NetbirdPeerView) =>
    `netbird-peer:${account.id}:${peer.id}`;
  for (const peer of down) {
    await context.deps.notifications.openUserSubject({
      userId: context.userId,
      subject: subject(peer),
      kind: NotificationKind.SERVICE_DOWN,
      connectedAccountId: account.id,
      workflowId: context.workflow.id,
      title: `${peer.name} em baixo no NetBird`,
      message: [
        `Peer: ${peer.name} (${peer.ip})`,
        `Último contacto: ${peer.lastSeen ?? '?'}`,
        peer.groups.length ? `Grupos: ${peer.groups.join(', ')}` : '',
        `Visto pelo workflow «${context.workflow.name}».`,
      ]
        .filter(Boolean)
        .join('\n'),
    });
  }
  for (const peer of up) {
    await context.deps.notifications.resolveUserSubject(
      context.userId,
      subject(peer),
      NotificationKind.SERVICE_DOWN,
    );
  }
  return {
    output: {
      total: peers.length,
      downCount: down.length,
      down: down.map((peer) => peer.name),
      text: down.map(peerLine).join('\n'),
    },
    summary: down.length
      ? `em baixo: ${down.map((peer) => peer.name).join(', ')}`
      : `todos os ${peers.length} peers ligados`,
  };
}

const RUNNERS: Record<
  NetbirdOperation,
  (account: ConnectedAccount, context: NodeContext) => Promise<NodeResult>
> = {
  'status.get': statusGet,
  'peers.list': peersList,
  'peers.check': peersCheck,
};

/** "NetBird": a leitura escolhida no NetBird escolhido. */
export const runNetbird: NodeRunner = async (context) => {
  const operation = configText(context, 'operation') || 'status.get';
  if (!netbirdOperation(operation)) {
    throw new Error(
      `Escolhe a operação do NetBird ("${operation}" não existe).`,
    );
  }
  const account = await target(context);
  return RUNNERS[operation as NetbirdOperation](account, context);
};
