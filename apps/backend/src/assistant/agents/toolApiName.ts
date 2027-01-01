import { TOOL_CATALOG, ToolSet } from 'src/agent/tool-catalog';

/** As apps de fora com que as ferramentas do MyHomeLab falam pela API delas. */
const API_OF: Partial<Record<ToolSet, string>> = {
  email: 'Gmail',
  server: 'Proxmox',
  serverControl: 'Proxmox',
  serverShell: 'SSH',
  forgejo: 'Forgejo',
  homeAssistant: 'Home Assistant',
  adguard: 'AdGuard Home',
  nextcloud: 'Nextcloud',
  opengym: 'openGym',
  immich: 'Immich',
  paperless: 'Paperless-ngx',
  solidtime: 'solidtime',
  stirling: 'Stirling-PDF',
  plane: 'Plane',
  giteaMirror: 'Gitea Mirror',
  github: 'GitHub',
  infisical: 'Infisical',
  vaultwarden: 'Vaultwarden',
  postgres: 'PostgreSQL',
  clickhouse: 'ClickHouse',
  nginxProxyManager: 'Nginx Proxy Manager',
  tplinkRouter: 'Router TP-Link',
  zigbeeDongle: 'Zigbee',
  netbird: 'NetBird',
  googleCloud: 'Google Cloud',
  coolify: 'Coolify',
  dispatcharr: 'Dispatcharr',
  jellyfin: 'Jellyfin',
  trek: 'TREK',
  drive: 'Google Drive',
};

const SET_OF = new Map(TOOL_CATALOG.map((entry) => [entry.name, entry.set]));

/**
 * A API de fora que uma ferramenta do MyHomeLab usa ("ha_call_service" → "Home
 * Assistant"), para o chat mostrar ao vivo o que está a ser usado. As que só mexem no
 * próprio MyHomeLab (tarefas, documentos, a equipa) e os MCP diretos dão null.
 */
export function toolApiName(toolName: string): string | null {
  const set = SET_OF.get(toolName);
  return set ? (API_OF[set] ?? null) : null;
}
