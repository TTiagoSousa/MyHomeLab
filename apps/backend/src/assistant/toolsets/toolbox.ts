import { AgentTool } from '../claude-agent.client';
import { AgentContext } from '../agents/agent-context';
import { TOOL_CATALOG, ToolSet } from 'src/agent/tool-catalog';
import { buildEmailTools } from './email-tools';
import { buildServerTools } from './server-tools';
import { buildHealthTools } from './health-tools';
import { buildTeamTools } from './team-tools';
import { buildForgejoTools } from './forgejo-tools';
import { buildHomeAssistantTools } from './home-assistant-tools';
import { buildAdguardTools } from './adguard-tools';
import { buildNextcloudTools } from './nextcloud-tools';
import { buildOpenGymTools } from './opengym-tools';
import { buildGameTrackerTools } from './gametracker-tools';
import { buildImmichTools } from './immich-tools';
import { buildPaperlessTools } from './paperless-tools';
import { buildSolidtimeTools } from './solidtime-tools';
import { buildStirlingTools } from './stirling-tools';
import { buildTrekTools } from './trek-tools';
import { buildDocsTools } from './docs-tools';
import { buildUpdatesTools } from './updates-tools';
import { buildSchedulesTools } from './schedules-tools';
import { buildWorkflowTools } from './workflow-tools';
import { buildBoardTools } from './board-tools';
import { buildTodoTools } from './todo-tools';
import { buildCalendarTools } from './calendar-tools';
import {
  buildServerControlTools,
  buildServerShellTools,
} from './server-control-tools';
import { buildDiskAlertTools } from './disk-alert-tools';
import { buildChatFileTools } from './chat-file-tools';
import { buildDriveTools } from './drive-tools';
import { buildPlaneTools } from './plane-tools';
import { buildGiteaMirrorTools } from './gitea-mirror-tools';
import { buildGithubTools } from './github-tools';
import { buildInfisicalTools } from './infisical-tools';
import { buildVaultwardenTools } from './vaultwarden-tools';
import { buildPostgresTools } from './postgres-tools';
import { buildClickHouseTools } from './clickhouse-tools';
import { buildNginxProxyManagerTools } from './nginx-proxy-manager-tools';
import { buildTplinkRouterTools } from './tplink-router-tools';
import { buildZigbeeDongleTools } from './zigbee-dongle-tools';
import { buildNetbirdTools } from './netbird-tools';
import { buildGoogleCloudTools } from './google-cloud-tools';
import { buildCoolifyTools } from './coolify-tools';
import { buildDispatcharrTools } from './dispatcharr-tools';
import { buildJellyfinTools } from './jellyfin-tools';

const TOOL_SETS: Record<
  ToolSet,
  (context: AgentContext) => AgentTool[] | Promise<AgentTool[]>
> = {
  email: buildEmailTools,
  health: buildHealthTools,
  team: buildTeamTools,
  forgejo: buildForgejoTools,
  homeAssistant: buildHomeAssistantTools,
  adguard: buildAdguardTools,
  nextcloud: buildNextcloudTools,
  opengym: buildOpenGymTools,
  gametracker: buildGameTrackerTools,
  immich: buildImmichTools,
  paperless: buildPaperlessTools,
  solidtime: buildSolidtimeTools,
  stirling: buildStirlingTools,
  trek: buildTrekTools,
  docs: buildDocsTools,
  updates: buildUpdatesTools,
  schedules: buildSchedulesTools,
  workflows: buildWorkflowTools,
  board: buildBoardTools,
  todos: buildTodoTools,
  calendar: buildCalendarTools,
  serverControl: buildServerControlTools,
  serverShell: buildServerShellTools,
  diskAlerts: buildDiskAlertTools,
  chatFiles: buildChatFileTools,
  drive: buildDriveTools,
  plane: buildPlaneTools,
  giteaMirror: buildGiteaMirrorTools,
  github: buildGithubTools,
  infisical: buildInfisicalTools,
  vaultwarden: buildVaultwardenTools,
  postgres: buildPostgresTools,
  clickhouse: buildClickHouseTools,
  nginxProxyManager: buildNginxProxyManagerTools,
  tplinkRouter: buildTplinkRouterTools,
  zigbeeDongle: buildZigbeeDongleTools,
  netbird: buildNetbirdTools,
  googleCloud: buildGoogleCloudTools,
  coolify: buildCoolifyTools,
  dispatcharr: buildDispatcharrTools,
  jellyfin: buildJellyfinTools,
  server: async (context) =>
    buildServerTools(
      await context.serverConnections.connectionsFor(context.userId),
      context,
    ),
};

/**
 * As ferramentas de um agente, a partir dos nomes que tem na configuração. Só se
 * constroem os conjuntos de que ele precisa (os servidores, por exemplo, obrigam a ler
 * as ligações ao Proxmox), e vêm sempre pela ordem do catálogo: a lista tem de ser
 * igual de volta para volta para a cache valer.
 */
export async function buildToolbox(
  names: string[],
  context: AgentContext,
): Promise<AgentTool[]> {
  const wanted = TOOL_CATALOG.filter((entry) => names.includes(entry.name));
  const sets = [...new Set(wanted.map((entry) => entry.set))];
  const built = new Map(
    (await Promise.all(sets.map(async (set) => TOOL_SETS[set](context))))
      .flat()
      .map((tool) => [tool.name, tool]),
  );
  return wanted.flatMap((entry) => built.get(entry.name) ?? []);
}
