import { AgentTool } from '../claude-agent.client';
import { AgentContext } from '../agents/agent-context';
import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import {
  NetbirdClient,
  NetbirdGroup,
  NetbirdNameserver,
  NetbirdNetworkResource,
  NetbirdNetworkRouter,
  NetbirdPeer,
  NetbirdPolicy,
  NetbirdPolicyRule,
  NetbirdRoute,
  createNetbirdClient,
  groupIds,
  maskSetupKey,
} from 'src/netbird/netbird.client';
import { readNetbirdStatus } from 'src/netbird/netbirdStatus';
import { lisbonStamp } from 'src/utils/lisbonTime';

// As ferramentas do NetBird (a VPN). Ler é livre; tudo o que muda passa pelo cartão do chat
// (unattendedTools: CHAT_CARD, e toolRule: ALWAYS_ASK) e nunca corre sem ele a ver. Uma
// política ou uma rota errada pode cortar o acesso ao próprio MyHomeLab: as descrições dizem-no.

const fold = (text: string) => text.trim().toLowerCase();

const ACCOUNT = {
  type: 'string' as const,
  description: 'O NetBird ligado (o nome). Omite quando só há um.',
};

const REASON = {
  type: 'string' as const,
  description:
    'Porquê, numa frase (aparece no cartão que ele aprova, com o que muda).',
};

const PEER = {
  type: 'string' as const,
  description: 'O peer: o nome, o hostname, o IP do NetBird ou o id.',
};

const GROUP = {
  type: 'string' as const,
  description: 'O grupo: o nome ou o id.',
};

const GROUP_LIST = (description: string) => ({
  type: 'array' as const,
  items: { type: 'string' as const },
  description: `${description} (nomes ou ids dos grupos).`,
});

const PEER_LIST = (description: string) => ({
  type: 'array' as const,
  items: { type: 'string' as const },
  description: `${description} (nomes, hostnames, IPs do NetBird ou ids dos peers).`,
});

const accountLabel = (account: ConnectedAccount) =>
  account.displayName ?? account.baseUrl ?? 'NetBird';

/** O NetBird a usar: o único, ou o que bate com o nome. */
export async function netbirdTarget(
  context: AgentContext,
  wanted?: string,
): Promise<ConnectedAccount | string> {
  const accounts = (
    await context.connectedAccountRepository.findAllByUser(
      context.userId,
      ConnectionProvider.NETBIRD,
    )
  ).filter(
    (account) => account.isActive && account.accessToken && account.baseUrl,
  );
  if (!accounts.length) {
    return 'Não há nenhum NetBird ligado. Liga-o em Apps ligadas → NetBird.';
  }
  const matches = wanted?.trim()
    ? accounts.filter((account) =>
        fold(accountLabel(account)).includes(fold(wanted)),
      )
    : accounts;
  if (matches.length !== 1) {
    return `Diz qual o NetBird: ${accounts.map(accountLabel).join(', ')}.`;
  }
  return matches[0];
}

/** O único que bate (pelo id, depois pelo nome exato, depois por parte do nome); senão, erro. */
function pick<T>(
  items: T[],
  wanted: string | undefined,
  keys: (item: T) => (string | null | undefined)[],
  what: string,
  label: (item: T) => string,
): T {
  const text = fold(wanted ?? '');
  if (!text) throw new Error(`diz ${what}`);
  const exact = items.filter((item) =>
    keys(item).some((key) => key && fold(key) === text),
  );
  if (exact.length === 1) return exact[0];
  const partial = exact.length
    ? exact
    : items.filter((item) =>
        keys(item).some((key) => key && fold(key).includes(text)),
      );
  if (partial.length === 1) return partial[0];
  if (!partial.length) throw new Error(`não encontrei ${what} «${wanted}»`);
  throw new Error(
    `há mais de um para «${wanted}»: ${partial.slice(0, 10).map(label).join(', ')}`,
  );
}

const findPeer = (peers: NetbirdPeer[], wanted?: string) =>
  pick(
    peers,
    wanted,
    (peer) => [peer.id, peer.name, peer.hostname, peer.ip, peer.dns_label],
    'o peer',
    (peer) => `${peer.name} (${peer.ip})`,
  );

const findGroup = (groups: NetbirdGroup[], wanted?: string) =>
  pick(
    groups,
    wanted,
    (group) => [group.id, group.name],
    'o grupo',
    (group) => group.name,
  );

const findPolicy = (policies: NetbirdPolicy[], wanted?: string) =>
  pick(
    policies,
    wanted,
    (policy) => [policy.id, policy.name],
    'a política',
    (policy) => policy.name,
  );

const findRoute = (routes: NetbirdRoute[], wanted?: string) =>
  pick(
    routes,
    wanted,
    (route) => [route.id, route.network_id, route.description, route.network],
    'a rota',
    (route) =>
      `${route.network_id} (${route.network ?? route.domains?.join(', ') ?? ''})`,
  );

/** Os ids dos grupos pedidos (pelo nome ou pelo id); um que não existe é um erro. */
const resolveGroups = (groups: NetbirdGroup[], wanted: unknown) =>
  (Array.isArray(wanted) ? wanted : typeof wanted === 'string' ? [wanted] : [])
    .map((item) => String(item).trim())
    .filter(Boolean)
    .map((item) => findGroup(groups, item).id);

const resolvePeers = (peers: NetbirdPeer[], wanted: unknown) =>
  (Array.isArray(wanted) ? wanted : typeof wanted === 'string' ? [wanted] : [])
    .map((item) => String(item).trim())
    .filter(Boolean)
    .map((item) => findPeer(peers, item).id);

const yesNo = (value: boolean | undefined | null) =>
  value === undefined || value === null ? '?' : value ? 'sim' : 'não';

const peerLine = (peer: NetbirdPeer) =>
  `- ${peer.name}${peer.hostname && peer.hostname !== peer.name ? ` (${peer.hostname})` : ''} — ${peer.ip}, ${peer.connected ? 'ligado' : `desligado, visto ${lisbonStamp(peer.last_seen, '?')}`}, ${peer.os ?? '?'}, NetBird ${peer.version ?? '?'}, grupos: ${(peer.groups ?? []).map((group) => group.name).join(', ') || '—'}${peer.ssh_enabled ? ', SSH ligado' : ''}${peer.login_expired ? ', LOGIN EXPIRADO' : ''}${peer.approval_required ? ', À ESPERA DE APROVAÇÃO' : ''} [id ${peer.id}]`;

