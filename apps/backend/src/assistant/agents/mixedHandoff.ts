import type { AgentTool } from '../claude-agent.client';
import type { trekDirect } from './trekDirect';
import type { openGymDirect } from './openGymDirect';
import type { stirlingDirect } from './stirlingDirect';
import type { giteaMirrorDirect } from './giteaMirrorDirect';
import type { coolifyDirect } from './coolifyDirect';
import type { netbirdDirect } from './netbirdDirect';
import type { googleMcpDirect } from './googleMcpDirect';
import type { googleCloudDirect } from './googleCloudDirect';
import type { CustomDirect } from './customMcpDirect';

/** Os MCP ligados diretamente a um agente nesta corrida (null = não há ou não se usam). */
export interface Directs {
  trek: Awaited<ReturnType<typeof trekDirect>>;
  openGym: Awaited<ReturnType<typeof openGymDirect>>;
  stirling: Awaited<ReturnType<typeof stirlingDirect>>;
  giteaMirror: Awaited<ReturnType<typeof giteaMirrorDirect>>;
  coolify: Awaited<ReturnType<typeof coolifyDirect>>;
  netbird: Awaited<ReturnType<typeof netbirdDirect>>;
  google: Awaited<ReturnType<typeof googleMcpDirect>>;
  googleCloud: Awaited<ReturnType<typeof googleCloudDirect>>;
  custom: CustomDirect | null;
}

export const NO_DIRECT: Directs = {
  trek: null,
  openGym: null,
  stirling: null,
  giteaMirror: null,
  coolify: null,
  netbird: null,
  google: null,
  googleCloud: null,
  custom: null,
};

/** O nome da ferramenta com que um agente na API passa o pedido ao Claude Code. */
export const HANDOFF_TOOL = 'claude_code_handoff';
export const HANDOFF_ACTION = 'a passar o pedido ao Claude Code';

export interface HandoffRequest {
  mcp: string;
  reason: string;
}

const GOOGLE_NAMES: Record<string, string> = {
  gmail: 'Gmail',
  drive: 'Google Drive',
  sheets: 'Google Sheets',
  docs: 'Google Docs',
};

/** Os nomes dos MCP que há (para o agente saber o que ganha ao passar ao Claude Code). */
export function directNames(directs: Directs): string[] {
  return [
    directs.trek ? 'TREK' : null,
    directs.openGym ? 'openGym' : null,
    directs.stirling ? 'Stirling-PDF' : null,
    directs.giteaMirror ? 'Gitea Mirror' : null,
    directs.coolify ? 'Coolify' : null,
    directs.netbird ? 'NetBird' : null,
    ...(directs.google?.accounts ?? []).map(
      (account) =>
        `${GOOGLE_NAMES[account.key] ?? account.key} (${account.email})`,
    ),
    ...(directs.googleCloud?.entries ?? []).map(
      (entry) => `Google Cloud ${entry.name} (${entry.project})`,
    ),
    ...(directs.custom ? [...directs.custom.names.values()] : []),
  ].filter((name): name is string => Boolean(name));
}

/**
 * Modo Misto: a ferramenta com que um agente que corre na API passa o pedido ao Claude
 * Code, onde os MCP estão ligados. Não corre nada: marca o pedido, e a corrida na API
 * acaba no fim dessa volta (stopAfterTools).
 */
export function handoffTool(
  names: string[],
  asked: HandoffRequest[],
): AgentTool {
  return {
    name: HANDOFF_TOOL,
    description:
      `Passa este pedido ao Claude Code, onde estão ligados estes MCP: ${names.join(', ')}. ` +
      'Usa-a só quando o pedido precisa de um deles e as tuas ferramentas não chegam, e logo no início, antes de mudares o que quer que seja. ' +
      'O Claude Code faz o pedido inteiro e a resposta dele é a final: depois de a chamares não continues.',
    inputSchema: {
      type: 'object',
      properties: {
        mcp: { type: 'string', description: 'O MCP de que precisas.' },
        reason: {
          type: 'string',
          description:
            'Numa frase, porque é que as tuas ferramentas não chegam.',
        },
      },
      required: ['mcp', 'reason'],
    },
    handler: (input: { mcp?: string; reason?: string }) => {
      asked.push({ mcp: input.mcp ?? '', reason: input.reason ?? '' });
      return Promise.resolve(
        'Passado ao Claude Code: ele faz o pedido. Não continues.',
      );
    },
  };
}

/** A nota para o agente na API: o que há no Claude Code e quando lá passar. */
export function handoffNote(names: string[]): string {
  return `

OS MCP NO CLAUDE CODE: estás a correr na API, onde os MCP ligados diretamente não chegam (${names.join(', ')}). Se o pedido precisar de um deles e as tuas ferramentas não chegarem, chama ${HANDOFF_TOOL} logo no início: o Claude Code faz o pedido com eles. Se as tuas ferramentas chegam, faz tu.`;
}

/** A nota para o Claude Code que recebe o pedido: de onde veio e o que já se fez. */
export function handoffContinuation(
  request: HandoffRequest,
  done: string[],
): string {
  return `

PASSADO DA API: este pedido começou na API e passou para ti porque precisa do MCP ${request.mcp}${request.reason ? ` (${request.reason})` : ''}. Faz o pedido inteiro.${done.length ? ` Já feito antes de passar (não repitas o que mudou coisas): ${done.join('; ')}.` : ''}`;
}
