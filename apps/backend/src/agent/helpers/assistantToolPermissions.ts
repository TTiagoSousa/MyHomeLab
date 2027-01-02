import { AssistantAccess, assistantPermissionKey } from '@myhomelab/shared';
import { AgentTool } from 'src/assistant/claude-agent.client';
import { TOOL_CATALOG } from '../tool-catalog';
import { AccessTarget, appAccessBlock } from './appAccess';
import type { ChatApprovalService } from 'src/chat-approval/chat-approval.service';
import { chatCardNeeded, unattendedBlock } from './unattendedTools';
import { ALWAYS_ASK, toolRuleFor } from './toolRule';
import { workflowNodeEffects } from './workflowNodeEffects';
import { readOnlyAction } from './readOnlyAction';

/**
 * Para pôr num cartão do chat o que apaga ou não se desfaz: quem pede, a conversa e a
 * volta. Sem conversa (o terminal, um comentário), essas chamadas são recusadas.
 */
export interface ChatConfirm {
  userId: string;
  agentKey?: string;
  conversationId?: string;
  turnId: string;
  approvals: Pick<
    ChatApprovalService,
    'proposeToolRun' | 'runsWithoutAsking' | 'runTrusted'
  >;
  /** O Parar desta volta: a ferramenta à espera do sim deixa de esperar. */
  signal?: AbortSignal;
  /**
   * O chat ao vivo: a ferramenta espera pelo sim dele (o cartão aparece no sítio dela,
   * como o pedido de permissão do Claude Code). Sem isto, o cartão fica para depois.
   */
  live?: {
    agent: string;
    waiting: (agent: string, tool: string, approvalId: string) => void;
    decided: (approvalId: string, approved: boolean) => void;
  };
}

type Requirement = [area: string, access: AssistantAccess];

const read = (area: string): Requirement => [area, 'read'];
const write = (area: string): Requirement => [area, 'write'];