/** Os nomes dos grupos de uma lista de ids (ou de objetos). */
const groupNames = (
  groups: NetbirdGroup[],
  list: (string | { id: string; name?: string })[] | null | undefined,
) => {
  const byId = new Map(groups.map((group) => [group.id, group.name]));
  return (list ?? [])
    .map((item) =>
      typeof item === 'string'
        ? (byId.get(item) ?? item)
        : (item.name ?? byId.get(item.id) ?? item.id),
    )
    .join(', ');
};

const ruleLine = (groups: NetbirdGroup[], rule: NetbirdPolicyRule) =>
  `  · ${rule.name}: ${rule.sourceResource ? `recurso ${rule.sourceResource.id}` : groupNames(groups, rule.sources) || '—'} ${rule.bidirectional ? '⇄' : '→'} ${rule.destinationResource ? `recurso ${rule.destinationResource.id}` : groupNames(groups, rule.destinations) || '—'}, ${rule.action}, ${rule.protocol}${rule.ports?.length ? ` portas ${rule.ports.join(',')}` : ''}${rule.port_ranges?.length ? ` portas ${rule.port_ranges.map((range) => `${range.start}-${range.end}`).join(',')}` : ''}${rule.enabled ? '' : ' (desligada)'}`;

const PROTOCOLS = ['all', 'tcp', 'udp', 'icmp'];

interface RuleInput {
  name?: string;
  description?: string;
  enabled?: boolean;
  action?: string;
  bidirectional?: boolean;
  protocol?: string;
  ports?: (string | number)[];
  sources?: string[];
  destinations?: string[];
}

/** Uma regra pedida pelo agente, com os grupos já em ids. */
function ruleFrom(
  groups: NetbirdGroup[],
  input: RuleInput,
  fallbackName: string,
): NetbirdPolicyRule {
  const protocol = fold(input.protocol ?? 'all');
  if (!PROTOCOLS.includes(protocol)) {
    throw new Error(`o protocolo é ${PROTOCOLS.join(', ')}`);
  }
  const action = fold(input.action ?? 'accept');
  if (action !== 'accept' && action !== 'drop') {
    throw new Error('a ação é accept ou drop');
  }
  const sources = resolveGroups(groups, input.sources);
  const destinations = resolveGroups(groups, input.destinations);
  if (!sources.length || !destinations.length) {
    throw new Error('cada regra precisa de sources e destinations (grupos)');
  }
  const ports = (input.ports ?? []).map((port) => String(port).trim());
  if (ports.length && (protocol === 'all' || protocol === 'icmp')) {
    throw new Error('as portas só valem com tcp ou udp');
  }
  return {
    name: input.name?.trim() || fallbackName,
    description: input.description ?? '',
    enabled: input.enabled ?? true,
    action,
    bidirectional: input.bidirectional ?? true,
    protocol,
    ...(ports.length ? { ports } : {}),
    sources,
    destinations,
  };
}

/** "1.1.1.1" ou "1.1.1.1:53" → um servidor de DNS (UDP, porta 53 por omissão). */
const nameserverFrom = (text: string): NetbirdNameserver => {
  const match = /^\[?([0-9a-fA-F.:]+?)\]?(?::(\d+))?$/.exec(text.trim());
  if (!match) throw new Error(`«${text}» não é um IP de servidor de DNS`);
  return { ip: match[1], ns_type: 'udp', port: Number(match[2] ?? 53) };
};

const LOCKOUT =
  'Cuidado: uma regra errada pode cortar o acesso ao MyHomeLab e aos servidores pela VPN.';

