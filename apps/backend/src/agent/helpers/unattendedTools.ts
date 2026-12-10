import { classifyCommand } from 'src/server-connection/helpers/commandSafety';
import { userIsSpeaking } from './userIsSpeaking';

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
  'delete_email_rule',
  'vaultwarden_delete_user',
  'infisical_secret_delete',
  'nginx_proxy_manager_delete_host',
  'dispatcharr_channel_delete',
  'pve_delete_snapshot',
  'ha_delete_config',
  'gametracker_remove_game',
  'opengym_delete_routine',
]);

/** Um disparo: comentar, perguntar, registar, propor, abrir uma atualização (só fica em Espera por estudo), preparar um rascunho. */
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
  'draft_email',
  'todo_create',
  'todo_update',
  'analyze_email_proposals',
  'disk_alert_save_study',
  'disk_alert_ask',
  'disk_alert_done',
  'schedule_create',
  'server_run_command',
  'pve_guest_power',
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
): string | null {
  if (userIsSpeaking(source)) return null;
  const refuse =
    'Recusado: sem ele a ver, isto precisa do sim dele. Pergunta-lhe com board_ask_user (ou diz-lho no aviso) e deixa para quando ele responder.';
  if (NEVER.has(toolName)) return refuse;
  if (!write) return null;
  // Uma instalação ou uma verificação já foram aprovadas por ele: corre o que for
  // preciso, menos o que nunca se faz sem ele.
  if (source === 'install' || source === 'verify') return null;
  if (!allowedFor(source).has(toolName)) return refuse;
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

/** Apagam, repõem ou não se desfazem: no chat, só com o sim dele num cartão. */
const CHAT_CARD = new Set([
  ...[...NEVER].filter((tool) => !OWN_APPROVAL.has(tool)),
  'pve_rollback_snapshot',
  'tplink_router_reboot',
  'postgres_execute',
  'clickhouse_execute',
]);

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
];

/** O pedido numa linha, para o cartão. */
export function toolCallSummary(toolName: string, input: unknown): string {
  const fields = (input ?? {}) as Record<string, unknown>;
  const shown = SHOWN_FIELDS.filter(
    (field) => fields[field] !== undefined && fields[field] !== '',
  ).map((field) => {
    const value = fields[field];
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    return `${field}: ${text.length > 300 ? `${text.slice(0, 300)}…` : text}`;
  });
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
  return CHAT_CARD.has(toolName) ? toolCallSummary(toolName, input) : null;
}
