import {
  AppAccessLevel,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import { TOOL_CATALOG, ToolSet } from '../tool-catalog';
import { readOnlyAction } from './readOnlyAction';

export type AccessTargetType = 'APP' | 'SERVER';

/** Uma app ligada ou um servidor, com os nomes por que um agente a pode chamar. */
export interface AccessTarget {
  type: AccessTargetType;
  id: string;
  provider: ConnectionProvider | 'PROXMOX';
  names: string[];
  /** Os níveis guardados por agente (sem linha: ler e mudar). */
  levels: Record<string, AppAccessLevel>;
}

/** De que app (ou servidor) é cada conjunto de ferramentas. */
export const SET_TARGET: Partial<
  Record<ToolSet, ConnectionProvider | 'PROXMOX'>
> = {
  email: ConnectionProvider.GMAIL,
  forgejo: ConnectionProvider.FORGEJO,
  homeAssistant: ConnectionProvider.HOME_ASSISTANT,
  adguard: ConnectionProvider.ADGUARD,
  nextcloud: ConnectionProvider.NEXTCLOUD,
  opengym: ConnectionProvider.OPENGYM,
  gametracker: ConnectionProvider.GAMETRACKER,
  immich: ConnectionProvider.IMMICH,
  paperless: ConnectionProvider.PAPERLESS,
  solidtime: ConnectionProvider.SOLIDTIME,
  stirling: ConnectionProvider.STIRLING_PDF,
  drive: ConnectionProvider.GOOGLE_DRIVE,
  plane: ConnectionProvider.PLANE,
  giteaMirror: ConnectionProvider.GITEA_MIRROR,
  github: ConnectionProvider.GITHUB,
  infisical: ConnectionProvider.INFISICAL,
  vaultwarden: ConnectionProvider.VAULTWARDEN,
  postgres: ConnectionProvider.POSTGRES,
  clickhouse: ConnectionProvider.CLICKHOUSE,
  nginxProxyManager: ConnectionProvider.NGINX_PROXY_MANAGER,
  tplinkRouter: ConnectionProvider.TPLINK_ROUTER,
  zigbeeDongle: ConnectionProvider.ZIGBEE_DONGLE,
  netbird: ConnectionProvider.NETBIRD,
  googleCloud: ConnectionProvider.GOOGLE_CLOUD,
  coolify: ConnectionProvider.COOLIFY,
  dispatcharr: ConnectionProvider.DISPATCHARR,
  jellyfin: ConnectionProvider.JELLYFIN,
  trek: ConnectionProvider.TREK,
  server: 'PROXMOX',
  serverControl: 'PROXMOX',
  serverShell: 'PROXMOX',
};

/** Os conjuntos de ferramentas que mexem numa app (para a página da app). */
export const setsOf = (provider: ConnectionProvider | 'PROXMOX'): ToolSet[] =>
  (Object.entries(SET_TARGET) as [ToolSet, string][])
    .filter(([, value]) => value === provider)
    .map(([set]) => set);

const RANK: Record<AppAccessLevel, number> = { NONE: 0, READ: 1, WRITE: 2 };

const allows = (level: AppAccessLevel | undefined, access: 'read' | 'write') =>
  RANK[level ?? AppAccessLevel.WRITE] >= (access === 'write' ? 2 : 1);

/** O nome que o agente usou na chamada (accountEmail, account, server). */
const selectorOf = (input: unknown): string | null => {
  const fields = (input ?? {}) as Record<string, unknown>;
  for (const key of ['accountEmail', 'account', 'server']) {
    const value = fields[key];
    if (typeof value === 'string' && value.trim())
      return value.trim().toLowerCase();
  }
  return null;
};

type Provider = ConnectionProvider | 'PROXMOX';

/** Uma app em que a chamada mexe, além da da própria ferramenta. */
interface OtherAppUse {
  provider: Provider;
  access: 'read' | 'write';
  /** O nome da conta dessa app, quando vem no pedido. */
  selector: string | null;
}

const text = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim().toLowerCase() : null;

/**
 * As outras apps em que uma chamada lê ou escreve: o stirling_run lê do Paperless e do
 * Nextcloud e grava lá; o update_run corre comandos no servidor Proxmox. Sem isto, tirar
 * o acesso a uma app não travava quem lá chega por outra ferramenta.
 */
export function otherAppUses(toolName: string, input: unknown): OtherAppUse[] {
  const fields = (input ?? {}) as Record<string, unknown>;
  if (toolName === 'update_run') {
    return [{ provider: 'PROXMOX', access: 'write', selector: null }];
  }
  if (toolName !== 'stirling_run') return [];
  const uses: OtherAppUse[] = [];
  const inputs = Array.isArray(fields.inputs)
    ? (fields.inputs as Record<string, unknown>[])
    : [];
  for (const item of inputs) {
    if (item?.paperless_id !== undefined) {
      uses.push({
        provider: ConnectionProvider.PAPERLESS,
        access: 'read',
        selector: text(item.paperless),
      });
    }
    if (item?.nextcloud_path !== undefined) {
      uses.push({
        provider: ConnectionProvider.NEXTCLOUD,
        access: 'read',
        selector: text(item.nextcloud),
      });
    }
  }
  const save = (fields.save ?? {}) as Record<
    string,
    Record<string, unknown> | undefined
  >;
  if (save.paperless) {
    uses.push({
      provider: ConnectionProvider.PAPERLESS,
      access: 'write',
      selector: text(save.paperless.account),
    });
  }
  if (save.nextcloud) {
    uses.push({
      provider: ConnectionProvider.NEXTCLOUD,
      access: 'write',
      selector: text(save.nextcloud.account),
    });
  }
  return uses;
}

/** Se o agente pode ler ou mudar nesta app; o porquê quando não pode, ou null. */
function providerBlock(
  provider: Provider,
  access: 'read' | 'write',
  selector: string | null,
  agentKey: string,
  targets: AccessTarget[],
): string | null {
  const mine = targets.filter((target) => target.provider === provider);
  if (!mine.length || !mine.some((target) => target.levels[agentKey]))
    return null;

  const chosen = selector
    ? mine.filter((target) =>
        target.names.some(
          (name) =>
            name && (name.includes(selector) || selector.includes(name)),
        ),
      )
    : mine.length === 1
      ? mine
      : [];
  const what = access === 'read' ? 'ler' : 'mudar';
  if (chosen.length) {
    const denied = chosen.find(
      (target) => !allows(target.levels[agentKey], access),
    );
    return denied
      ? `Sem permissão: este agente não pode ${what} "${denied.names.find(Boolean) ?? denied.id}". Muda-se na página dessa app → Agentes.`
      : null;
  }
  const allowed = mine.filter((target) =>
    allows(target.levels[agentKey], access),
  );
  if (!allowed.length) {
    return `Sem permissão: este agente não pode ${what} nenhuma destas apps. Muda-se na página da app → Agentes.`;
  }
  // Sem saber a conta, deixar passar quando uma deixa e outra não era deixar a
  // ferramenta cair na que não deixa (a primeira, por omissão). Pede-se a conta.
  if (allowed.length < mine.length) {
    const names = allowed
      .map((target) => target.names.find(Boolean) ?? target.id)
      .join(', ');
    return `Não sei em que conta: este agente só pode ${what} algumas destas apps (${names}). Diz qual, no campo da conta (accountEmail, account ou server), e volta a tentar.`;
  }
  return null;
}

/**
 * Se um agente pode fazer esta chamada nesta app (e nas outras em que ela mexe).
 * Devolve o porquê quando não pode, ou null. Sem nada guardado para o agente, pode
 * (vale o que as ferramentas dele deixam).
 */
export function appAccessBlock(
  toolName: string,
  input: unknown,
  agentKey: string,
  targets: AccessTarget[],
): string | null {
  const tool = TOOL_CATALOG.find((item) => item.name === toolName);
  const provider = tool ? SET_TARGET[tool.set] : undefined;
  const own =
    tool && provider
      ? providerBlock(
          provider,
          readOnlyAction(toolName, input) ? 'read' : tool.access,
          selectorOf(input),
          agentKey,
          targets,
        )
      : null;
  if (own) return own;
  for (const use of otherAppUses(toolName, input)) {
    const blocked = providerBlock(
      use.provider,
      use.access,
      use.selector,
      agentKey,
      targets,
    );
    if (blocked) return blocked;
  }
  return null;
}
