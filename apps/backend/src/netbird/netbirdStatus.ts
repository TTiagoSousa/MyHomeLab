import { NetbirdClient, NetbirdPeer } from './netbird.client';

/** Um peer como a página e os agentes o mostram. */
export interface NetbirdPeerView {
  id: string;
  name: string;
  hostname: string | null;
  ip: string;
  connected: boolean;
  lastSeen: string | null;
  os: string | null;
  version: string | null;
  groups: string[];
  sshEnabled: boolean;
  loginExpirationEnabled: boolean;
  loginExpired: boolean;
  approvalRequired: boolean;
}

export const peerView = (peer: NetbirdPeer): NetbirdPeerView => ({
  id: peer.id,
  name: peer.name,
  hostname: peer.hostname ?? null,
  ip: peer.ip,
  connected: Boolean(peer.connected),
  lastSeen: peer.last_seen ?? null,
  os: peer.os ?? null,
  version: peer.version ?? null,
  groups: (peer.groups ?? []).map((group) => group.name).filter(Boolean),
  sshEnabled: Boolean(peer.ssh_enabled),
  loginExpirationEnabled: Boolean(peer.login_expiration_enabled),
  loginExpired: Boolean(peer.login_expired),
  approvalRequired: Boolean(peer.approval_required),
});

/** Uma leitura que falha (o token sem permissão para essa parte) não deita o resto abaixo. */
const optional = <T>(work: Promise<T>, fallback: T) =>
  work.catch(() => fallback);

/**
 * O NetBird visto agora: os peers (ligados ou não), os grupos, as políticas, as rotas e as
 * redes, o DNS e as definições da conta que contam (expiração do login e aprovação de
 * peers). Os peers e a conta têm de dar; o resto, se o token não chegar lá, fica vazio.
 */
export async function readNetbirdStatus(client: NetbirdClient) {
  const [user, account, peers] = await Promise.all([
    optional(client.currentUser(), null),
    client.account(),
    client.peers(),
  ]);
  const [groups, policies, routes, networks, nameservers, setupKeys] =
    await Promise.all([
      optional(client.groups(), []),
      optional(client.policies(), []),
      optional(client.routes(), []),
      optional(client.networks(), []),
      optional(client.nameserverGroups(), []),
      optional(client.setupKeys(), []),
    ]);
  const groupName = new Map(groups.map((group) => [group.id, group.name]));
  const names = (ids: string[] | null | undefined) =>
    (ids ?? []).map((item) => groupName.get(item) ?? item);
  const peerName = new Map(peers.map((peer) => [peer.id, peer.name]));
  const views = peers
    .map(peerView)
    .sort(
      (a, b) =>
        Number(b.connected) - Number(a.connected) ||
        a.name.localeCompare(b.name),
    );
  const settings = account.settings ?? {};
  return {
    checkedAt: new Date().toISOString(),
    user: user
      ? {
          name: user.name ?? null,
          email: user.email ?? null,
          role: user.role ?? null,
          serviceUser: Boolean(user.is_service_user),
        }
      : null,
    account: {
      id: account.id,
      domain: account.domain ?? null,
      dnsDomain: settings.dns_domain ?? null,
      networkRange: settings.network_range ?? null,
      peerLoginExpirationEnabled: Boolean(
        settings.peer_login_expiration_enabled,
      ),
      peerLoginExpirationHours: settings.peer_login_expiration
        ? Math.round(settings.peer_login_expiration / 3600)
        : null,
      peerInactivityExpirationEnabled: Boolean(
        settings.peer_inactivity_expiration_enabled,
      ),
      peerApprovalEnabled: settings.extra?.peer_approval_enabled ?? null,
    },
    peers: views,
    peersOnline: views.filter((peer) => peer.connected).length,
    groups: groups
      .map((group) => ({
        id: group.id,
        name: group.name,
        peers: group.peers_count ?? group.peers?.length ?? 0,
        resources: group.resources_count ?? group.resources?.length ?? 0,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    policies: policies.map((policy) => ({
      id: policy.id,
      name: policy.name,
      enabled: policy.enabled,
      rules: policy.rules.length,
      description: policy.description ?? '',
    })),
    routes: routes.map((route) => ({
      id: route.id,
      networkId: route.network_id,
      description: route.description ?? '',
      target: route.domains?.length
        ? route.domains.join(', ')
        : (route.network ?? ''),
      enabled: route.enabled,
      via: route.peer
        ? (peerName.get(route.peer) ?? route.peer)
        : names(route.peer_groups).join(', '),
      groups: names(route.groups),
    })),
    networks: networks.map((network) => ({
      id: network.id,
      name: network.name,
      description: network.description ?? '',
      resources: network.resources?.length ?? 0,
      routers: network.routers?.length ?? 0,
      routingPeers: network.routing_peers_count ?? 0,
    })),
    nameserverGroups: nameservers.length,
    setupKeys: setupKeys.filter((key) => key.valid && !key.revoked).length,
  };
}

export type NetbirdStatus = Awaited<ReturnType<typeof readNetbirdStatus>>;