/** As ferramentas que leem ou escrevem sempre na mesma área. */
const FIXED: Record<string, Requirement> = {
  summarize_emails_today: read('email'),
  search_emails: read('email'),
  list_connected_emails: read('email'),
  analyze_inbox: read('email'),
  read_email: read('email'),
  read_email_attachment: read('email'),
  share_email_attachment: read('email'),
  modify_email: write('email'),
  trash_email: write('email'),
  draft_email: write('emailSend'),
  send_email_draft: write('emailSend'),
  list_email_rules: read('emailRules'),
  get_proposal_settings: read('emailRules'),
  list_email_proposals: read('emailRules'),
  create_email_rule: write('emailRules'),
  update_email_rule: write('emailRules'),
  delete_email_rule: write('emailRules'),
  set_proposal_settings: write('emailRules'),
  analyze_email_proposals: write('emailRules'),
  implement_email_proposal: write('emailRules'),
  dismiss_email_proposal: write('emailRules'),

  todo_lists: read('todos'),
  todo_list: read('todos'),
  todo_create: write('todos'),
  todo_update: write('todos'),
  todo_delete: write('todos'),
  todo_create_list: write('todos'),
  calendar_list: read('calendar'),
  calendar_events: read('calendar'),
  calendar_tags: read('calendar'),
  calendar_free: read('calendar'),
  calendar_create: write('calendar'),
  calendar_update: write('calendar'),
  calendar_delete: write('calendar'),
  calendar_create_calendar: write('calendar'),

  list_service_monitors: read('servers'),
  check_service_monitor: write('servers'),
  list_notifications: read('servers'),
  disk_health: read('servers'),
  list_servers: read('servers'),
  list_proxmox_guests: read('servers'),
  get_guest_status: read('servers'),
  check_service_status: read('servers'),

  pve_guest_config: read('serverControl'),
  pve_list_snapshots: read('serverControl'),
  pve_guest_power: write('serverControl'),
  pve_create_snapshot: write('serverControl'),
  pve_rollback_snapshot: write('serverControl'),
  pve_delete_snapshot: write('serverControl'),
  pve_backup_now: write('serverControl'),
  pve_set_resources: write('serverControl'),
  disk_alert_get: read('serverControl'),
  disk_alert_save_study: write('serverControl'),
  disk_alert_grow: write('serverControl'),
  disk_alert_ask: write('serverControl'),
  disk_alert_done: write('serverControl'),

  docs_search: read('docs'),
  docs_projects: read('docs'),
  docs_layout: read('docs'),
  docs_targets: read('docs'),
  docs_read: read('docs'),
  docs_write: write('docs'),
  docs_log: write('docs'),
  docs_propose: write('docs'),
  docs_decide: write('docs'),
  chat_files_list: read('chatFiles'),
  chat_file_read: read('chatFiles'),
  chat_file_query: read('chatFiles'),
  chat_file_ask: read('chatFiles'),

  updates_list: read('updates'),
  update_status: read('updates'),
  update_release_notes: read('updates'),
  pbs_backups: read('updates'),
  update_list_new: read('updates'),
  update_start: write('updates'),
  update_queue_first: write('updates'),
  update_cron_list: read('updates'),
  update_cron_set: write('updates'),
  update_known_issues: read('updates'),
  update_save_study: write('updates'),
  update_set_status: write('updates'),
  update_add_note: write('updates'),
  update_prepare: write('updates'),
  update_verify: write('updates'),
  update_run: write('updates'),
  update_check: write('updates'),
  board_list: read('board'),
  board_get: read('board'),
  board_create: write('board'),
  board_project_create: write('board'),
  board_update: write('board'),
  board_comment: write('board'),
  board_ask_user: write('board'),
  update_attempt_close: write('updates'),

  schedule_list: read('schedules'),
  schedule_create: write('schedules'),
  schedule_update: write('schedules'),
  schedule_delete: write('schedules'),

  workflow_list: read('workflows'),
  workflow_get: read('workflows'),
  workflow_runs: read('workflows'),
  workflow_create: write('workflows'),
  workflow_update: write('workflows'),
  workflow_run: write('workflows'),
  workflow_ids: read('workflows'),
  workflow_templates: read('workflows'),
  workflow_test: read('workflows'),
  workflow_create_from_template: write('workflows'),
  workflow_cancel: write('workflows'),
  workflow_retry: write('workflows'),

  server_command_history: read('serverShell'),
  server_inventory: read('serverShell'),
  server_run_command: write('serverShell'),

  forgejo_list_repos: read('forgejo'),
  forgejo_list_issues: read('forgejo'),
  forgejo_get_issue: read('forgejo'),
  forgejo_list_releases: read('forgejo'),
  forgejo_list_commits: read('forgejo'),
  forgejo_list_action_runs: read('forgejo'),
  forgejo_create_issue: write('forgejo'),
  forgejo_comment_issue: write('forgejo'),
  forgejo_set_issue_state: write('forgejo'),

  ha_overview: read('homeAssistant'),
  ha_list_updates: read('homeAssistant'),
  ha_list_entities: read('homeAssistant'),
  ha_get_entity: read('homeAssistant'),
  ha_list_services: read('homeAssistant'),
  ha_list_configs: read('homeAssistant'),
  ha_get_config: read('homeAssistant'),
  ha_system_log: read('homeAssistant'),
  ha_call_service: write('homeAssistant'),
  ha_update_install: write('homeAssistant'),
  ha_save_config: write('homeAssistant'),
  ha_delete_config: write('homeAssistant'),
  ha_update_entity: write('homeAssistant'),
  ha_list_dashboards: read('homeAssistant'),
  ha_get_dashboard: read('homeAssistant'),
  ha_list_registry: read('homeAssistant'),
  ha_list_helpers: read('homeAssistant'),
  ha_hacs_list: read('homeAssistant'),
  ha_history: read('homeAssistant'),
  ha_render_template: read('homeAssistant'),
  ha_save_dashboard: write('homeAssistant'),
  ha_manage_dashboard: write('homeAssistant'),
  ha_manage_registry: write('homeAssistant'),
  ha_update_device: write('homeAssistant'),
  ha_manage_helper: write('homeAssistant'),
  ha_integration: write('homeAssistant'),
  ha_config_flow: write('homeAssistant'),
  ha_hacs: write('homeAssistant'),
  ha_backups: write('homeAssistant'),
  ha_websocket: write('homeAssistant'),
  nextcloud_overview: read('nextcloud'),
  nextcloud_list_apps: read('nextcloud'),
  opengym_overview: read('opengym'),
  trek_overview: read('trek'),
  trek_tools: read('trek'),
  trek_tool_help: read('trek'),
  trek_read: read('trek'),
  trek_write: write('trek'),
  opengym_search_exercises: read('opengym'),
  opengym_list_routines: read('opengym'),
  opengym_create_routine: write('opengym'),
  opengym_schedule_week: write('opengym'),
  opengym_update_routine: write('opengym'),
  opengym_delete_routine: write('opengym'),
  gametracker_overview: read('gametracker'),
  gametracker_shelf: read('gametracker'),
  gametracker_search: read('gametracker'),
  gametracker_game: read('gametracker'),
  gametracker_watchlist: read('gametracker'),
  gametracker_set_game: write('gametracker'),
  gametracker_remove_game: write('gametracker'),
  gametracker_watch_price: write('gametracker'),
  immich_overview: read('immich'),
  immich_search: read('immich'),
  immich_albums: read('immich'),
  immich_album: read('immich'),
  immich_people: read('immich'),
  immich_duplicates: read('immich'),
  immich_queues: read('immich'),
  immich_settings: read('immich'),
  immich_save_album: write('immich'),
  immich_update_person: write('immich'),
  immich_run_job: write('immich'),
  immich_set_settings: write('immich'),
  paperless_overview: read('paperless'),
  paperless_search: read('paperless'),
  paperless_document: read('paperless'),
  paperless_metadata: read('paperless'),
  paperless_tasks: read('paperless'),
  paperless_automations: read('paperless'),
  paperless_settings: read('paperless'),
  paperless_update_document: write('paperless'),
  paperless_bulk_edit: write('paperless'),
  paperless_save_object: write('paperless'),
  paperless_set_settings: write('paperless'),
  stirling_overview: read('stirling'),
  stirling_operations: read('stirling'),
  stirling_describe: read('stirling'),
  stirling_results: read('stirling'),
  stirling_settings: read('stirling'),
  stirling_run: write('stirling'),
  stirling_file_in: read('stirling'),
  stirling_file_out: write('stirling'),
  stirling_set_settings: write('stirling'),
  plane_overview: read('plane'),
  plane_project: read('plane'),
  plane_list: read('plane'),
  plane_get: read('plane'),
  plane_search: read('plane'),
  plane_create: write('plane'),
  plane_update: write('plane'),
  plane_comment: write('plane'),
  gitea_mirror_overview: read('giteaMirror'),
  gitea_mirror_repos: read('giteaMirror'),
  gitea_mirror_activity: read('giteaMirror'),
  gitea_mirror_add: write('giteaMirror'),
  gitea_mirror_run: write('giteaMirror'),
  gitea_mirror_import: write('giteaMirror'),
  github_overview: read('github'),
  github_repos: read('github'),
  github_issues: read('github'),
  github_issue: read('github'),
  github_pulls: read('github'),
  github_runs: read('github'),
  github_create_issue: write('github'),
  github_comment: write('github'),
  github_set_issue_state: write('github'),
  jellyfin_overview: read('jellyfin'),
  jellyfin_libraries: read('jellyfin'),
  jellyfin_search: read('jellyfin'),
  jellyfin_sessions: read('jellyfin'),
  jellyfin_users: read('jellyfin'),
  jellyfin_tasks: read('jellyfin'),
  jellyfin_activity: read('jellyfin'),
  jellyfin_scan: write('jellyfin'),
  jellyfin_session_control: write('jellyfin'),
  jellyfin_user_manage: write('jellyfin'),
  jellyfin_task_run: write('jellyfin'),
  jellyfin_restart: write('jellyfin'),
  jellyfin_server_backup: write('jellyfin'),
  dispatcharr_overview: read('dispatcharr'),
  dispatcharr_channels: read('dispatcharr'),
  dispatcharr_streams: read('dispatcharr'),
  dispatcharr_connections: read('dispatcharr'),
  dispatcharr_channel_edit: write('dispatcharr'),
  dispatcharr_channel_create: write('dispatcharr'),
  dispatcharr_channel_delete: write('dispatcharr'),
  dispatcharr_refresh: write('dispatcharr'),
  dispatcharr_stop: write('dispatcharr'),
  dispatcharr_recordings: write('dispatcharr'),
  dispatcharr_backups: write('dispatcharr'),
  coolify_overview: read('coolify'),
  coolify_resources: read('coolify'),
  coolify_resource: read('coolify'),
  coolify_deploy: write('coolify'),
  coolify_control: write('coolify'),
  coolify_deployments: read('coolify'),
  coolify_logs: read('coolify'),
  coolify_envs: read('coolify'),
  coolify_set_env: write('coolify'),
  coolify_server: read('coolify'),
  nginx_proxy_manager_overview: read('nginxProxyManager'),
  nginx_proxy_manager_hosts: read('nginxProxyManager'),
  nginx_proxy_manager_host: read('nginxProxyManager'),
  nginx_proxy_manager_create_host: write('nginxProxyManager'),
  nginx_proxy_manager_update_host: write('nginxProxyManager'),
  nginx_proxy_manager_toggle_host: write('nginxProxyManager'),
  nginx_proxy_manager_delete_host: write('nginxProxyManager'),
  nginx_proxy_manager_certificates: read('nginxProxyManager'),
  nginx_proxy_manager_renew_certificate: write('nginxProxyManager'),
  nginx_proxy_manager_access_lists: read('nginxProxyManager'),
  nginx_proxy_manager_audit: read('nginxProxyManager'),
  tplink_router_overview: read('tplinkRouter'),
  tplink_router_clients: read('tplinkRouter'),
  tplink_router_wifi: read('tplinkRouter'),
  tplink_router_dhcp: read('tplinkRouter'),
  tplink_router_port_forwards: read('tplinkRouter'),
  tplink_router_access: read('tplinkRouter'),
  tplink_router_wifi_set: write('tplinkRouter'),
  tplink_router_block: write('tplinkRouter'),
  tplink_router_access_control: write('tplinkRouter'),
  tplink_router_reservation: write('tplinkRouter'),
  tplink_router_port_forward: write('tplinkRouter'),
  tplink_router_wan_renew: write('tplinkRouter'),
  tplink_router_reboot: write('tplinkRouter'),
  // O SONOFF Dongle (Zigbee) é a rede Zigbee da casa: fica na área do Home Assistant.
  zigbee_dongle_status: read('homeAssistant'),
  // O NetBird (a VPN): cada escrita pede ainda o sim dele num cartão (unattendedTools).
  netbird_overview: read('netbird'),
  gcloud_overview: read('googleCloud'),
  netbird_peers: read('netbird'),
  netbird_groups: read('netbird'),
  netbird_policies: read('netbird'),
  netbird_routes: read('netbird'),
  netbird_dns: read('netbird'),
  netbird_setup_keys: read('netbird'),
  netbird_events: read('netbird'),
  netbird_peer_update: write('netbird'),
  netbird_peer_delete: write('netbird'),
  netbird_group_save: write('netbird'),
  netbird_group_delete: write('netbird'),
  netbird_policy_save: write('netbird'),
  netbird_policy_toggle: write('netbird'),
  netbird_policy_delete: write('netbird'),
  netbird_route_save: write('netbird'),
  netbird_network_save: write('netbird'),
  netbird_route_toggle: write('netbird'),
  netbird_dns_update: write('netbird'),
  netbird_setup_key_create: write('netbird'),
  netbird_setup_key_revoke: write('netbird'),
  netbird_settings_update: write('netbird'),
  clickhouse_overview: read('clickhouse'),
  clickhouse_tables: read('clickhouse'),
  clickhouse_describe: read('clickhouse'),
  clickhouse_query: read('clickhouse'),
  clickhouse_execute: write('clickhouse'),
  clickhouse_queries: read('clickhouse'),
  clickhouse_kill: write('clickhouse'),
  clickhouse_health: read('clickhouse'),
  postgres_overview: read('postgres'),
  postgres_tables: read('postgres'),
  postgres_describe: read('postgres'),
  postgres_query: read('postgres'),
  postgres_execute: write('postgres'),
  postgres_activity: read('postgres'),
  postgres_cancel: write('postgres'),
  postgres_maintenance: read('postgres'),
  vaultwarden_overview: read('vaultwarden'),
  vaultwarden_users: read('vaultwarden'),
  vaultwarden_organizations: read('vaultwarden'),
  vaultwarden_config: read('vaultwarden'),
  vaultwarden_invite: write('vaultwarden'),
  vaultwarden_user_action: write('vaultwarden'),
  vaultwarden_delete_user: write('vaultwarden'),
  vaultwarden_backup_db: write('vaultwarden'),
  vaultwarden_test_smtp: write('vaultwarden'),
  infisical_overview: read('infisical'),
  infisical_secrets: read('infisical'),
  infisical_secret_get: read('infisical'),
  infisical_folders: read('infisical'),
  infisical_secret_set: write('infisical'),
  infisical_secret_delete: write('infisical'),
  infisical_folder_create: write('infisical'),
  drive_search: read('drive'),
  drive_links: read('drive'),
  drive_read: read('drive'),
  drive_sheet_query: read('drive'),
  drive_ask: read('drive'),
  drive_history: read('drive'),
  drive_sheet_update: write('drive'),
  drive_sheet_append: write('drive'),
  drive_sheet_add_tab: write('drive'),
  drive_create: write('drive'),
  drive_create_folder: write('drive'),
  drive_sheet_format: write('drive'),
  drive_convert_to_sheet: write('drive'),
  solidtime_overview: read('solidtime'),
  solidtime_entries: read('solidtime'),
  solidtime_report: read('solidtime'),
  solidtime_catalog: read('solidtime'),
  solidtime_start_timer: write('solidtime'),
  solidtime_stop_timer: write('solidtime'),
  solidtime_save_entry: write('solidtime'),
  solidtime_save_object: write('solidtime'),
  adguard_overview: read('adguard'),
  adguard_query_log: read('adguard'),
  adguard_check_domain: read('adguard'),
  adguard_list_filters: read('adguard'),
  adguard_get_settings: read('adguard'),
  adguard_set_protection: write('adguard'),
  adguard_set_domain_rule: write('adguard'),
  adguard_set_user_rules: write('adguard'),
  adguard_manage_filter: write('adguard'),
  adguard_refresh_filters: write('adguard'),
  adguard_set_filter_interval: write('adguard'),
  adguard_manage_rewrite: write('adguard'),
  adguard_set_blocked_services: write('adguard'),

  list_team: read('team'),
  list_available_tools: read('team'),
  create_agent: write('team'),
  update_agent: write('team'),
  delete_agent: write('team'),
  list_agent_prompts: read('prompts'),
  propose_agent_prompt: write('prompts'),
  apply_agent_prompt: write('prompts'),
  discard_agent_prompt: write('prompts'),
};

