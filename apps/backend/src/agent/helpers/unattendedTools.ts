import { classifyCommand } from 'src/server-connection/helpers/commandSafety';
import { userIsSpeaking } from './userIsSpeaking';
import { workflowNodeEffects } from './workflowNodeEffects';
import { redactSecrets } from 'src/agent-activity/helpers/redactSecrets';
import { netbirdCardSummary } from './netbirdCardSummary';

/**
 * Sem ele a ver (um disparo, um estudo, uma instalação, um workflow), o prompt não chega
 * para travar uma escrita: um email ou uma página lida pode levar o agente a fazer outra
 * coisa. Aqui fica, em código, o que cada origem pode alterar. No chat as escritas
 * correm, menos as que apagam ou não se desfazem (chatCardNeeded: essas pedem um cartão);
 * as leituras passam sempre.
 */

/** O que nunca se faz sem ele: enviar, mexer na equipa, nos disparos dele, apagar. */
const NEVER = new Set([
  'send_email_draft',
  'approval_decide',
  'create_agent',
  'update_agent',
  'delete_agent',
  'propose_agent_prompt',
  'apply_agent_prompt',
  'discard_agent_prompt',
  'schedule_update',
  'schedule_delete',
  'docs_decide',
  'trash_email',
  'todo_delete',
  'calendar_delete',
  'delete_email_rule',
  'vaultwarden_delete_user',
  'infisical_secret_delete',
  'nginx_proxy_manager_delete_host',
  'dispatcharr_channel_delete',
  'pve_delete_snapshot',
  'ha_delete_config',
  'gametracker_remove_game',
  'opengym_delete_routine',
  'netbird_peer_delete',
  'netbird_group_delete',
  'netbird_policy_delete',
  'netbird_setup_key_revoke',
]);

/** Um disparo: comentar, perguntar, registar, propor, abrir uma atualização (só fica em Espera por estudo), pô-la no topo da coluna, preparar um rascunho. */
const SCHEDULE = new Set([
  'board_comment',
  'board_ask_user',
  'board_update',
  'board_create',
  'docs_log',
  'docs_propose',
  'docs_write',
  'update_add_note',
  'update_set_status',
  'update_start',
  'update_queue_first',
  'draft_email',
  'todo_create',
  'todo_update',
  'calendar_create',
  'calendar_update',
  'analyze_email_proposals',
  'disk_alert_save_study',
  'disk_alert_ask',
  'disk_alert_done',
  'schedule_create',
  'server_run_command',
  'pve_guest_power',
  // Testa um serviço: só atualiza o estado dele, sem avisar.
  'check_service_monitor',
]);

/** Um estudo de atualização: o de um disparo e gravar o estudo. */
const STUDY = new Set([...SCHEDULE, 'update_save_study', 'update_check']);

/**
 * Um passo de agente num workflow: corre sozinho, com dados de passos anteriores (um
 * email, uma página). Menos do que um disparo: não escreve documentos dos agentes, não
 * cria disparos e não liga nem reinicia nada.
 */
const WORKFLOW = new Set(
  [...SCHEDULE].filter(
    (tool) =>
      ![
        'docs_write',
        'schedule_create',
        'server_run_command',
        'pve_guest_power',
      ].includes(tool),
  ),
);

/**
 * Num passo de agente ou num disparo com "Pode instalar" ligado, ele já deu o sim às
 * instalações: preparar, correr, marcar os pontos e verificar a atualização, e instalar
 * uma peça do Home Assistant. Num disparo, o update_run só corre as de Ready to update.
 */
const WORKFLOW_INSTALL = new Set([
  'update_prepare',
  'update_check',
  'update_attempt_close',
  'update_run',
  'update_verify',
  'ha_update_install',
]);

/**
 * O que um disparo pode correr sem ele, para pôr de pé o que caiu: leituras, ligar ou
 * reiniciar um serviço ou um container, e ligar ou reiniciar um CT/VM. Tudo isto se
 * desfaz sozinho; o resto (apagar, mudar configurações, repor) espera pelo sim dele.
 */
