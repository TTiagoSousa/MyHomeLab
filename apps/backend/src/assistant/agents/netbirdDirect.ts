import { userWroteThisTurn } from 'src/agent/helpers/userIsSpeaking';
import { AppAccessLevel } from 'src/generated/prisma/client/client';
import {
  createNetbirdClient,
  NetbirdMcpTool,
} from 'src/netbird/netbird.client';
import { netbirdTarget } from '../toolsets/netbird-tools';
import { AgentContext } from './agent-context';
import { DirectMcp } from './trekDirect';
import { directAllowedTools, directMcpMode } from './directMcpAccess';

export const NETBIRD_SERVER = 'netbird';

/** Sem a marca do servidor, lê quem só lista ou mostra. */
const readsOnly = (tool: NetbirdMcpTool) =>
  tool.annotations?.readOnlyHint ?? /^(list|get)_/.test(tool.name);

/**
 * O MCP do próprio NetBird (POST <endereço>/api/mcp, Streamable HTTP) ligado diretamente ao
 * agente que tem as ferramentas dele (só no Claude Code): chegam como mcp__netbird__<nome>,
 * com o mesmo token pessoal (o que o MCP pode é o que o utilizador do token pode). Tem de
 * estar ligado no management (NB_MCP_ENABLED=true). Só as que leem, e só com acesso à app:
 * mudar o NetBird passa sempre pelas netbird_*, com o cartão do chat (uma política ou uma rota
 * errada corta o acesso). Null quando não dá (sem NetBird, MCP desligado, em baixo): ficam
 * as netbird_* do MyHomeLab, que servem em qualquer motor.
 */
export async function netbirdDirect(
  agentTools: string[],
  context: AgentContext,
  agentKey: string,
): Promise<DirectMcp | null> {
  if (!agentTools.some((tool) => tool.startsWith('netbird_'))) return null;
  const account = await netbirdTarget(context);
  if (typeof account === 'string') return null;
  const target = (await context.appAccess()).find(
    (entry) => entry.type === 'APP' && entry.id === account.id,
  );
  const mode = directMcpMode(
    'netbird',
    context.deniedPermissions,
    target?.levels[agentKey] ?? AppAccessLevel.WRITE,
    userWroteThisTurn(context.source),
  );
  if (mode === 'none') return null;
  const client = createNetbirdClient(
    account.baseUrl ?? '',
    account.accessToken ?? '',
  );
  const tools = await client.mcpTools();
  if (!tools?.length) return null;
  const allowedTools = directAllowedTools(
    NETBIRD_SERVER,
    tools,
    'read',
    readsOnly,
  );
  if (!allowedTools.length) return null;
  return {
    servers: {
      [NETBIRD_SERVER]: {
        type: 'http',
        url: client.mcpUrl(),
        headers: { Authorization: `Bearer ${account.accessToken ?? ''}` },
      },
    },
    allowedTools,
  };
}
