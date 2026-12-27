import { parseMcpBody } from 'src/coolify/coolify.client';
import { AppIntegrationError } from 'src/integrations/app-integration.error';
import {
  describeFetchError,
  htmlResponseError,
  looksLikeHtml,
} from 'src/integrations/app-fetch';

// O NetBird (VPN WireGuard em malha): a API de gestão em <endereço>/api/…, com um token
// pessoal (PAT) de um utilizador de serviço no cabeçalho "Authorization: Token <token>" (o
// "Bearer" é só para os tokens OAuth do IdP). Na cloud o endereço é https://api.netbird.io;
// num NetBird próprio é o do management (muitas vezes o mesmo do painel, na porta 443 ou
// 33073). O que o token pode fazer é o que o utilizador dele pode: para mudar, admin.
// Os PUT da API substituem o objeto todo: muda-se sempre a partir do que se leu.
// O próprio NetBird serve um MCP em <endereço>/api/mcp (Streamable HTTP, sem sessão), com o
// mesmo token como Bearer, quando está ligado (NB_MCP_ENABLED=true no management): ligado
// diretamente ao agente no Claude Code.

export interface NetbirdMcpTool {
  name: string;
  description?: string;
  annotations?: { readOnlyHint?: boolean };
}

export const NETBIRD_CLOUD_URL = 'https://api.netbird.io';

