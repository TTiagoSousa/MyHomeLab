import type { ToolRule } from 'src/chat-approval/chat-approval.types';
import { toolAction } from '../tool-catalog';

/**
 * O que nunca corre sem o sim dele, nem no modo Auto nem com "não perguntes mais":
 * enviar e apagar emails, mexer na equipa e nas instruções, apagar segredos e contas,
 * SQL que escreve, os disparos dele e decidir cartões.
 */
export const ALWAYS_ASK = new Set([
  'send_email_draft',
  'trash_email',
  'delete_email_rule',
  'create_agent',
  'update_agent',
  'delete_agent',
  'propose_agent_prompt',
  'apply_agent_prompt',
  'discard_agent_prompt',
  'approval_decide',
  'schedule_update',
  'schedule_delete',
  'docs_decide',
  'infisical_secret_delete',
  'vaultwarden_delete_user',
  'postgres_execute',
  'clickhouse_execute',
  // O comando livre do Home Assistant: cada um é diferente, pede sempre.
  'ha_websocket',
  // O NetBird (a VPN): cada mudança pede o sim, também no modo Auto.
  'netbird_peer_update',
  'netbird_peer_delete',
  'netbird_group_save',
  'netbird_group_delete',
  'netbird_policy_save',
  'netbird_policy_toggle',
  'netbird_policy_delete',
  'netbird_route_save',
  'netbird_network_save',
  'netbird_route_toggle',
  'netbird_dns_update',
  'netbird_setup_key_create',
  'netbird_setup_key_revoke',
  'netbird_settings_update',
]);