/** Em que área da saúde cai cada métrica (leitura) e cada tipo de registo (escrita). */
const HEALTH_AREA: Record<string, string> = {
  sleep: 'healthSleep',
  heart_rate: 'healthVitals',
  skin_temperature: 'healthVitals',
  blood_oxygen: 'healthVitals',
  stress: 'healthVitals',
  vitals: 'healthVitals',
  vital: 'healthVitals',
  steps: 'healthActivity',
  exercise: 'healthActivity',
  training: 'healthActivity',
  workout: 'healthActivity',
  weight: 'healthBody',
  body: 'healthBody',
  profile: 'healthBody',
  water: 'healthNutrition',
  nutrition: 'healthNutrition',
  meal: 'healthNutrition',
  intakes: 'healthNutrition',
  intake: 'healthNutrition',
  fasting: 'healthNutrition',
  fast: 'healthNutrition',
  fast_start: 'healthNutrition',
  fast_end: 'healthNutrition',
  labs: 'healthMedical',
  medication: 'healthMedical',
  medical: 'healthMedical',
  condition: 'healthMedical',
  diary: 'healthJournal',
  mood: 'healthJournal',
};

/** O resumo e o detalhe mostram sono, sinais vitais e atividade juntos. */
const HEALTH_SUMMARY: Requirement[] = [
  read('healthSleep'),
  read('healthVitals'),
  read('healthActivity'),
];