/** Tira o que se cola a mais: espaços, a barra do fim, um /api ou uma página do painel; sem protocolo, https. */
export const normalizeNetbirdUrl = (url: string) => {
  const trimmed = (url ?? '').trim() || NETBIRD_CLOUD_URL;
  const withProtocol = /^[a-z]+:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  const cleaned = withProtocol
    .replace(/[#?].*$/, '')
    .replace(/\/+$/, '')
    .replace(
      /\/(api|peers|groups|access-control|network-routes|networks|dns|setup-keys|settings|users|team|events|activity)(\/.*)?$/i,
      '',
    );
  const parsed = new URL(cleaned);
  // O painel da cloud (app.netbird.io) não é a API: a API é api.netbird.io.
  if (parsed.hostname.toLowerCase() === 'app.netbird.io') {
    return NETBIRD_CLOUD_URL;
  }
  return cleaned;
};

export interface NetbirdGroupRef {
  id: string;
  name: string;
  peers_count?: number;
  resources_count?: number;
  issued?: string;
}

export interface NetbirdPeer {
  id: string;
  name: string;
  ip: string;
  ipv6?: string | null;
  connection_ip?: string | null;
  connected: boolean;
  last_seen?: string | null;
  os?: string | null;
  kernel_version?: string | null;
  version?: string | null;
  groups?: NetbirdGroupRef[];
  ssh_enabled?: boolean;
  user_id?: string | null;
  hostname?: string | null;
  dns_label?: string | null;
  login_expiration_enabled?: boolean;
  login_expired?: boolean;
  last_login?: string | null;
  inactivity_expiration_enabled?: boolean;
  approval_required?: boolean;
  country_code?: string | null;
  city_name?: string | null;
  ephemeral?: boolean;
}

export interface NetbirdGroup extends NetbirdGroupRef {
  peers?: { id: string; name: string }[] | null;
  resources?: { id: string; type: string }[] | null;
}

export interface NetbirdPortRange {
  start: number;
  end: number;
}

export interface NetbirdResourceRef {
  id: string;
  type: string;
}

export interface NetbirdPolicyRule {
  id?: string;
  name: string;
  description?: string;
  enabled: boolean;
  action: string;
  bidirectional: boolean;
  protocol: string;
  ports?: string[] | null;
  port_ranges?: NetbirdPortRange[] | null;
  /** Nas respostas vêm os grupos; nos pedidos, os ids. */
  sources?: (NetbirdGroupRef | string)[] | null;
  destinations?: (NetbirdGroupRef | string)[] | null;
  sourceResource?: NetbirdResourceRef | null;
  destinationResource?: NetbirdResourceRef | null;
}

export interface NetbirdPolicy {
  id: string;
  name: string;
  description?: string;
  enabled: boolean;
  source_posture_checks?: string[] | null;
  rules: NetbirdPolicyRule[];
}

export interface NetbirdRoute {
  id: string;
  network_type?: string;
  description: string;
  network_id: string;
  enabled: boolean;
  peer?: string | null;
  peer_groups?: string[] | null;
  network?: string | null;
  domains?: string[] | null;
  metric: number;
  masquerade: boolean;
  groups: string[];
  keep_route?: boolean;
  access_control_groups?: string[] | null;
  skip_auto_apply?: boolean;
}

export interface NetbirdNetwork {
  id: string;
  name: string;
  description?: string | null;
  routers?: string[] | null;
  routing_peers_count?: number;
  resources?: string[] | null;
  policies?: string[] | null;
}

export interface NetbirdNetworkResource {
  id: string;
  name: string;
  description?: string | null;
  type?: string;
  address: string;
  enabled: boolean;
  groups?: (NetbirdGroupRef | string)[] | null;
}

export interface NetbirdNetworkRouter {
  id: string;
  peer?: string | null;
  peer_groups?: string[] | null;
  metric: number;
  masquerade: boolean;
  enabled: boolean;
}

export interface NetbirdNameserver {
  ip: string;
  ns_type: string;
  port: number;
}

export interface NetbirdNameserverGroup {
  id: string;
  name: string;
  description: string;
  nameservers: NetbirdNameserver[];
  enabled: boolean;
  groups: string[];
  primary: boolean;
  domains: string[];
  search_domains_enabled: boolean;
}

export interface NetbirdSetupKey {
  id: string;
  name: string;
  expires?: string | null;
  type: string;
  valid: boolean;
  revoked: boolean;
  used_times: number;
  last_used?: string | null;
  state?: string;
  auto_groups?: string[] | null;
  updated_at?: string | null;
  usage_limit?: number;
  ephemeral?: boolean;
  key?: string;
}

export interface NetbirdAccountSettings {
  peer_login_expiration_enabled: boolean;
  peer_login_expiration: number;
  peer_inactivity_expiration_enabled?: boolean;
  peer_inactivity_expiration?: number;
  regular_users_view_blocked?: boolean;
  peer_expose_enabled?: boolean;
  peer_expose_groups?: string[] | null;
  dns_domain?: string | null;
  network_range?: string | null;
  extra?: {
    peer_approval_enabled?: boolean;
    user_approval_required?: boolean;
    network_traffic_logs_enabled?: boolean;
    network_traffic_logs_groups?: string[] | null;
    network_traffic_packet_counter_enabled?: boolean;
  } | null;
  [key: string]: unknown;
}

export interface NetbirdAccount {
  id: string;
  domain?: string | null;
  created_at?: string | null;
  settings: NetbirdAccountSettings;
}

export interface NetbirdUser {
  id: string;
  email?: string | null;
  name?: string | null;
  role?: string;
  status?: string;
  is_service_user?: boolean;
}

export interface NetbirdEvent {
  id: number | string;
  timestamp: string;
  activity: string;
  activity_code?: string;
  initiator_id?: string;
  initiator_name?: string | null;
  initiator_email?: string | null;
  target_id?: string;
  meta?: Record<string, unknown> | null;
}

/** Uma chave de configuração nunca sai inteira das listas: só o início. */
export const maskSetupKey = (key: string | null | undefined) => {
  const text = (key ?? '').replace(/\*+$/, '');
  return text ? `${text.slice(0, 5)}****` : '';
};

/** Os ids de uma lista de grupos (vêm como objetos nas respostas e vão como ids nos pedidos). */
export const groupIds = (
  groups: (NetbirdGroupRef | string)[] | null | undefined,
): string[] =>
  (groups ?? [])
    .map((group) => (typeof group === 'string' ? group : group?.id))
    .filter((id): id is string => Boolean(id));

/** A política como o PUT a quer: as regras com os ids dos grupos, sem campos só de leitura. */
export function policyBody(policy: Omit<NetbirdPolicy, 'id'>) {
  return {
    name: policy.name,
    description: policy.description ?? '',
    enabled: policy.enabled,
    ...(policy.source_posture_checks?.length
      ? { source_posture_checks: policy.source_posture_checks }
      : {}),
    rules: policy.rules.map((rule) => ({
      ...(rule.id ? { id: rule.id } : {}),
      name: rule.name,
      description: rule.description ?? '',
      enabled: rule.enabled,
      action: rule.action,
      bidirectional: rule.bidirectional,
      protocol: rule.protocol,
      ...(rule.ports?.length ? { ports: rule.ports } : {}),
      ...(rule.port_ranges?.length ? { port_ranges: rule.port_ranges } : {}),
      ...(rule.sourceResource
        ? { sourceResource: rule.sourceResource }
        : { sources: groupIds(rule.sources) }),
      ...(rule.destinationResource
        ? { destinationResource: rule.destinationResource }
        : { destinations: groupIds(rule.destinations) }),
    })),
  };
}

/** A rota como o PUT a quer (sem o id nem o network_type, que são só de leitura). */
export function routeBody(route: Omit<NetbirdRoute, 'id'>) {
  return {
    description: route.description ?? '',
    network_id: route.network_id,
    enabled: route.enabled,
    metric: route.metric,
    masquerade: route.masquerade,
    groups: route.groups ?? [],
    keep_route: route.keep_route ?? false,
    ...(route.domains?.length
      ? { domains: route.domains }
      : { network: route.network }),
    ...(route.peer ? { peer: route.peer } : { peer_groups: route.peer_groups }),
    ...(route.access_control_groups?.length
      ? { access_control_groups: route.access_control_groups }
      : {}),
    ...(route.skip_auto_apply !== undefined
      ? { skip_auto_apply: route.skip_auto_apply }
      : {}),
  };
}

const TIMEOUT_MS = 20_000;

async function request<T>(
  baseUrl: string,
  token: string,
  path: string,
  what: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api${path}`, {
      method: init.method ?? 'GET',
      headers: {
        Authorization: `Token ${token}`,
        Accept: 'application/json',
        ...(init.body === undefined
          ? {}
          : { 'Content-Type': 'application/json' }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new AppIntegrationError(
      'APP_UNREACHABLE',
      `Não foi possível falar com o NetBird (${what}): ${describeFetchError(error)}`,
    );
  }
  const text = await response.text();
  if (response.ok && looksLikeHtml(text)) {
    throw htmlResponseError('NetBird', what);
  }
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    if (response.ok) {
      throw new AppIntegrationError(
        'APP_UNREACHABLE',
        `A resposta do NetBird não é JSON (${what}): este endereço é mesmo o da API de gestão do NetBird?`,
      );
    }
  }
  if (!response.ok) {
    const message =
      typeof (body as { message?: unknown } | null)?.message === 'string'
        ? (body as { message: string }).message
        : looksLikeHtml(text)
          ? ''
          : text.slice(0, 300);
    if (response.status === 401) {
      throw new AppIntegrationError(
        'APP_AUTH_FAILED',
        'O NetBird recusou o token (apagado, expirado ou errado). Cria outro no painel: Team → Service Users → o utilizador → Create Token.',
      );
    }
    if (response.status === 403) {
      throw new Error(
        `o token não tem permissão para ${what}: no painel do NetBird, o utilizador de serviço do token precisa do papel Admin (Team → Service Users). ${message}`.trim(),
      );
    }
    if (response.status === 404) {
      throw new Error(
        `o NetBird não encontrou ${what} (não existe, ou o endereço não é o da API de gestão)`,
      );
    }
    throw new Error(
      `o NetBird respondeu ${response.status} (${what})${message ? `: ${message}` : ''}`,
    );
  }
  return body as T;
}

const list = <T>(value: T[] | null | undefined) =>
  Array.isArray(value) ? value : [];

const id = (value: string, what: string) => {
  const text = (value ?? '').trim();
  if (!text || !/^[A-Za-z0-9_.:-]+$/.test(text)) {
    throw new Error(`falta o id ${what}`);
  }
  return encodeURIComponent(text);
};

export function createNetbirdClient(baseUrl: string, token: string) {
  const root = normalizeNetbirdUrl(baseUrl);
  const call = <T>(
    path: string,
    what: string,
    init?: { method?: string; body?: unknown },
  ) => request<T>(root, token, path, what, init);

  return {
    baseUrl: root,
    /** Quem é o dono do token (um utilizador de serviço, de preferência). */
    currentUser: () => call<NetbirdUser>('/users/current', 'o utilizador'),
    /** A conta do token (a API devolve sempre uma lista com uma só). */
    account: async () => {
      const accounts = list(
        await call<NetbirdAccount[]>('/accounts', 'a conta'),
      );
      if (!accounts.length) throw new Error('o NetBird não devolveu a conta');
      return accounts[0];
    },
    /** Muda as definições da conta: parte sempre das que estão (o PUT substitui-as todas). */
    updateAccountSettings: async (
      changes: Partial<NetbirdAccountSettings> & {
        extra?: Partial<NonNullable<NetbirdAccountSettings['extra']>>;
      },
    ) => {
      const current = list(
        await call<NetbirdAccount[]>('/accounts', 'a conta'),
      )[0];
      if (!current) throw new Error('o NetBird não devolveu a conta');
      const { extra, ...rest } = changes;
      const settings: NetbirdAccountSettings = {
        ...current.settings,
        ...rest,
        peer_inactivity_expiration_enabled:
          rest.peer_inactivity_expiration_enabled ??
          current.settings.peer_inactivity_expiration_enabled ??
          false,
        peer_inactivity_expiration:
          rest.peer_inactivity_expiration ??
          current.settings.peer_inactivity_expiration ??
          600,
        regular_users_view_blocked:
          current.settings.regular_users_view_blocked ?? true,
        peer_expose_enabled: current.settings.peer_expose_enabled ?? false,
        peer_expose_groups: current.settings.peer_expose_groups ?? [],
      };
      if (extra || current.settings.extra) {
        const before = current.settings.extra ?? {};
        settings.extra = {
          ...before,
          peer_approval_enabled: before.peer_approval_enabled ?? false,
          user_approval_required: before.user_approval_required ?? false,
          network_traffic_logs_enabled:
            before.network_traffic_logs_enabled ?? false,
          network_traffic_logs_groups: before.network_traffic_logs_groups ?? [],
          network_traffic_packet_counter_enabled:
            before.network_traffic_packet_counter_enabled ?? false,
          ...extra,
        };
      }
      return call<NetbirdAccount>(
        `/accounts/${id(current.id, 'da conta')}`,
        'mudar as definições da conta',
        { method: 'PUT', body: { settings } },
      );
    },

    peers: async () => list(await call<NetbirdPeer[]>('/peers', 'os peers')),
    peer: (peerId: string) =>
      call<NetbirdPeer>(`/peers/${id(peerId, 'do peer')}`, 'o peer'),
    /** Muda um peer: parte do que está (o PUT pede o nome, o SSH e as expirações). */
    updatePeer: async (
      peerId: string,
      changes: {
        name?: string;
        ssh_enabled?: boolean;
        login_expiration_enabled?: boolean;
        inactivity_expiration_enabled?: boolean;
        approval_required?: boolean;
      },
    ) => {
      const current = await call<NetbirdPeer>(
        `/peers/${id(peerId, 'do peer')}`,
        'o peer',
      );
      return call<NetbirdPeer>(
        `/peers/${id(peerId, 'do peer')}`,
        `mudar o peer ${current.name}`,
        {
          method: 'PUT',
          body: {
            name: changes.name ?? current.name,
            ssh_enabled: changes.ssh_enabled ?? current.ssh_enabled ?? false,
            login_expiration_enabled:
              changes.login_expiration_enabled ??
              current.login_expiration_enabled ??
              false,
            inactivity_expiration_enabled:
              changes.inactivity_expiration_enabled ??
              current.inactivity_expiration_enabled ??
              false,
            ...(changes.approval_required !== undefined
              ? { approval_required: changes.approval_required }
              : {}),
          },
        },
      );
    },
    deletePeer: (peerId: string) =>
      call<unknown>(`/peers/${id(peerId, 'do peer')}`, 'apagar o peer', {
        method: 'DELETE',
      }),

    groups: async () =>
      list(await call<NetbirdGroup[]>('/groups', 'os grupos')),
    group: (groupId: string) =>
      call<NetbirdGroup>(`/groups/${id(groupId, 'do grupo')}`, 'o grupo'),
    createGroup: (input: { name: string; peers?: string[] }) =>
      call<NetbirdGroup>('/groups', `criar o grupo ${input.name}`, {
        method: 'POST',
        body: { name: input.name, peers: input.peers ?? [] },
      }),
    /** Substitui o grupo: o nome e os peers; os recursos que tinha ficam. */
    updateGroup: async (
      groupId: string,
      input: { name: string; peers: string[] },
    ) => {
      const current = await call<NetbirdGroup>(
        `/groups/${id(groupId, 'do grupo')}`,
        'o grupo',
      );
      return call<NetbirdGroup>(
        `/groups/${id(groupId, 'do grupo')}`,
        `mudar o grupo ${current.name}`,
        {
          method: 'PUT',
          body: {
            name: input.name,
            peers: input.peers,
            ...(current.resources?.length
              ? {
                  resources: current.resources.map((item) => ({
                    id: item.id,
                    type: item.type,
                  })),
                }
              : {}),
          },
        },
      );
    },
    deleteGroup: (groupId: string) =>
      call<unknown>(`/groups/${id(groupId, 'do grupo')}`, 'apagar o grupo', {
        method: 'DELETE',
      }),

    policies: async () =>
      list(await call<NetbirdPolicy[]>('/policies', 'as políticas')),
    policy: (policyId: string) =>
      call<NetbirdPolicy>(
        `/policies/${id(policyId, 'da política')}`,
        'a política',
      ),
    createPolicy: (policy: Omit<NetbirdPolicy, 'id'>) =>
      call<NetbirdPolicy>('/policies', `criar a política ${policy.name}`, {
        method: 'POST',
        body: policyBody(policy),
      }),
    updatePolicy: (policyId: string, policy: Omit<NetbirdPolicy, 'id'>) =>
      call<NetbirdPolicy>(
        `/policies/${id(policyId, 'da política')}`,
        `mudar a política ${policy.name}`,
        { method: 'PUT', body: policyBody(policy) },
      ),
    deletePolicy: (policyId: string) =>
      call<unknown>(
        `/policies/${id(policyId, 'da política')}`,
        'apagar a política',
        { method: 'DELETE' },
      ),

    /** As rotas antigas (Network Routes; a API marca-as como obsoletas, mas continuam a correr). */
    routes: async () => list(await call<NetbirdRoute[]>('/routes', 'as rotas')),
    route: (routeId: string) =>
      call<NetbirdRoute>(`/routes/${id(routeId, 'da rota')}`, 'a rota'),
    createRoute: (route: Omit<NetbirdRoute, 'id'>) =>
      call<NetbirdRoute>('/routes', 'criar a rota', {
        method: 'POST',
        body: routeBody(route),
      }),
    updateRoute: (routeId: string, route: Omit<NetbirdRoute, 'id'>) =>
      call<NetbirdRoute>(`/routes/${id(routeId, 'da rota')}`, 'mudar a rota', {
        method: 'PUT',
        body: routeBody(route),
      }),

    /** As redes (Networks, o substituto das rotas): cada uma com recursos e routers. */
    networks: async () =>
      list(await call<NetbirdNetwork[]>('/networks', 'as redes')),
    createNetwork: (input: { name: string; description?: string }) =>
      call<NetbirdNetwork>('/networks', `criar a rede ${input.name}`, {
        method: 'POST',
        body: { name: input.name, description: input.description ?? '' },
      }),
    updateNetwork: (
      networkId: string,
      input: { name: string; description?: string },
    ) =>
      call<NetbirdNetwork>(
        `/networks/${id(networkId, 'da rede')}`,
        `mudar a rede ${input.name}`,
        {
          method: 'PUT',
          body: { name: input.name, description: input.description ?? '' },
        },
      ),
    networkResources: async (networkId: string) =>
      list(
        await call<NetbirdNetworkResource[]>(
          `/networks/${id(networkId, 'da rede')}/resources`,
          'os recursos da rede',
        ),
      ),
    saveNetworkResource: (
      networkId: string,
      resourceId: string | null,
      input: {
        name: string;
        description?: string;
        address: string;
        enabled: boolean;
        groups: string[];
      },
    ) =>
      call<NetbirdNetworkResource>(
        `/networks/${id(networkId, 'da rede')}/resources${resourceId ? `/${id(resourceId, 'do recurso')}` : ''}`,
        `${resourceId ? 'mudar' : 'criar'} o recurso ${input.name}`,
        {
          method: resourceId ? 'PUT' : 'POST',
          body: { ...input, description: input.description ?? '' },
        },
      ),
    networkRouters: async (networkId: string) =>
      list(
        await call<NetbirdNetworkRouter[]>(
          `/networks/${id(networkId, 'da rede')}/routers`,
          'os routers da rede',
        ),
      ),
    saveNetworkRouter: (
      networkId: string,
      routerId: string | null,
      input: {
        peer?: string | null;
        peer_groups?: string[] | null;
        metric: number;
        masquerade: boolean;
        enabled: boolean;
      },
    ) =>
      call<NetbirdNetworkRouter>(
        `/networks/${id(networkId, 'da rede')}/routers${routerId ? `/${id(routerId, 'do router')}` : ''}`,
        `${routerId ? 'mudar' : 'criar'} o router da rede`,
        {
          method: routerId ? 'PUT' : 'POST',
          body: {
            ...(input.peer
              ? { peer: input.peer }
              : { peer_groups: input.peer_groups ?? [] }),
            metric: input.metric,
            masquerade: input.masquerade,
            enabled: input.enabled,
          },
        },
      ),

    nameserverGroups: async () =>
      list(
        await call<NetbirdNameserverGroup[]>(
          '/dns/nameservers',
          'os servidores de DNS',
        ),
      ),
    nameserverGroup: (groupId: string) =>
      call<NetbirdNameserverGroup>(
        `/dns/nameservers/${id(groupId, 'do grupo de DNS')}`,
        'o grupo de DNS',
      ),
    updateNameserverGroup: (
      groupId: string,
      group: Omit<NetbirdNameserverGroup, 'id'>,
    ) =>
      call<NetbirdNameserverGroup>(
        `/dns/nameservers/${id(groupId, 'do grupo de DNS')}`,
        `mudar o DNS ${group.name}`,
        {
          method: 'PUT',
          body: {
            name: group.name,
            description: group.description ?? '',
            nameservers: group.nameservers,
            enabled: group.enabled,
            groups: group.groups ?? [],
            primary: group.primary,
            domains: group.domains ?? [],
            search_domains_enabled: group.search_domains_enabled,
          },
        },
      ),
    dnsSettings: async () => {
      const body = await call<{
        items?: { disabled_management_groups?: string[] };
        disabled_management_groups?: string[];
      }>('/dns/settings', 'as definições de DNS');
      return {
        disabled_management_groups:
          body?.items?.disabled_management_groups ??
          body?.disabled_management_groups ??
          [],
      };
    },

    /** As chaves de configuração, sempre com a chave mascarada. */
    setupKeys: async () =>
      list(
        await call<NetbirdSetupKey[]>(
          '/setup-keys',
          'as chaves de configuração',
        ),
      ).map((key) => ({ ...key, key: maskSetupKey(key.key) })),
    /** Cria uma chave: a resposta é a única vez em que a chave vem inteira. */
    createSetupKey: (input: {
      name: string;
      type: 'one-off' | 'reusable';
      expires_in: number;
      auto_groups: string[];
      usage_limit: number;
      ephemeral?: boolean;
    }) =>
      call<NetbirdSetupKey>('/setup-keys', `criar a chave ${input.name}`, {
        method: 'POST',
        body: input,
      }),
    /** Revoga uma chave (deixa de servir para juntar peers; os que já entraram ficam). */
    revokeSetupKey: async (keyId: string) => {
      const current = await call<NetbirdSetupKey>(
        `/setup-keys/${id(keyId, 'da chave')}`,
        'a chave',
      );
      const saved = await call<NetbirdSetupKey>(
        `/setup-keys/${id(keyId, 'da chave')}`,
        `revogar a chave ${current.name}`,
        {
          method: 'PUT',
          body: { revoked: true, auto_groups: current.auto_groups ?? [] },
        },
      );
      return { ...saved, key: maskSetupKey(saved?.key ?? current.key) };
    },

    /** O registo de auditoria (quem mudou o quê), os mais recentes primeiro. */
    auditEvents: async () =>
      list(await call<NetbirdEvent[]>('/events/audit', 'o registo de eventos'))
        .slice()
        .sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp))),
    /** As ferramentas do MCP do próprio NetBird; null quando está desligado ou não responde. */
    mcpTools: async (): Promise<NetbirdMcpTool[] | null> => {
      try {
        const response = await fetch(`${root}/api/mcp`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            Accept: 'application/json, text/event-stream',
          },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
          signal: AbortSignal.timeout(15_000),
        });
        if (!response.ok) return null;
        const body = parseMcpBody(await response.text());
        const result = body?.result as { tools?: NetbirdMcpTool[] } | undefined;
        return result?.tools?.length ? result.tools : null;
      } catch {
        return null;
      }
    },
    mcpUrl: () => `${root}/api/mcp`,
  };
}

export type NetbirdClient = ReturnType<typeof createNetbirdClient>;