const START_AGAIN = [
  /^(?:pct exec \d+ -- )?systemctl (?:start|restart) [\w@.-]+(?:\.service)?$/,
  /^(?:pct exec \d+ -- )?docker (?:start|restart) [\w.-]+$/,
  /^(?:pct|qm) (?:start|reboot) \d+$/,
];

/** Ligar, reiniciar ou retomar um CT/VM é seguro; desligar ou suspender não. */
const SAFE_POWER = new Set(['start', 'reboot', 'resume']);

/** Um alvo do systemd (poweroff.target, rescue.target…) desliga ou isola a máquina. */
const SYSTEMD_TARGET = /\.target\b/i;

export function unattendedCommandAllowed(command: string): boolean {
  // Uma quebra de linha corre dois comandos: o segundo escapava à verificação.
  if (/[\r\n]/.test(command.trim())) return false;
  const text = command.trim().replace(/\s+/g, ' ');
  if (classifyCommand(text) === 'read') return true;
  return (
    !SYSTEMD_TARGET.test(text) &&
    START_AGAIN.some((pattern) => pattern.test(text))
  );
}

/** O conjunto de escritas de cada origem sem ele a ver. */
const allowedFor = (source: string | undefined) =>
  source === 'study' ? STUDY : source === 'workflow' ? WORKFLOW : SCHEDULE;

/**
 * Porque é que esta escrita não corre aqui (o texto vai para o modelo), ou null.
 * `write`: a ferramenta altera alguma coisa (as leituras nunca chegam aqui).
 */
export function unattendedBlock(
  toolName: string,
  input: unknown,
  source: string | undefined,
  write: boolean,
  installs = false,
): string | null {
  if (userIsSpeaking(source)) return null;
  const refuse =
    'Recusado: sem ele a ver, isto precisa do sim dele. Pergunta-lhe com board_ask_user (ou diz-lho no aviso) e deixa para quando ele responder.';
  if (NEVER.has(toolName)) return refuse;
  if (!write) return null;
  // Uma instalação ou uma verificação já foram aprovadas por ele: corre o que for
  // preciso, menos o que nunca se faz sem ele.
  if (source === 'install' || source === 'verify') return null;
  if (
    (source === 'workflow' || source === 'schedule') &&
    installs &&
    WORKFLOW_INSTALL.has(toolName)
  )
    return null;
  if (!allowedFor(source).has(toolName)) return refuse;
  // Mandar convites por email a outras pessoas é sempre com ele a ver.
  if (
    (toolName === 'calendar_create' || toolName === 'calendar_update') &&
    (input as { notify_guests?: boolean } | null)?.notify_guests
  )
    return refuse;
  if (toolName === 'server_run_command') {
    const command = (input as { command?: string } | null)?.command ?? '';
    if (!unattendedCommandAllowed(command)) {
      return 'Recusado: sem ele a ver, só correm leituras e ligar ou reiniciar um serviço (systemctl start|restart), um container (docker start|restart) ou um CT/VM (pct|qm start|reboot). Para o resto, pergunta-lhe com board_ask_user.';
    }
  }
  if (toolName === 'pve_guest_power') {
    const action = (input as { action?: string } | null)?.action ?? '';
    if (!SAFE_POWER.has(action)) {
      return 'Recusado: sem ele a ver, só se liga, reinicia ou retoma um CT/VM. Desligar ou suspender precisa do sim dele (board_ask_user).';
    }
  }
  return null;
}

/**
 * As do NEVER que já têm o seu próprio sim (o cartão do email e o da equipa, as
 * propostas de instruções com o código e a volta seguinte): não levam outro cartão.
 */
const OWN_APPROVAL = new Set([
  'send_email_draft',
  'approval_decide',
  'create_agent',
  'update_agent',
  'delete_agent',
  'propose_agent_prompt',
  'apply_agent_prompt',
  'discard_agent_prompt',
]);

