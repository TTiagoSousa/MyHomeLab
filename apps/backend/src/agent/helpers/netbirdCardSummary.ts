import { redactSecrets } from 'src/agent-activity/helpers/redactSecrets';

type Fields = Record<string, unknown>;

const text = (value: unknown) =>
  typeof value === 'string' ? value.trim() : '';

const list = (value: unknown) =>
  (Array.isArray(value) ? value : typeof value === 'string' ? [value] : [])
    .map((item) => String(item).trim())
    .filter(Boolean)
    .join(', ');

const onOff = (value: unknown, on: string, off: string) =>
  value === true ? on : value === false ? off : null;

/** O que muda, campo a campo, em português (só os campos que vieram). */
function changes(fields: Fields, labels: Record<string, string>): string[] {
  return Object.entries(labels)
    .filter(([key]) => fields[key] !== undefined && fields[key] !== '')
    .map(([key, label]) => {
      const value = fields[key];
      if (typeof value === 'boolean')
        return `${label}: ${value ? 'sim' : 'não'}`;
      if (Array.isArray(value)) return `${label}: ${list(value) || '(nenhum)'}`;
      if (typeof value === 'object' && value !== null)
        return `${label}: ${JSON.stringify(value)}`;
      return `${label}: ${String(value)}`;
    });
}

const RULES = (fields: Fields) =>
  Array.isArray(fields.rules)
    ? (fields.rules as Fields[]).map(
        (rule) =>
          `regra ${text(rule.name) || '(sem nome)'}: ${list(rule.sources) || '?'} ${rule.bidirectional === false ? '→' : '⇄'} ${list(rule.destinations) || '?'}, ${text(rule.protocol) || 'all'}${list(rule.ports) ? ` portas ${list(rule.ports)}` : ''}, ${text(rule.action) || 'accept'}`,
      )
    : [];

/**
 * O texto do cartão de uma escrita no NetBird: o que vai mudar, dito por extenso, para ele
 * aprovar sabendo o que acontece (uma política ou uma rota errada pode cortar o acesso ao
 * MyHomeLab pela VPN). Null se a ferramenta não for do NetBird.
 */