export function buildNetbirdTools(context: AgentContext): AgentTool[] {
  const run =
    <T>(
      work: (
        netbird: NetbirdClient,
        input: T,
        account: ConnectedAccount,
      ) => Promise<string>,
    ) =>
    async (input: T & { account?: string }) => {
      const account = await netbirdTarget(context, input.account);
      if (typeof account === 'string') return account;
      try {
        return await work(
          createNetbirdClient(account.baseUrl ?? '', account.accessToken ?? ''),
          input,
          account,
        );
      } catch (error) {
        return `Falhou: ${error instanceof Error ? error.message : String(error)}`;
      }
    };

  return [
    {
      name: 'netbird_overview',
      description:
        'O NetBird ligado (a VPN): de quem é o token, quantos peers estão ligados, os desligados, os que têm o login expirado ou esperam aprovação, quantos grupos, políticas, rotas, redes e servidores de DNS há, e as definições da conta (expiração do login, aprovação de peers). Ponto de partida.',
      inputSchema: { type: 'object', properties: { account: ACCOUNT } },
      handler: run(async (netbird, _input, account) => {
        const status = await readNetbirdStatus(netbird);
        const offline = status.peers.filter((peer) => !peer.connected);
        const expired = status.peers.filter((peer) => peer.loginExpired);
        const waiting = status.peers.filter((peer) => peer.approvalRequired);
        return [
          `NetBird «${accountLabel(account)}» (${netbird.baseUrl})${status.user ? `, token de ${status.user.name ?? status.user.email ?? '?'}${status.user.serviceUser ? ' (utilizador de serviço)' : ''}, papel ${status.user.role ?? '?'}` : ''}.`,
          `Peers: ${status.peersOnline} de ${status.peers.length} ligados.`,
          offline.length
            ? `Desligados: ${offline.map((peer) => `${peer.name} (visto ${lisbonStamp(peer.lastSeen, '?')})`).join(', ')}.`
            : '',
          expired.length
            ? `Login expirado: ${expired.map((peer) => peer.name).join(', ')}.`
            : '',
          waiting.length
            ? `À espera de aprovação: ${waiting.map((peer) => peer.name).join(', ')}.`
            : '',
          `${status.groups.length} grupos, ${status.policies.length} políticas (${status.policies.filter((policy) => !policy.enabled).length} desligadas), ${status.routes.length} rotas, ${status.networks.length} redes, ${status.nameserverGroups} grupos de DNS, ${status.setupKeys} chaves de configuração válidas.`,
          `Conta: expiração do login ${status.account.peerLoginExpirationEnabled ? `ligada (${status.account.peerLoginExpirationHours ?? '?'} h)` : 'desligada'}, aprovação de peers ${yesNo(status.account.peerApprovalEnabled)}${status.account.dnsDomain ? `, domínio DNS ${status.account.dnsDomain}` : ''}${status.account.networkRange ? `, rede ${status.account.networkRange}` : ''}.`,
        ]
          .filter(Boolean)
          .join('\n');
      }),
    },
    {
      name: 'netbird_peers',
      description:
        'Os peers do NetBird (as máquinas na VPN): o IP do NetBird, ligado ou não e quando foi visto, o sistema, a versão do NetBird, os grupos, o SSH, o login expirado e a aprovação. Filtra por ligados/desligados, por grupo ou por texto.',
      inputSchema: {
        type: 'object',
        properties: {
          filter: { type: 'string', enum: ['all', 'online', 'offline'] },
          group: GROUP,
          search: { type: 'string', description: 'Parte do nome ou do IP.' },
          account: ACCOUNT,
        },
      },
      handler: run(
        async (
          netbird,
          input: { filter?: string; group?: string; search?: string },
        ) => {
          const peers = (await netbird.peers()).filter(
            (peer) =>
              (input.filter !== 'online' || peer.connected) &&
              (input.filter !== 'offline' || !peer.connected) &&
              (!input.group?.trim() ||
                (peer.groups ?? []).some(
                  (group) =>
                    fold(group.name) === fold(input.group!) ||
                    group.id === input.group!.trim(),
                )) &&
              (!input.search?.trim() ||
                [peer.name, peer.hostname, peer.ip].some(
                  (value) => value && fold(value).includes(fold(input.search!)),
                )),
          );
          if (!peers.length) return 'Nenhum peer com esse filtro.';
          return [
            `${peers.length} peers (${peers.filter((peer) => peer.connected).length} ligados):`,
            ...peers
              .sort(
                (a, b) =>
                  Number(b.connected) - Number(a.connected) ||
                  a.name.localeCompare(b.name),
              )
              .map(peerLine),
          ].join('\n');
        },
      ),
    },
    {
      name: 'netbird_groups',
      description:
        'Os grupos do NetBird: quantos peers e recursos tem cada um e os nomes dos peers. As políticas e as rotas usam grupos.',
      inputSchema: { type: 'object', properties: { account: ACCOUNT } },
      handler: run(async (netbird) => {
        const groups = await netbird.groups();
        if (!groups.length) return 'Não há grupos.';
        return groups
          .sort((a, b) => a.name.localeCompare(b.name))
          .map(
            (group) =>
              `- ${group.name}: ${group.peers_count ?? group.peers?.length ?? 0} peers${group.resources_count ? `, ${group.resources_count} recursos` : ''}${group.peers?.length ? ` (${group.peers.map((peer) => peer.name).join(', ')})` : ''}${group.issued && group.issued !== 'api' ? ` · ${group.issued}` : ''} [id ${group.id}]`,
          )
          .join('\n');
      }),
    },
    {
      name: 'netbird_policies',
      description:
        'As políticas de acesso do NetBird (quem chega a quem): cada uma ligada ou não e as regras (grupos de origem → destino, protocolo, portas, accept/drop).',
      inputSchema: { type: 'object', properties: { account: ACCOUNT } },
      handler: run(async (netbird) => {
        const [policies, groups] = await Promise.all([
          netbird.policies(),
          netbird.groups().catch(() => [] as NetbirdGroup[]),
        ]);
        if (!policies.length)
          return 'Não há políticas (nenhum peer chega a outro).';
        return policies
          .map((policy) =>
            [
              `- ${policy.name} — ${policy.enabled ? 'ligada' : 'DESLIGADA'}${policy.description ? ` — ${policy.description}` : ''} [id ${policy.id}]`,
              ...policy.rules.map((rule) => ruleLine(groups, rule)),
            ].join('\n'),
          )
          .join('\n');
      }),
    },
    {
      name: 'netbird_routes',
      description:
        'As rotas do NetBird: as Networks (redes com recursos — IPs, sub-redes ou domínios — e os routers que lá chegam) e as rotas antigas (Network Routes: a sub-rede ou os domínios, o peer ou os grupos de peers que encaminham, e os grupos que as recebem).',
      inputSchema: { type: 'object', properties: { account: ACCOUNT } },
      handler: run(async (netbird) => {
        const [routes, networks, groups, peers] = await Promise.all([
          netbird.routes().catch(() => [] as NetbirdRoute[]),
          netbird.networks().catch(() => []),
          netbird.groups().catch(() => [] as NetbirdGroup[]),
          netbird.peers().catch(() => [] as NetbirdPeer[]),
        ]);
        const peerName = new Map(peers.map((peer) => [peer.id, peer.name]));
        const lines: string[] = [];
        for (const network of networks) {
          const [resources, routers] = await Promise.all([
            netbird
              .networkResources(network.id)
              .catch(() => [] as NetbirdNetworkResource[]),
            netbird
              .networkRouters(network.id)
              .catch(() => [] as NetbirdNetworkRouter[]),
          ]);
          lines.push(
            `- Rede ${network.name}${network.description ? ` — ${network.description}` : ''} [id ${network.id}]`,
            ...resources.map(
              (resource) =>
                `  · recurso ${resource.name}: ${resource.address}${resource.enabled ? '' : ' (desligado)'}, grupos ${groupNames(groups, groupIds(resource.groups)) || '—'} [id ${resource.id}]`,
            ),
            ...routers.map(
              (router) =>
                `  · router ${router.peer ? (peerName.get(router.peer) ?? router.peer) : `grupos ${groupNames(groups, router.peer_groups)}`}, métrica ${router.metric}${router.masquerade ? ', masquerade' : ''}${router.enabled ? '' : ' (desligado)'} [id ${router.id}]`,
            ),
          );
        }
        for (const route of routes) {
          lines.push(
            `- Rota ${route.network_id}: ${route.domains?.length ? route.domains.join(', ') : (route.network ?? '?')} via ${route.peer ? (peerName.get(route.peer) ?? route.peer) : `grupos ${groupNames(groups, route.peer_groups)}`}, para ${groupNames(groups, route.groups) || '—'}, métrica ${route.metric}${route.masquerade ? ', masquerade' : ''}${route.enabled ? '' : ' (DESLIGADA)'}${route.description ? ` — ${route.description}` : ''} [id ${route.id}]`,
          );
        }
        return lines.length ? lines.join('\n') : 'Não há redes nem rotas.';
      }),
    },
    {
      name: 'netbird_dns',
      description:
        'O DNS do NetBird: os grupos de servidores de DNS (os IPs, para que domínios, para que grupos de peers, se são o principal) e os grupos com a gestão do DNS desligada.',
      inputSchema: { type: 'object', properties: { account: ACCOUNT } },
      handler: run(async (netbird) => {
        const [nameservers, settings, groups] = await Promise.all([
          netbird.nameserverGroups(),
          netbird
            .dnsSettings()
            .catch(() => ({ disabled_management_groups: [] as string[] })),
          netbird.groups().catch(() => [] as NetbirdGroup[]),
        ]);
        return [
          ...(nameservers.length
            ? nameservers.map(
                (group) =>
                  `- ${group.name} — ${group.enabled ? 'ligado' : 'DESLIGADO'}: ${group.nameservers.map((server) => `${server.ip}:${server.port}/${server.ns_type}`).join(', ')}; ${group.primary ? 'principal (todos os domínios)' : `domínios ${group.domains.join(', ') || '—'}`}; para ${groupNames(groups, group.groups) || '—'}${group.search_domains_enabled ? '; domínios de pesquisa' : ''} [id ${group.id}]`,
              )
            : ['Não há grupos de servidores de DNS.']),
          settings.disabled_management_groups.length
            ? `Gestão do DNS desligada em: ${groupNames(groups, settings.disabled_management_groups)}.`
            : '',
        ]
          .filter(Boolean)
          .join('\n');
      }),
    },
    {
      name: 'netbird_setup_keys',
      description:
        'As chaves de configuração (setup keys) do NetBird, para juntar máquinas: o tipo, se é válida ou revogada, quantas vezes foi usada, quando expira e os grupos que dá. A chave aparece só mascarada.',
      inputSchema: { type: 'object', properties: { account: ACCOUNT } },
      handler: run(async (netbird) => {
        const [keys, groups] = await Promise.all([
          netbird.setupKeys(),
          netbird.groups().catch(() => [] as NetbirdGroup[]),
        ]);
        if (!keys.length) return 'Não há chaves de configuração.';
        return keys
          .map(
            (key) =>
              `- ${key.name} (${key.key}) — ${key.type}, ${key.revoked ? 'REVOGADA' : key.valid ? 'válida' : 'inválida/expirada'}, usada ${key.used_times}×${key.usage_limit ? ` de ${key.usage_limit}` : ''}, expira ${lisbonStamp(key.expires, 'nunca')}${key.ephemeral ? ', efémera' : ''}, grupos ${groupNames(groups, key.auto_groups) || '—'} [id ${key.id}]`,
          )
          .join('\n');
      }),
    },
    {
      name: 'netbird_events',
      description:
        'O registo de auditoria do NetBird (quem mudou o quê e quando), os mais recentes primeiro. Filtra por texto (atividade, quem, alvo).',
      inputSchema: {
        type: 'object',
        properties: {
          search: { type: 'string' },
          limit: {
            type: 'integer',
            description: 'Quantos (até 200, 30 por omissão).',
          },
          account: ACCOUNT,
        },
      },
      handler: run(
        async (netbird, input: { search?: string; limit?: number }) => {
          const limit = Math.min(Math.max(input.limit ?? 30, 1), 200);
          const events = (await netbird.auditEvents()).filter(
            (event) =>
              !input.search?.trim() ||
              fold(
                `${event.activity} ${event.activity_code ?? ''} ${event.initiator_name ?? ''} ${event.initiator_email ?? ''} ${JSON.stringify(event.meta ?? {})}`,
              ).includes(fold(input.search)),
          );
          if (!events.length) return 'Nenhum evento.';
          return events
            .slice(0, limit)
            .map(
              (event) =>
                `- ${lisbonStamp(event.timestamp)} · ${event.activity}${event.initiator_name || event.initiator_email ? ` · por ${event.initiator_name || event.initiator_email}` : ''}${event.meta && typeof event.meta.name === 'string' ? ` · ${event.meta.name}` : ''}`,
            )
            .join('\n');
        },
      ),
    },

    // --- Escritas (sempre com o cartão do chat) ---
    {
      name: 'netbird_peer_update',
      description:
        'Muda um peer do NetBird: o nome, o SSH do NetBird, a expiração do login, a expiração por inatividade e aprovar um peer à espera (approve: true). Só o que mandares muda; o resto fica. Pede o sim dele num cartão.',
      inputSchema: {
        type: 'object',
        properties: {
          peer: PEER,
          name: { type: 'string', description: 'O nome novo.' },
          ssh_enabled: { type: 'boolean' },
          login_expiration_enabled: { type: 'boolean' },
          inactivity_expiration_enabled: { type: 'boolean' },
          approve: {
            type: 'boolean',
            description: 'true aprova um peer à espera de aprovação.',
          },
          reason: REASON,
          account: ACCOUNT,
        },
        required: ['peer'],
      },
      handler: run(
        async (
          netbird,
          input: {
            peer: string;
            name?: string;
            ssh_enabled?: boolean;
            login_expiration_enabled?: boolean;
            inactivity_expiration_enabled?: boolean;
            approve?: boolean;
          },
        ) => {
          const peer = findPeer(await netbird.peers(), input.peer);
          const saved = await netbird.updatePeer(peer.id, {
            name: input.name?.trim() || undefined,
            ssh_enabled: input.ssh_enabled,
            login_expiration_enabled: input.login_expiration_enabled,
            inactivity_expiration_enabled: input.inactivity_expiration_enabled,
            ...(input.approve ? { approval_required: false } : {}),
          });
          return `Peer ${peer.name} mudado: nome ${saved.name}, SSH ${yesNo(saved.ssh_enabled)}, expiração do login ${yesNo(saved.login_expiration_enabled)}, por inatividade ${yesNo(saved.inactivity_expiration_enabled)}${input.approve ? ', aprovado' : ''}.`;
        },
      ),
    },
    {
      name: 'netbird_peer_delete',
      description:
        'Apaga um peer do NetBird: a máquina sai da VPN e só volta com uma chave de configuração ou um login novo. Destrutivo: pede sempre o sim dele num cartão. Nunca apagues o peer por onde o MyHomeLab ou os servidores são alcançados sem ele o dizer.',
      inputSchema: {
        type: 'object',
        properties: { peer: PEER, reason: REASON, account: ACCOUNT },
        required: ['peer'],
      },
      handler: run(async (netbird, input: { peer: string }) => {
        const peer = findPeer(await netbird.peers(), input.peer);
        await netbird.deletePeer(peer.id);
        return `Peer ${peer.name} (${peer.ip}) apagado do NetBird.`;
      }),
    },
    {
      name: 'netbird_group_save',
      description:
        'Cria um grupo do NetBird (sem "group") ou muda um (com "group"): o nome e os peers — acrescentar (add_peers), tirar (remove_peers) ou pôr exatamente estes (peers). Tirar peers de um grupo pode cortar-lhes o acesso das políticas desse grupo. Pede o sim dele num cartão.',
      inputSchema: {
        type: 'object',
        properties: {
          group: {
            type: 'string',
            description: 'O grupo a mudar (nome ou id). Omite para criar.',
          },
          name: { type: 'string', description: 'O nome (novo).' },
          peers: PEER_LIST('Os peers do grupo, todos (substitui)'),
          add_peers: PEER_LIST('Os peers a acrescentar'),
          remove_peers: PEER_LIST('Os peers a tirar'),
          reason: REASON,
          account: ACCOUNT,
        },
      },
      handler: run(
        async (
          netbird,
          input: {
            group?: string;
            name?: string;
            peers?: string[];
            add_peers?: string[];
            remove_peers?: string[];
          },
        ) => {
          const [groups, peers] = await Promise.all([
            netbird.groups(),
            netbird.peers(),
          ]);
          const peerName = new Map(peers.map((peer) => [peer.id, peer.name]));
          if (!input.group?.trim()) {
            const name = input.name?.trim();
            if (!name) throw new Error('o grupo novo precisa de um nome');
            const members = [
              ...resolvePeers(peers, input.peers),
              ...resolvePeers(peers, input.add_peers),
            ];
            const created = await netbird.createGroup({
              name,
              peers: [...new Set(members)],
            });
            return `Grupo ${created.name} criado com ${members.length} peers [id ${created.id}].`;
          }
          const current = findGroup(groups, input.group);
          const full = await netbird.group(current.id);
          let members = (full.peers ?? []).map((peer) => peer.id);
          if (input.peers) members = resolvePeers(peers, input.peers);
          members.push(...resolvePeers(peers, input.add_peers));
          const removed = new Set(resolvePeers(peers, input.remove_peers));
          members = [...new Set(members)].filter((id) => !removed.has(id));
          const saved = await netbird.updateGroup(current.id, {
            name: input.name?.trim() || current.name,
            peers: members,
          });
          return `Grupo ${saved.name} mudado: ${members.length} peers (${members.map((id) => peerName.get(id) ?? id).join(', ') || 'nenhum'}).`;
        },
      ),
    },
    {
      name: 'netbird_group_delete',
      description:
        'Apaga um grupo do NetBird (o NetBird recusa se ainda for usado por políticas, rotas, DNS ou chaves). Destrutivo: pede sempre o sim dele num cartão.',
      inputSchema: {
        type: 'object',
        properties: { group: GROUP, reason: REASON, account: ACCOUNT },
        required: ['group'],
      },
      handler: run(async (netbird, input: { group: string }) => {
        const group = findGroup(await netbird.groups(), input.group);
        await netbird.deleteGroup(group.id);
        return `Grupo ${group.name} apagado.`;
      }),
    },
    {
      name: 'netbird_policy_save',
      description: `Cria uma política de acesso do NetBird (sem "policy") ou muda uma (com "policy"): o nome, a descrição, ligada ou não e as regras (com "rules", substituem as que lá estão; sem "rules", ficam). Cada regra: sources e destinations (grupos), protocol all|tcp|udp|icmp, ports (só tcp/udp), action accept|drop, bidirectional. ${LOCKOUT} Pede o sim dele num cartão.`,
      inputSchema: {
        type: 'object',
        properties: {
          policy: {
            type: 'string',
            description: 'A política a mudar (nome ou id). Omite para criar.',
          },
          name: { type: 'string' },
          description: { type: 'string' },
          enabled: { type: 'boolean' },
          rules: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                sources: GROUP_LIST('De onde'),
                destinations: GROUP_LIST('Para onde'),
                protocol: { type: 'string', enum: PROTOCOLS },
                ports: {
                  type: 'array',
                  items: { type: 'string' },
                  description: 'Portas (ex.: "22", "443").',
                },
                action: { type: 'string', enum: ['accept', 'drop'] },
                bidirectional: { type: 'boolean' },
                enabled: { type: 'boolean' },
              },
              required: ['sources', 'destinations'],
            },
          },
          reason: REASON,
          account: ACCOUNT,
        },
      },
      handler: run(
        async (
          netbird,
          input: {
            policy?: string;
            name?: string;
            description?: string;
            enabled?: boolean;
            rules?: RuleInput[];
          },
        ) => {
          const groups = await netbird.groups();
          if (!input.policy?.trim()) {
            const name = input.name?.trim();
            if (!name) throw new Error('a política nova precisa de um nome');
            if (!input.rules?.length)
              throw new Error(
                'a política nova precisa de pelo menos uma regra',
              );
            const created = await netbird.createPolicy({
              name,
              description: input.description ?? '',
              enabled: input.enabled ?? true,
              rules: input.rules.map((rule, index) =>
                ruleFrom(groups, rule, index ? `${name} ${index + 1}` : name),
              ),
            });
            return [
              `Política ${created.name} criada (${created.enabled ? 'ligada' : 'desligada'}) [id ${created.id}]:`,
              ...created.rules.map((rule) => ruleLine(groups, rule)),
            ].join('\n');
          }
          const current = findPolicy(await netbird.policies(), input.policy);
          const name = input.name?.trim() || current.name;
          const saved = await netbird.updatePolicy(current.id, {
            name,
            description: input.description ?? current.description ?? '',
            enabled: input.enabled ?? current.enabled,
            source_posture_checks: current.source_posture_checks,
            rules: input.rules?.length
              ? input.rules.map((rule, index) =>
                  ruleFrom(groups, rule, index ? `${name} ${index + 1}` : name),
                )
              : current.rules,
          });
          return [
            `Política ${saved.name} mudada (${saved.enabled ? 'ligada' : 'desligada'}):`,
            ...saved.rules.map((rule) => ruleLine(groups, rule)),
          ].join('\n');
        },
      ),
    },
    {
      name: 'netbird_policy_toggle',
      description: `Liga ou desliga uma política de acesso do NetBird (tudo o resto fica). Desligar tira o acesso que ela dava. ${LOCKOUT} Pede o sim dele num cartão.`,
      inputSchema: {
        type: 'object',
        properties: {
          policy: { type: 'string', description: 'A política (nome ou id).' },
          enabled: { type: 'boolean' },
          reason: REASON,
          account: ACCOUNT,
        },
        required: ['policy', 'enabled'],
      },
      handler: run(
        async (netbird, input: { policy: string; enabled: boolean }) => {
          const current = findPolicy(await netbird.policies(), input.policy);
          await netbird.updatePolicy(current.id, {
            ...current,
            enabled: input.enabled === true,
          });
          return `Política ${current.name} ${input.enabled ? 'ligada' : 'desligada'}.`;
        },
      ),
    },
    {
      name: 'netbird_policy_delete',
      description: `Apaga uma política de acesso do NetBird: o acesso que ela dava acaba já. Destrutivo: pede sempre o sim dele num cartão. ${LOCKOUT}`,
      inputSchema: {
        type: 'object',
        properties: {
          policy: { type: 'string', description: 'A política (nome ou id).' },
          reason: REASON,
          account: ACCOUNT,
        },
        required: ['policy'],
      },
      handler: run(async (netbird, input: { policy: string }) => {
        const current = findPolicy(await netbird.policies(), input.policy);
        await netbird.deletePolicy(current.id);
        return `Política ${current.name} apagada.`;
      }),
    },
    {
      name: 'netbird_route_save',
      description: `Cria (sem "route") ou muda (com "route") uma rota antiga do NetBird (Network Routes): a sub-rede (network, CIDR) ou os domínios, o peer que encaminha (peer) ou os grupos de peers (peer_groups), os grupos que a recebem (groups), a métrica, o masquerade e ligada ou não. Para coisas novas prefere as Networks (netbird_network_save). ${LOCKOUT} Pede o sim dele num cartão.`,
      inputSchema: {
        type: 'object',
        properties: {
          route: {
            type: 'string',
            description:
              'A rota a mudar (o id, o identificador ou a sub-rede). Omite para criar.',
          },
          network_id: {
            type: 'string',
            description: 'O identificador (1 a 40 letras; junta rotas HA).',
          },
          description: { type: 'string' },
          network: { type: 'string', description: 'A sub-rede (CIDR).' },
          domains: { type: 'array', items: { type: 'string' } },
          peer: PEER,
          peer_groups: GROUP_LIST('Os grupos de peers que encaminham'),
          groups: GROUP_LIST('Os grupos que recebem a rota'),
          metric: {
            type: 'integer',
            description: '1 a 9999 (9999 por omissão).',
          },
          masquerade: { type: 'boolean' },
          enabled: { type: 'boolean' },
          keep_route: { type: 'boolean' },
          reason: REASON,
          account: ACCOUNT,
        },
      },
      handler: run(
        async (
          netbird,
          input: {
            route?: string;
            network_id?: string;
            description?: string;
            network?: string;
            domains?: string[];
            peer?: string;
            peer_groups?: string[];
            groups?: string[];
            metric?: number;
            masquerade?: boolean;
            enabled?: boolean;
            keep_route?: boolean;
          },
        ) => {
          const [groups, peers] = await Promise.all([
            netbird.groups(),
            netbird.peers(),
          ]);
          const current = input.route?.trim()
            ? findRoute(await netbird.routes(), input.route)
            : null;
          const peer = input.peer?.trim()
            ? findPeer(peers, input.peer).id
            : null;
          const peerGroups = input.peer_groups
            ? resolveGroups(groups, input.peer_groups)
            : null;
          const route: Omit<NetbirdRoute, 'id'> = {
            network_id: input.network_id?.trim() || current?.network_id || '',
            description: input.description ?? current?.description ?? '',
            enabled: input.enabled ?? current?.enabled ?? true,
            metric: Math.min(
              Math.max(Math.round(input.metric ?? current?.metric ?? 9999), 1),
              9999,
            ),
            masquerade: input.masquerade ?? current?.masquerade ?? true,
            groups: input.groups
              ? resolveGroups(groups, input.groups)
              : (current?.groups ?? []),
            keep_route: input.keep_route ?? current?.keep_route ?? false,
            network: input.domains?.length
              ? null
              : (input.network?.trim() ?? current?.network ?? null),
            domains: input.network?.trim()
              ? null
              : (input.domains ?? current?.domains ?? null),
            peer: peer ?? (peerGroups ? null : (current?.peer ?? null)),
            peer_groups:
              peerGroups ?? (peer ? null : (current?.peer_groups ?? null)),
            access_control_groups: current?.access_control_groups ?? null,
            skip_auto_apply: current?.skip_auto_apply,
          };
          if (!route.network_id) throw new Error('falta o network_id da rota');
          if (!route.network && !route.domains?.length)
            throw new Error('a rota precisa de network (CIDR) ou de domains');
          if (!route.peer && !route.peer_groups?.length)
            throw new Error('a rota precisa de peer ou de peer_groups');
          if (!route.groups.length)
            throw new Error('a rota precisa dos grupos que a recebem (groups)');
          const saved = current
            ? await netbird.updateRoute(current.id, route)
            : await netbird.createRoute(route);
          return `Rota ${saved.network_id} ${current ? 'mudada' : 'criada'}: ${saved.domains?.length ? saved.domains.join(', ') : saved.network}, para ${groupNames(groups, saved.groups)}, ${saved.enabled ? 'ligada' : 'desligada'} [id ${saved.id}].`;
        },
      ),
    },
    {
      name: 'netbird_network_save',
      description: `Cria ou muda uma Network do NetBird ou uma parte dela. part "network": a rede (name, description; sem "network" cria). part "resource": um recurso da rede (address: IP, CIDR ou domínio; groups; enabled; sem "resource" cria). part "router": quem encaminha para a rede (peer ou peer_groups, metric, masquerade, enabled; sem "router" cria). ${LOCKOUT} Pede o sim dele num cartão.`,
      inputSchema: {
        type: 'object',
        properties: {
          part: { type: 'string', enum: ['network', 'resource', 'router'] },
          network: {
            type: 'string',
            description:
              'A rede (nome ou id). Obrigatória em resource e router; em network, omite para criar.',
          },
          resource: {
            type: 'string',
            description:
              'O recurso a mudar (nome, endereço ou id). Omite para criar.',
          },
          router: {
            type: 'string',
            description:
              'O router a mudar (o id ou o nome do peer). Omite para criar.',
          },
          name: { type: 'string' },
          description: { type: 'string' },
          address: { type: 'string' },
          groups: GROUP_LIST('Os grupos do recurso'),
          peer: PEER,
          peer_groups: GROUP_LIST('Os grupos de peers que encaminham'),
          metric: { type: 'integer' },
          masquerade: { type: 'boolean' },
          enabled: { type: 'boolean' },
          reason: REASON,
          account: ACCOUNT,
        },
        required: ['part'],
      },
      handler: run(
        async (
          netbird,
          input: {
            part: 'network' | 'resource' | 'router';
            network?: string;
            resource?: string;
            router?: string;
            name?: string;
            description?: string;
            address?: string;
            groups?: string[];
            peer?: string;
            peer_groups?: string[];
            metric?: number;
            masquerade?: boolean;
            enabled?: boolean;
          },
        ) => {
          const networks = await netbird.networks();
          const network = input.network?.trim()
            ? pick(
                networks,
                input.network,
                (item) => [item.id, item.name],
                'a rede',
                (item) => item.name,
              )
            : null;
          if (input.part === 'network') {
            const name = input.name?.trim() || network?.name;
            if (!name) throw new Error('a rede precisa de um nome');
            const saved = network
              ? await netbird.updateNetwork(network.id, {
                  name,
                  description: input.description ?? network.description ?? '',
                })
              : await netbird.createNetwork({
                  name,
                  description: input.description,
                });
            return `Rede ${saved.name} ${network ? 'mudada' : 'criada'} [id ${saved.id}].`;
          }
          if (!network) throw new Error('diz a rede (network)');
          const [groups, peers] = await Promise.all([
            netbird.groups(),
            netbird.peers(),
          ]);
          if (input.part === 'resource') {
            const resources = await netbird.networkResources(network.id);
            const current = input.resource?.trim()
              ? pick(
                  resources,
                  input.resource,
                  (item) => [item.id, item.name, item.address],
                  'o recurso',
                  (item) => `${item.name} (${item.address})`,
                )
              : null;
            const saved = await netbird.saveNetworkResource(
              network.id,
              current?.id ?? null,
              {
                name:
                  input.name?.trim() || current?.name || input.address || '',
                description: input.description ?? current?.description ?? '',
                address: input.address?.trim() || current?.address || '',
                enabled: input.enabled ?? current?.enabled ?? true,
                groups: input.groups
                  ? resolveGroups(groups, input.groups)
                  : groupIds(current?.groups),
              },
            );
            return `Recurso ${saved.name} (${saved.address}) ${current ? 'mudado' : 'criado'} na rede ${network.name}, ${saved.enabled ? 'ligado' : 'desligado'}.`;
          }
          const routers = await netbird.networkRouters(network.id);
          const peerName = new Map(peers.map((peer) => [peer.id, peer.name]));
          const current = input.router?.trim()
            ? pick(
                routers,
                input.router,
                (item) => [item.id, item.peer ? peerName.get(item.peer) : null],
                'o router',
                (item) => item.id,
              )
            : null;
          const peer = input.peer?.trim()
            ? findPeer(peers, input.peer).id
            : null;
          const peerGroups = input.peer_groups
            ? resolveGroups(groups, input.peer_groups)
            : null;
          const saved = await netbird.saveNetworkRouter(
            network.id,
            current?.id ?? null,
            {
              peer: peer ?? (peerGroups ? null : (current?.peer ?? null)),
              peer_groups:
                peerGroups ?? (peer ? null : (current?.peer_groups ?? null)),
              metric: Math.min(
                Math.max(
                  Math.round(input.metric ?? current?.metric ?? 9999),
                  1,
                ),
                9999,
              ),
              masquerade: input.masquerade ?? current?.masquerade ?? true,
              enabled: input.enabled ?? current?.enabled ?? true,
            },
          );
          return `Router ${current ? 'mudado' : 'criado'} na rede ${network.name}: ${saved.peer ? (peerName.get(saved.peer) ?? saved.peer) : `grupos ${groupNames(groups, saved.peer_groups)}`}, ${saved.enabled ? 'ligado' : 'desligado'} [id ${saved.id}].`;
        },
      ),
    },
    {
      name: 'netbird_route_toggle',
      description: `Liga ou desliga uma rota antiga (kind "route"), um recurso de uma Network (kind "resource") ou um router de uma Network (kind "router"); tudo o resto fica. ${LOCKOUT} Pede o sim dele num cartão.`,
      inputSchema: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['route', 'resource', 'router'] },
          target: {
            type: 'string',
            description:
              'A rota, o recurso ou o router (nome, endereço, identificador ou id).',
          },
          network: {
            type: 'string',
            description: 'A rede (nome ou id), no recurso e no router.',
          },
          enabled: { type: 'boolean' },
          reason: REASON,
          account: ACCOUNT,
        },
        required: ['kind', 'target', 'enabled'],
      },
      handler: run(
        async (
          netbird,
          input: {
            kind: 'route' | 'resource' | 'router';
            target: string;
            network?: string;
            enabled: boolean;
          },
        ) => {
          const enabled = input.enabled === true;
          const word = enabled ? 'ligado' : 'desligado';
          if (input.kind === 'route') {
            const route = findRoute(await netbird.routes(), input.target);
            await netbird.updateRoute(route.id, { ...route, enabled });
            return `Rota ${route.network_id} ${enabled ? 'ligada' : 'desligada'}.`;
          }
          const network = pick(
            await netbird.networks(),
            input.network,
            (item) => [item.id, item.name],
            'a rede',
            (item) => item.name,
          );
          if (input.kind === 'resource') {
            const resource = pick(
              await netbird.networkResources(network.id),
              input.target,
              (item) => [item.id, item.name, item.address],
              'o recurso',
              (item) => `${item.name} (${item.address})`,
            );
            await netbird.saveNetworkResource(network.id, resource.id, {
              name: resource.name,
              description: resource.description ?? '',
              address: resource.address,
              enabled,
              groups: groupIds(resource.groups),
            });
            return `Recurso ${resource.name} da rede ${network.name} ${word}.`;
          }
          const peers = await netbird.peers().catch(() => [] as NetbirdPeer[]);
          const peerName = new Map(peers.map((peer) => [peer.id, peer.name]));
          const router = pick(
            await netbird.networkRouters(network.id),
            input.target,
            (item) => [item.id, item.peer ? peerName.get(item.peer) : null],
            'o router',
            (item) => item.id,
          );
          await netbird.saveNetworkRouter(network.id, router.id, {
            ...router,
            enabled,
          });
          return `Router ${router.peer ? (peerName.get(router.peer) ?? router.peer) : router.id} da rede ${network.name} ${word}.`;
        },
      ),
    },
    {
      name: 'netbird_dns_update',
      description:
        'Muda um grupo de servidores de DNS do NetBird: ligado ou não, os servidores (IPs, "1.1.1.1" ou "1.1.1.1:53"), os grupos de peers que o usam, os domínios, se é o principal e os domínios de pesquisa. Só o que mandares muda. Um DNS errado deixa os peers sem resolver nomes. Pede o sim dele num cartão.',
      inputSchema: {
        type: 'object',
        properties: {
          nameserver_group: {
            type: 'string',
            description: 'O grupo de DNS (nome ou id).',
          },
          enabled: { type: 'boolean' },
          nameservers: { type: 'array', items: { type: 'string' } },
          groups: GROUP_LIST('Os grupos de peers que o usam'),
          domains: { type: 'array', items: { type: 'string' } },
          primary: { type: 'boolean' },
          search_domains_enabled: { type: 'boolean' },
          reason: REASON,
          account: ACCOUNT,
        },
        required: ['nameserver_group'],
      },
      handler: run(
        async (
          netbird,
          input: {
            nameserver_group: string;
            enabled?: boolean;
            nameservers?: string[];
            groups?: string[];
            domains?: string[];
            primary?: boolean;
            search_domains_enabled?: boolean;
          },
        ) => {
          const current = pick(
            await netbird.nameserverGroups(),
            input.nameserver_group,
            (item) => [item.id, item.name],
            'o grupo de DNS',
            (item) => item.name,
          );
          const groups = input.groups ? await netbird.groups() : [];
          const domains = input.domains ?? current.domains;
          const primary =
            input.primary ?? (domains.length ? false : current.primary);
          if (primary && domains.length)
            throw new Error(
              'o principal não tem domínios (tira os domains ou primary false)',
            );
          const nameservers = input.nameservers
            ? input.nameservers.map(nameserverFrom)
            : current.nameservers;
          if (!nameservers.length)
            throw new Error('o grupo de DNS precisa de pelo menos um servidor');
          const saved = await netbird.updateNameserverGroup(current.id, {
            name: current.name,
            description: current.description,
            nameservers,
            enabled: input.enabled ?? current.enabled,
            groups: input.groups
              ? resolveGroups(groups, input.groups)
              : current.groups,
            primary,
            domains,
            search_domains_enabled: domains.length
              ? (input.search_domains_enabled ?? current.search_domains_enabled)
              : false,
          });
          return `DNS ${saved.name} mudado: ${saved.enabled ? 'ligado' : 'desligado'}, ${saved.nameservers.map((server) => `${server.ip}:${server.port}`).join(', ')}, ${saved.primary ? 'principal' : `domínios ${saved.domains.join(', ')}`}.`;
        },
      ),
    },
    {
      name: 'netbird_setup_key_create',
      description:
        'Cria uma chave de configuração (setup key) do NetBird, para juntar máquinas à VPN: o nome, reusable ou one-off, quantos dias vale (1 a 365, 30 por omissão), os grupos que dá aos peers novos, o limite de usos (0 = sem limite) e se os peers são efémeros. A chave inteira só aparece nesta resposta: dá-a só a ele, nunca a copies para documentos, tarefas ou outras mensagens. Pede o sim dele num cartão.',
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          type: { type: 'string', enum: ['reusable', 'one-off'] },
          expires_days: { type: 'integer' },
          auto_groups: GROUP_LIST('Os grupos dos peers que entram com ela'),
          usage_limit: { type: 'integer' },
          ephemeral: { type: 'boolean' },
          reason: REASON,
          account: ACCOUNT,
        },
        required: ['name'],
      },
      handler: run(
        async (
          netbird,
          input: {
            name: string;
            type?: 'reusable' | 'one-off';
            expires_days?: number;
            auto_groups?: string[];
            usage_limit?: number;
            ephemeral?: boolean;
          },
        ) => {
          const name = input.name?.trim();
          if (!name) throw new Error('a chave precisa de um nome');
          const groups = input.auto_groups?.length
            ? await netbird.groups()
            : [];
          const days = Math.min(
            Math.max(Math.round(input.expires_days ?? 30), 1),
            365,
          );
          const created = await netbird.createSetupKey({
            name,
            type: input.type === 'one-off' ? 'one-off' : 'reusable',
            expires_in: days * 86400,
            auto_groups: resolveGroups(groups, input.auto_groups),
            usage_limit: Math.max(Math.round(input.usage_limit ?? 0), 0),
            ephemeral: input.ephemeral ?? false,
          });
          return `Chave ${created.name} criada (${created.type}, vale ${days} dias) [id ${created.id}]. A chave (só aparece agora; dá-a só a ele): ${created.key ?? maskSetupKey(created.key)}`;
        },
      ),
    },
    {
      name: 'netbird_setup_key_revoke',
      description:
        'Revoga uma chave de configuração do NetBird: deixa de servir para juntar máquinas (as que já entraram ficam). Não se desfaz: pede sempre o sim dele num cartão.',
      inputSchema: {
        type: 'object',
        properties: {
          key: {
            type: 'string',
            description: 'A chave (o nome ou o id; nunca a chave em si).',
          },
          reason: REASON,
          account: ACCOUNT,
        },
        required: ['key'],
      },
      handler: run(async (netbird, input: { key: string }) => {
        const key = pick(
          await netbird.setupKeys(),
          input.key,
          (item) => [item.id, item.name],
          'a chave',
          (item) => item.name,
        );
        await netbird.revokeSetupKey(key.id);
        return `Chave ${key.name} (${key.key}) revogada.`;
      }),
    },
    {
      name: 'netbird_settings_update',
      description:
        'Muda as definições da conta do NetBird: a expiração do login dos peers (ligada e de quantas em quantas horas), a expiração por inatividade (ligada e quantos minutos) e a aprovação de peers novos (só na cloud). Só o que mandares muda; o resto fica. Pôr a expiração curta obriga as máquinas a voltar a entrar (os servidores sem ninguém podem ficar fora da VPN). Pede o sim dele num cartão.',
      inputSchema: {
        type: 'object',
        properties: {
          peer_login_expiration_enabled: { type: 'boolean' },
          peer_login_expiration_hours: {
            type: 'integer',
            description: 'De 1 a 4320 (180 dias).',
          },
          peer_inactivity_expiration_enabled: { type: 'boolean' },
          peer_inactivity_expiration_minutes: { type: 'integer' },
          peer_approval_enabled: { type: 'boolean' },
          reason: REASON,
          account: ACCOUNT,
        },
      },
      handler: run(
        async (
          netbird,
          input: {
            peer_login_expiration_enabled?: boolean;
            peer_login_expiration_hours?: number;
            peer_inactivity_expiration_enabled?: boolean;
            peer_inactivity_expiration_minutes?: number;
            peer_approval_enabled?: boolean;
          },
        ) => {
          const hours = input.peer_login_expiration_hours;
          if (hours !== undefined && (hours < 1 || hours > 4320))
            throw new Error('a expiração do login vai de 1 a 4320 horas');
          const saved = await netbird.updateAccountSettings({
            ...(input.peer_login_expiration_enabled !== undefined
              ? {
                  peer_login_expiration_enabled:
                    input.peer_login_expiration_enabled,
                }
              : {}),
            ...(hours !== undefined
              ? { peer_login_expiration: Math.round(hours) * 3600 }
              : {}),
            ...(input.peer_inactivity_expiration_enabled !== undefined
              ? {
                  peer_inactivity_expiration_enabled:
                    input.peer_inactivity_expiration_enabled,
                }
              : {}),
            ...(input.peer_inactivity_expiration_minutes !== undefined
              ? {
                  peer_inactivity_expiration:
                    Math.max(
                      Math.round(input.peer_inactivity_expiration_minutes),
                      1,
                    ) * 60,
                }
              : {}),
            ...(input.peer_approval_enabled !== undefined
              ? {
                  extra: { peer_approval_enabled: input.peer_approval_enabled },
                }
              : {}),
          });
          const settings = saved?.settings;
          return settings
            ? `Definições do NetBird mudadas: expiração do login ${settings.peer_login_expiration_enabled ? `ligada (${Math.round(settings.peer_login_expiration / 3600)} h)` : 'desligada'}, por inatividade ${yesNo(settings.peer_inactivity_expiration_enabled)}, aprovação de peers ${yesNo(settings.extra?.peer_approval_enabled)}.`
            : 'Definições do NetBird mudadas.';
        },
      ),
    },
  ];
}