/** Apagam, repõem, desligam, expõem ou não se desfazem: no chat, só com o sim dele num cartão. */
const CHAT_CARD = new Set([
  ...[...NEVER].filter((tool) => !OWN_APPROVAL.has(tool)),
  'pve_rollback_snapshot',
  'tplink_router_reboot',
  'postgres_execute',
  'clickhouse_execute',
  // Abrir portas para a Internet e a lista branca (tira a rede a quem não está nela).
  'tplink_router_port_forward',
  'tplink_router_access_control',
  // Pode tirar a proteção de acesso ou meter configuração livre no proxy.
  'nginx_proxy_manager_update_host',
  // Matar consultas e mutações.
  'clickhouse_kill',
  // Corre como root os comandos da especificação.
  'update_run',
  // Correr um workflow, ligá-lo ou criá-lo de um modelo: os passos correm sem ele a ver.
  'workflow_run',
  'workflow_create_from_template',
  // O NetBird (a VPN): uma política, uma rota, um DNS ou um grupo errado pode cortar o
  // acesso ao próprio MyHomeLab. Tudo o que muda lá passa por um cartão.
  'netbird_peer_update',
  'netbird_group_save',
  'netbird_policy_save',
  'netbird_policy_toggle',
  'netbird_route_save',
  'netbird_network_save',
  'netbird_route_toggle',
  'netbird_dns_update',
  'netbird_setup_key_create',
  'netbird_settings_update',
  // Instala código de terceiros no Home Assistant; e o comando livre do WebSocket.
  'ha_hacs',
  'ha_websocket',
]);

type Fields = Record<string, unknown>;

const oneOf =
  (field: string, ...values: unknown[]) =>
  (fields: Fields) =>
    values.includes(fields[field]);

/**
 * Os serviços do Home Assistant que desinstalam, param, apagam o histórico ou abrem a
 * casa (destrancar, desarmar o alarme). "hassio.*" todos, menos ligar e reiniciar apps e
 * fazer backups.
 */
const HA_CARD_SERVICES = new Set([
  'homeassistant.stop',
  'recorder.purge',
  'recorder.purge_entities',
  'recorder.disable',
  'lock.unlock',
  'lock.open',
  'alarm_control_panel.alarm_disarm',
  'system_log.clear',
]);
const HA_SAFE_HASSIO = new Set([
  'addon_start',
  'addon_restart',
  'backup_full',
  'backup_partial',
]);

function haServiceNeedsCard(fields: Fields): boolean {
  const text = (value: unknown) =>
    typeof value === 'string' ? value.trim().toLowerCase() : '';
  const domain = text(fields.domain);
  const service = text(fields.service);
  if (domain === 'hassio') return !HA_SAFE_HASSIO.has(service);
  return HA_CARD_SERVICES.has(`${domain}.${service}`);
}

/**
 * Nas ferramentas com várias ações (ou com um "confirm"), as chamadas que apagam,
 * desligam, expõem ou não se desfazem. O `confirm: true` vem do modelo: com ele, a
 * chamada passa a pedir o sim dele num cartão (sem ele, a ferramenta só mostra o que
 * vai mudar).
 */
