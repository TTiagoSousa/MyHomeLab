import { userWroteThisTurn } from 'src/agent/helpers/userIsSpeaking';
import { AppAccessLevel } from 'src/generated/prisma/client/client';
import { createStirlingClient } from 'src/stirling/stirling.client';
import { stirlingTarget } from '../tools/stirlingTools';
import { AgentContext } from './agent-context';
import { DirectMcp } from './trekDirect';
import { directAllowedTools, directMcpMode } from './directMcpAccess';

export const STIRLING_SERVER = 'stirling';

/**
 * As ferramentas do MyHomeLab que o MCP substitui (as operações correm pelo MCP, com os
 * nomes e os parâmetros dele). Os ficheiros entram e saem pela ponte (STIRLING_MCP_BRIDGE).
 */
export const STIRLING_PROXY_TOOLS = new Set([
  'stirling_operations',
  'stirling_describe',
  'stirling_run',
]);

/** A ponte dos ficheiros (chat, Paperless, Nextcloud ⇄ fileId): só existe com o MCP. */
export const STIRLING_MCP_BRIDGE = new Set([
  'stirling_file_in',
  'stirling_file_out',
]);

/**
 * O MCP do próprio Stirling-PDF ligado diretamente ao agente que tem as ferramentas do
 * Stirling (só no Claude Code e só quando o servidor tem o MCP ligado — mcp.enabled):
 * chegam como mcp__stirling__<nome>, com a mesma chave de API (mcp.auth.mode=apikey).
 * Substitui as STIRLING_PROXY_TOOLS; os ficheiros entram com stirling_file_in (fileId) e
 * saem com stirling_file_out. O que pode é o
 * que o acesso dele à app deixa: sem acesso, nada; só ler (ou num disparo, sem ele a
 * acompanhar), só as que leem. Null quando não dá.
 */
export async function stirlingDirect(
  agentTools: string[],
  context: AgentContext,
  agentKey: string,
): Promise<DirectMcp | null> {
  if (!agentTools.some((tool) => tool.startsWith('stirling_'))) return null;
  const account = await stirlingTarget(
    context.connectedAccountRepository,
    context.userId,
  );
  if (typeof account === 'string') return null;
  const target = (await context.appAccess()).find(
    (entry) => entry.type === 'APP' && entry.id === account.id,
  );
  const mode = directMcpMode(
    'stirling',
    context.deniedPermissions,
    target?.levels[agentKey] ?? AppAccessLevel.WRITE,
    userWroteThisTurn(context.source),
  );
  if (mode === 'none') return null;
  const client = createStirlingClient(
    account.baseUrl ?? '',
    account.accessToken ?? '',
  );
  const tools = await client.mcpTools();
  if (!tools?.length) return null;
  const allowedTools = directAllowedTools(
    STIRLING_SERVER,
    tools,
    mode,
    (tool) => tool.readOnly,
  );
  if (!allowedTools.length) return null;
  return {
    servers: {
      [STIRLING_SERVER]: {
        type: 'http',
        url: client.mcpUrl(),
        headers: { 'X-API-KEY': account.accessToken ?? '' },
      },
    },
    allowedTools,
  };
}
