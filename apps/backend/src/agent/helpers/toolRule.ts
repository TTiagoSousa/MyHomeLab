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
]);

/** Encadeamentos, redireções e substituições: um comando assim pede sempre. */
const COMPOUND = /[;&|<>`\r\n]|\$\(/;

/** O programa de um comando, sem sudo, variáveis à frente nem o "pct exec <id> --". */
export function commandProgram(command: string): string | null {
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
  const program = tokens[index].split('/').pop() ?? '';
  return /^[A-Za-z0-9._+-]+$/.test(program) ? program : null;
}

/**
 * A regra do "Sim, e não perguntes mais isto" de uma chamada: um comando no servidor
 * vale pelo programa (como o "Bash(apt-get:*)" do Claude Code); o resto pela
 * ferramenta. Null quando não pode haver regra (o que pede sempre, comandos compostos).
 */
export function toolRuleFor(tool: string, input: unknown): ToolRule | null {
  if (ALWAYS_ASK.has(tool)) return null;
  if (tool === 'server_run_command') {
    const command = (input as { command?: unknown } | null)?.command;
    const program =
      typeof command === 'string' ? commandProgram(command) : null;
    if (
      !program ||
      ['rm', 'dd', 'mkfs', 'shutdown', 'reboot'].includes(program)
    ) {
      return null;
    }
    return { key: `${tool}:${program}`, label: `"${program}"` };
  }
  return { key: tool, label: toolAction(tool) ?? tool };
}