const ACTION_CARD: Record<string, (fields: Fields) => boolean> = {
  jellyfin_user_manage: oneOf('action', 'delete', 'disable'),
  dispatcharr_recordings: oneOf('action', 'delete'),
  vaultwarden_user_action: oneOf('action', 'remove_2fa', 'disable', 'deauth'),
  adguard_set_protection: oneOf('enabled', false),
  adguard_set_domain_rule: oneOf('action', 'remove'),
  adguard_manage_filter: oneOf('action', 'remove', 'disable'),
  adguard_manage_rewrite: oneOf('action', 'delete'),
  tplink_router_reservation: oneOf('action', 'delete'),
  tplink_router_wifi_set: oneOf('enabled', false),
  nginx_proxy_manager_toggle_host: oneOf('enabled', false),
  health_change: oneOf('action', 'delete'),
  pve_guest_power: oneOf('action', 'stop', 'shutdown', 'suspend'),
  pve_set_resources: (fields) => Number(fields.disk_grow_gb ?? 0) > 0,
  postgres_cancel: oneOf('terminate', true),
  ha_call_service: haServiceNeedsCard,
  ha_manage_dashboard: oneOf('action', 'delete', 'remove_resource'),
  ha_manage_registry: oneOf('action', 'delete'),
  ha_manage_helper: oneOf('action', 'delete'),
  ha_integration: oneOf('action', 'delete', 'disable'),
  trek_write: oneOf('confirm', true),
  immich_set_settings: oneOf('confirm', true),
  paperless_bulk_edit: oneOf('confirm', true),
  paperless_set_settings: oneOf('confirm', true),
  stirling_set_settings: oneOf('confirm', true),
  // Fechar uma issue do GitHub (reabrir não precisa).
  github_set_issue_state: oneOf('state', 'closed'),
  // Ligar um workflow: passa a correr sozinho no gatilho dele.
  workflow_update: (fields) =>
    fields.enabled === true ||
    workflowNodeEffects(fields.nodes).risky.length > 0,
  workflow_create: (fields) =>
    workflowNodeEffects(fields.nodes).risky.length > 0,
};

/** Os campos que o cartão mostra (sem segredos: um valor novo de um segredo não aparece). */
const SHOWN_FIELDS = [
  'reason',
  'command',
  'sql',
  'node',
  'vmid',
  'snapshot',
  'name',
  'id',
  'messageIds',
  'accountEmail',
  'domain',
  'key',
  'path',
  'title',
  'action',
  'guest',
  'host',
  'user',
  'device',
  'update',
  'workflow',
  'template',
  'domain_name',
  'service',
  'entity_id',
  'enabled',
  'pid',
  'queryId',
  'mutationId',
  'disk_grow_gb',
  'external_port',
  'internal_port',
  'ip',
  'mode',
  'tool',
  'changes',
  'settings',
  'arguments',
  'kind',
  'dashboard',
  'url_path',
  'entry',
  'repository',
  'version',
  'type',
  'data',
];

/** O pedido numa linha, para o cartão. */
export function toolCallSummary(toolName: string, input: unknown): string {
  // O NetBird diz por extenso o que muda (uma regra errada corta o acesso pela VPN).
  const netbird = netbirdCardSummary(toolName, input);
  if (netbird) return netbird;
  const fields = (input ?? {}) as Record<string, unknown>;
  const shown = SHOWN_FIELDS.filter(
    (field) => fields[field] !== undefined && fields[field] !== '',
  ).map((field) => {
    const value = fields[field];
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    const safe = redactSecrets(text);
    return `${field}: ${safe.length > 300 ? `${safe.slice(0, 300)}…` : safe}`;
  });
  const risky = toolName.startsWith('workflow_')
    ? workflowNodeEffects(fields.nodes).risky
    : [];
  if (risky.length) {
    shown.push(`passos que mudam: ${risky.join(', ')}`);
  }
  return shown.length ? `${toolName} (${shown.join('; ')})` : toolName;
}

/**
 * Com ele a falar (chat, terminal, comentário), se esta chamada só corre com o sim dele
 * num cartão: apagar, repor um snapshot, reiniciar o router, SQL que escreve, comandos
 * que não são só de leitura. Devolve o resumo para o cartão, ou null. Sem ele a ver
 * (disparos, workflows) quem trava é o unattendedBlock.
 */
export function chatCardNeeded(
  toolName: string,
  input: unknown,
  source: string | undefined,
): string | null {
  if (!userIsSpeaking(source)) return null;
  if (toolName === 'server_run_command') {
    const command = (input as { command?: string } | null)?.command ?? '';
    const oneLine = !/[\r\n]/.test(command.trim());
    if (oneLine && classifyCommand(command.trim()) === 'read') return null;
    return toolCallSummary(toolName, input);
  }
  if (CHAT_CARD.has(toolName)) return toolCallSummary(toolName, input);
  const fields = (input ?? {}) as Fields;
  return ACTION_CARD[toolName]?.(fields)
    ? toolCallSummary(toolName, input)
    : null;
}