/** Todas as áreas da saúde: um registo de um tipo que não se conhece precisa de todas. */
const HEALTH_AREAS = [...new Set(Object.values(HEALTH_AREA))];

/**
 * O que a chamada faz noutras áreas além da sua: o stirling_run (e a ponte do MCP,
 * stirling_file_in/out) lê e grava no Paperless
 * e no Nextcloud, o update_run corre comandos como root no servidor e os passos de um
 * workflow criado ou mudado pelo Jarvis correm depois com as mesmas permissões.
 */
function otherAreas(toolName: string, input: unknown): Requirement[] {
  const fields = (input ?? {}) as Record<string, unknown>;
  if (toolName === 'update_run') return [write('serverShell')];
  if (toolName === 'workflow_create' || toolName === 'workflow_update') {
    return workflowNodeEffects(fields.nodes).requirements;
  }
  if (
    toolName !== 'stirling_run' &&
    toolName !== 'stirling_file_in' &&
    toolName !== 'stirling_file_out'
  )
    return [];
  const extra: Requirement[] = [];
  const inputs =
    toolName === 'stirling_file_in'
      ? [fields]
      : Array.isArray(fields.inputs)
        ? (fields.inputs as Record<string, unknown>[])
        : [];
  if (inputs.some((item) => item?.paperless_id !== undefined)) {
    extra.push(read('paperless'));
  }
  if (inputs.some((item) => item?.nextcloud_path !== undefined)) {
    extra.push(read('nextcloud'));
  }
  const save = (fields.save ?? {}) as Record<string, unknown>;
  if (save.paperless) extra.push(write('paperless'));
  // O Nextcloud só tem a permissão de ler: gravar lá também a pede.
  if (save.nextcloud) extra.push(read('nextcloud'));
  return extra;
}