export function netbirdCardSummary(
  toolName: string,
  input: unknown,
): string | null {
  const fields = (input ?? {}) as Fields;
  const reason = text(fields.reason);
  const account = text(fields.account);
  let what: string;
  let details: string[] = [];
  switch (toolName) {
    case 'netbird_peer_update':
      what = `mudar o peer «${text(fields.peer)}»`;
      details = [
        ...changes(fields, {
          name: 'nome novo',
          ssh_enabled: 'SSH do NetBird',
          login_expiration_enabled: 'expiração do login',
          inactivity_expiration_enabled: 'expiração por inatividade',
        }),
        ...(fields.approve === true ? ['aprovar o peer'] : []),
      ];
      break;
    case 'netbird_peer_delete':
      what = `APAGAR o peer «${text(fields.peer)}» (sai da VPN; só volta com uma chave ou um login novo)`;
      break;
    case 'netbird_group_save':
      what = text(fields.group)
        ? `mudar o grupo «${text(fields.group)}»`
        : `criar o grupo «${text(fields.name)}»`;
      details = changes(fields, {
        ...(text(fields.group) ? { name: 'nome novo' } : {}),
        peers: 'peers (todos, substitui)',
        add_peers: 'acrescentar',
        remove_peers: 'tirar (perdem o acesso das políticas deste grupo)',
      });
      break;
    case 'netbird_group_delete':
      what = `APAGAR o grupo «${text(fields.group)}»`;
      break;
    case 'netbird_policy_save':
      what = text(fields.policy)
        ? `mudar a política de acesso «${text(fields.policy)}»`
        : `criar a política de acesso «${text(fields.name)}»`;
      details = [
        ...changes(fields, {
          ...(text(fields.policy) ? { name: 'nome novo' } : {}),
          description: 'descrição',
          enabled: 'ligada',
        }),
        ...(Array.isArray(fields.rules)
          ? ['as regras passam a ser só estas:', ...RULES(fields)]
          : []),
      ];
      break;
    case 'netbird_policy_toggle':
      what = `${fields.enabled === true ? 'ligar' : 'DESLIGAR'} a política de acesso «${text(fields.policy)}»${fields.enabled === true ? '' : ' (o acesso que ela dá acaba já)'}`;
      break;
    case 'netbird_policy_delete':
      what = `APAGAR a política de acesso «${text(fields.policy)}» (o acesso que ela dá acaba já)`;
      break;
    case 'netbird_route_save':
      what = text(fields.route)
        ? `mudar a rota «${text(fields.route)}»`
        : `criar a rota «${text(fields.network_id)}»`;
      details = changes(fields, {
        ...(text(fields.route) ? { network_id: 'identificador' } : {}),
        network: 'sub-rede',
        domains: 'domínios',
        peer: 'encaminha pelo peer',
        peer_groups: 'encaminha pelos grupos',
        groups: 'para os grupos',
        metric: 'métrica',
        masquerade: 'masquerade',
        enabled: 'ligada',
        description: 'descrição',
      });
      break;
    case 'netbird_network_save': {
      const part = text(fields.part);
      const network = text(fields.network);
      what =
        part === 'resource'
          ? `${text(fields.resource) ? `mudar o recurso «${text(fields.resource)}»` : `criar o recurso «${text(fields.name) || text(fields.address)}»`} da rede «${network}»`
          : part === 'router'
            ? `${text(fields.router) ? `mudar o router «${text(fields.router)}»` : 'criar um router'} da rede «${network}»`
            : network
              ? `mudar a rede «${network}»`
              : `criar a rede «${text(fields.name)}»`;
      details = changes(fields, {
        ...(part !== 'resource' || text(fields.resource)
          ? { name: 'nome' }
          : {}),
        description: 'descrição',
        address: 'endereço',
        groups: 'grupos',
        peer: 'peer',
        peer_groups: 'grupos de peers',
        metric: 'métrica',
        masquerade: 'masquerade',
        enabled: 'ligado',
      });
      break;
    }
    case 'netbird_route_toggle': {
      const kind =
        text(fields.kind) === 'resource'
          ? 'o recurso'
          : text(fields.kind) === 'router'
            ? 'o router'
            : 'a rota';
      what = `${fields.enabled === true ? 'ligar' : 'DESLIGAR'} ${kind} «${text(fields.target)}»${text(fields.network) ? ` da rede «${text(fields.network)}»` : ''}`;
      break;
    }
    case 'netbird_dns_update':
      what = `mudar o DNS «${text(fields.nameserver_group)}»`;
      details = changes(fields, {
        enabled: 'ligado',
        nameservers: 'servidores',
        groups: 'para os grupos',
        domains: 'domínios',
        primary: 'principal',
        search_domains_enabled: 'domínios de pesquisa',
      });
      break;
    case 'netbird_setup_key_create':
      what = `criar a chave de configuração «${text(fields.name)}» (junta máquinas à VPN)`;
      details = changes(fields, {
        type: 'tipo',
        expires_days: 'dias',
        auto_groups: 'grupos',
        usage_limit: 'limite de usos',
        ephemeral: 'efémera',
      });
      break;
    case 'netbird_setup_key_revoke':
      what = `REVOGAR a chave de configuração «${text(fields.key)}» (não se desfaz)`;
      break;
    case 'netbird_settings_update':
      what = 'mudar as definições da conta';
      details = [
        onOff(
          fields.peer_login_expiration_enabled,
          'ligar a expiração do login',
          'desligar a expiração do login',
        ),
        fields.peer_login_expiration_hours !== undefined
          ? `o login expira ao fim de ${Number(fields.peer_login_expiration_hours)} h`
          : null,
        onOff(
          fields.peer_inactivity_expiration_enabled,
          'ligar a expiração por inatividade',
          'desligar a expiração por inatividade',
        ),
        fields.peer_inactivity_expiration_minutes !== undefined
          ? `inatividade: ${Number(fields.peer_inactivity_expiration_minutes)} min`
          : null,
        onOff(
          fields.peer_approval_enabled,
          'passar a aprovar os peers novos',
          'deixar de aprovar os peers novos',
        ),
      ].filter((item): item is string => Boolean(item));
      break;
    default:
      return null;
  }
  const summary = [
    `NetBird${account ? ` (${account})` : ''}: ${what}`,
    details.length ? ` — ${details.join('; ')}` : '',
    reason ? `. Porquê: ${reason}` : '',
  ].join('');
  const safe = redactSecrets(summary);
  return safe.length > 1200 ? `${safe.slice(0, 1200)}…` : safe;
}