/** Encadeamentos, redireções e substituições: um comando assim pede sempre. */
const COMPOUND = /[;&|<>`\\\r\n]|\$\(/;

/** As palavras de um comando, sem sudo, variáveis à frente nem o "pct exec <id> --". */
function commandWords(command: string): string[] | null {
  const text = command.trim();
  if (!text || COMPOUND.test(text)) return null;
  const tokens = text.split(/\s+/);
  let index = 0;
  for (;;) {
    const token = tokens[index];
    if (token === undefined) return null;
    if (token === 'sudo' || /^[A-Za-z_][A-Za-z0-9_]*=/.test(token)) {
      index += 1;
      continue;
    }
    if (
      token === 'pct' &&
      tokens[index + 1] === 'exec' &&
      tokens[index + 3] === '--'
    ) {
      index += 4;
      continue;
    }
    break;
  }
  return tokens.slice(index);
}

/**
 * O programa de um comando. Null se vier uma opção no lugar do programa ("sudo -u
 * postgres …": o programa seria "-u") ou se não for um nome simples.
 */
export function commandProgram(command: string): string | null {
  const words = commandWords(command);
  if (!words?.length) return null;
  if (words[0].startsWith('-')) return null;
  const program = words[0].split('/').pop() ?? '';
  return /^[A-Za-z0-9._+-]+$/.test(program) ? program : null;
}

/**
 * Lista de permitidos do "não perguntes mais" num comando: o programa e a ação que
 * podem ganhar regra, sempre os dois juntos ("systemctl restart", nunca "systemctl",
 * que também desliga a máquina). Shells, interpretadores e programas que correm outro
 * comando (env, xargs, timeout, nohup, find -exec…) nunca ganham regra — o resto pede
 * sempre, uma vez de cada.
 */
const RULE_ACTIONS: Record<string, string[]> = {
  systemctl: [
    'start',
    'restart',
    'reload',
    'try-restart',
    'reload-or-restart',
    'daemon-reload',
    'reset-failed',
    'enable',
  ],
  apt: ['update', 'upgrade', 'install', 'full-upgrade'],
  'apt-get': ['update', 'upgrade', 'install', 'dist-upgrade'],
  docker: ['start', 'restart', 'pull'],
  pct: ['start', 'reboot', 'resume', 'snapshot'],
  qm: ['start', 'reboot', 'resume', 'snapshot'],
  pveam: ['update'],
  certbot: ['renew', 'certificates'],
  mkdir: [],
  touch: [],
};

/**
 * As únicas opções que um comando com regra pode levar. Outras ficam de fora: o
 * "apt -o APT::Update::Pre-Invoke::=…" corre um comando qualquer.
 */
const RULE_FLAGS = new Set([
  '-y',
  '--yes',
  '--assume-yes',
  '-q',
  '-qq',
  '--quiet',
  '--no-install-recommends',
  '--only-upgrade',
  '--now',
  '--no-pager',
  '--no-block',
  '-d',
  '--detach',
  '-p',
  '--parents',
]);

/** O "docker compose <ação>": também só pull, up e restart. */
const DOCKER_COMPOSE_ACTIONS = ['pull', 'up', 'restart'];

/** A ação (a primeira palavra que não é opção depois do programa). */
const firstAction = (words: string[]): string | undefined =>
  words.slice(1).find((word) => !word.startsWith('-'));

/** A regra de um comando no servidor ("programa ação"), ou null se não pode ter regra. */
export function commandRule(command: string): string | null {
  const program = commandProgram(command);
  const words = commandWords(command);
  if (!program || !words) return null;
  const actions = RULE_ACTIONS[program];
  if (!actions) return null;
  const args = words.slice(1);
  if (args.some((word) => /["'$]/.test(word))) return null;
  if (args.some((word) => word.startsWith('-') && !RULE_FLAGS.has(word))) {
    return null;
  }
  // Um alvo do systemd (poweroff.target, rescue.target) desliga ou isola a máquina.
  if (args.some((word) => /\.target$/i.test(word))) return null;
  if (!actions.length) return program;
  const action = firstAction(words);
  if (!action) return null;
  if (program === 'docker' && action === 'compose') {
    const sub = firstAction(words.slice(words.indexOf('compose')));
    return sub && DOCKER_COMPOSE_ACTIONS.includes(sub)
      ? `docker compose ${sub}`
      : null;
  }
  return actions.includes(action) ? `${program} ${action}` : null;
}

/**
 * Nas ferramentas com várias ações, a regra vale pela ação ("vaultwarden_user_action:
 * disable" não deixa passar o "remove_2fa"); nas que chamam outra coisa, pelo alvo (a
 * ferramenta do TREK, o serviço do Home Assistant, o workflow).
 */
function ruleDetail(tool: string, fields: Record<string, unknown>): string {
  const text = (value: unknown) =>
    typeof value === 'string' || typeof value === 'number'
      ? String(value).trim()
      : '';
  if (tool === 'trek_write') return text(fields.tool);
  if (tool === 'ha_call_service') {
    const domain = text(fields.domain);
    const service = text(fields.service);
    return domain && service ? `${domain}.${service}`.toLowerCase() : '';
  }
  if (tool.startsWith('workflow_')) {
    return text(fields.workflow) || text(fields.template);
  }
  if (tool === 'pve_guest_power') {
    const action = text(fields.action);
    const guest = text(fields.guest);
    return action && guest ? `${action} ${guest}` : action;
  }
  return text(fields.action);
}

/**
 * A regra do "Sim, e não perguntes mais isto" de uma chamada: um comando no servidor
 * vale pelo programa e pela ação, e só os da lista de permitidos (RULE_ACTIONS); uma
 * ferramenta com várias ações vale pela ação; o resto pela ferramenta. Null quando não
 * pode haver regra (o que pede sempre, comandos fora da lista).
 */
export function toolRuleFor(tool: string, input: unknown): ToolRule | null {
  if (ALWAYS_ASK.has(tool)) return null;
  if (tool === 'server_run_command') {
    const command = (input as { command?: unknown } | null)?.command;
    const rule = typeof command === 'string' ? commandRule(command) : null;
    if (!rule) return null;
    return { key: `${tool}:${rule}`, label: `"${rule}"` };
  }
  const detail = ruleDetail(tool, (input ?? {}) as Record<string, unknown>);
  const label = toolAction(tool) ?? tool;
  if (detail) {
    return { key: `${tool}:${detail}`, label: `${label} (${detail})` };
  }
  return { key: tool, label };
}