/** O que uma chamada precisa. Ferramentas sem área (os subagentes) não precisam de nada. */
export function toolRequirements(
  toolName: string,
  input: unknown,
): Requirement[] {
  const fixed = FIXED[toolName];
  if (fixed && readOnlyAction(toolName, input)) return [read(fixed[0])];
  if (fixed) return [fixed, ...otherAreas(toolName, input)];

  const fields = (input ?? {}) as { metric?: string; kind?: string };
  if (toolName === 'health_overview' || toolName === 'health_detail') {
    return HEALTH_SUMMARY;
  }
  // O dia junta tudo: sono, sinais, atividade, água, medicação e o diário.
  if (toolName === 'health_today') return HEALTH_AREAS.map(read);
  if (toolName === 'health_dose' || toolName === 'health_appointment') {
    return [write('healthMedical')];
  }
  // As atividades pessoais (piano, leitura…) vivem com o diário e os hábitos.
  if (toolName === 'activity_status') return [read('healthJournal')];
  if (toolName === 'activity_log') return [write('healthJournal')];
  if (toolName === 'health_visit_prep') {
    return [read('healthMedical'), read('healthJournal')];
  }
  if (toolName === 'health_metric') {
    const area = HEALTH_AREA[fields.metric ?? ''];
    return area ? [read(area)] : HEALTH_SUMMARY;
  }
  if (toolName === 'health_log' || toolName === 'health_change') {
    // Um tipo que não se conhece (ou nenhum) não salta a permissão: precisa de todas.
    const area = HEALTH_AREA[fields.kind ?? ''];
    return area ? [write(area)] : HEALTH_AREAS.map(write);
  }
  return [];
}

/**
 * Tira ao modelo o que o utilizador desligou em Assistente → Definições →
 * Permissões e, fora do chat (`source`), o que só se faz com ele a ver. No chat, o que
 * apaga ou não se desfaz fica num cartão (`confirm`) e só corre com o sim dele. As
 * definições das ferramentas ficam iguais (a cache vive do prefixo); só o handler
 * passa a recusar, e o modelo explica-o.
 */
export function guardTools(
  tools: AgentTool[],
  denied: string[],
  access?: { agentKey: string; targets: () => Promise<AccessTarget[]> },
  source?: string,
  confirm?: ChatConfirm,
  installs = false,
): AgentTool[] {
  if (!denied.length && !access && !source && !confirm) return tools;
  return tools.map((tool) => ({
    ...tool,
    handler: async (input: unknown) => {
      const unattended = unattendedBlock(
        tool.name,
        input,
        source,
        !readOnlyAction(tool.name, input) &&
          (isWriteTool(tool.name) ||
            toolRequirements(tool.name, input).some(
              ([, needed]) => needed === 'write',
            )),
        installs,
      );
      if (unattended) return unattended;
      if (access) {
        const blocked = appAccessBlock(
          tool.name,
          input,
          access.agentKey,
          await access.targets(),
        );
        if (blocked) return blocked;
      }
      const blocked = toolRequirements(tool.name, input).find(
        ([area, access]) =>
          denied.includes(assistantPermissionKey(area, access)),
      );
      if (blocked) {
        const what = blocked[1] === 'read' ? 'ler' : 'alterar';
        return (
          `Sem permissão: o utilizador não deixa o Jarvis ${what} isto (${blocked[0]}). ` +
          'Diz-lhe que pode ligar em Assistente → Definições → Permissões.'
        );
      }
      const card = chatCardNeeded(tool.name, input, source);
      if (card) {
        if (source !== 'chat' || !confirm?.conversationId) {
          return 'Recusado: isto apaga ou não se desfaz e só corre com o sim dele num cartão do chat do site. Diz-lhe para o pedir lá.';
        }
        const rule = toolRuleFor(tool.name, input);
        if (
          !ALWAYS_ASK.has(tool.name) &&
          (await confirm.approvals.runsWithoutAsking(
            confirm.conversationId,
            rule,
          ))
        ) {
          return confirm.approvals.runTrusted(
            confirm.userId,
            confirm.agentKey ?? 'ceo',
            tool.name,
            card,
            { conversationId: confirm.conversationId, turnId: confirm.turnId },
            () => tool.handler(input),
          );
        }
        return confirm.approvals.proposeToolRun(
          confirm.userId,
          confirm.agentKey ?? 'ceo',
          tool.name,
          input,
          card,
          { conversationId: confirm.conversationId, turnId: confirm.turnId },
          () => tool.handler(input),
          {
            rule,
            wait: confirm.live
              ? {
                  signal: confirm.signal,
                  onCard: (id) =>
                    confirm.live!.waiting(confirm.live!.agent, tool.name, id),
                  onDecided: (id, approved) =>
                    confirm.live!.decided(id, approved),
                }
              : undefined,
          },
        );
      }
      return tool.handler(input);
    },
  }));
}

/**
 * As que o catálogo marca como escrita: é a fonte de verdade, para uma entrada que
 * falte no FIXED nunca passar por leitura (num disparo, uma escrita sem área corria).
 */
const CATALOG_WRITES = new Set(
  TOOL_CATALOG.filter((entry) => entry.access === 'write').map(
    (entry) => entry.name,
  ),
);

/** A ferramenta altera alguma coisa (escrita numa área), com qualquer pedido. */
export function isWriteTool(toolName: string): boolean {
  if (
    toolName === 'health_log' ||
    toolName === 'health_change' ||
    toolName === 'health_dose' ||
    toolName === 'health_appointment' ||
    toolName === 'activity_log'
  )
    return true;
  return CATALOG_WRITES.has(toolName) || FIXED[toolName]?.[1] === 'write';
}
