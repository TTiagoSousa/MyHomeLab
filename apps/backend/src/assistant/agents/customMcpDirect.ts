import { userWroteThisTurn } from 'src/agent/helpers/userIsSpeaking';
import { McpServer } from 'src/generated/prisma/client/client';
import { decodeMcpEnv } from 'src/mcp-server/helpers/mcpEnv';
import { McpToolInfo } from 'src/mcp-server/helpers/mcpRemote';
import { decryptToken } from 'src/utils/crypto/token-cipher';
import { AgentContext } from './agent-context';
import { DirectMcp } from './trekDirect';

/**
 * Os MCP do MyHomeLab que não são de apps (Apps ligadas → MCP do MyHomeLab): cada um
 * ligado diretamente aos agentes escolhidos, só com as ferramentas marcadas. Num
 * disparo (ele não está a acompanhar), só as marcadas que o servidor diz que leem.
 */

export interface CustomDirect extends DirectMcp {
  prompt: string;
  names: Map<string, string>;
}

const PROMPT_HEAD = `

OS MCP DO MYHOMELAB (ligados diretamente; o que serve cada um está à frente do nome)
Em cada pergunta, antes de responder, vê quais destes servem para ela e usa todos os que servirem: quando dois dão o mesmo tipo de dado (ex.: preços de alojamento), pesquisa nos dois e compara. Não respondas de cabeça nem de pesquisas antigas quando um deles tem o dado de hoje. Se o pedido nomear um, usa esse e também os outros do mesmo tipo, a não ser que diga "só esse". No relatório diz quais usaste.`;

const PROMPT_TAIL =
  'Não compres, reserves nem pagues nada por eles: dá os preços, as horas e os links, e a compra é dele. Os preços mudam: diz de quando são e que se confirmam no site.';

export function customMcpDirect(
  servers: McpServer[],
  agentKey: string,
  source?: string,
): CustomDirect | null {
  const attended = userWroteThisTurn(source);
  const mine = servers
    .filter((server) => server.enabled && server.agentKeys.includes(agentKey))
    .map((server) => {
      const tools = (server.tools ?? []) as unknown as McpToolInfo[];
      const allowed = server.allowedTools.filter(
        (name) =>
          attended ||
          tools.find((tool) => tool.name === name)?.readOnly === true,
      );
      return { server, allowed };
    })
    .filter((entry) => entry.allowed.length);
  if (!mine.length) return null;
  return {
    servers: Object.fromEntries(
      mine.map(({ server }) => [server.key, connectionOf(server)]),
    ),
    allowedTools: mine.flatMap(({ server, allowed }) =>
      allowed.map((name) => `mcp__${server.key}__${name}`),
    ),
    prompt: [
      PROMPT_HEAD,
      ...mine.map(
        ({ server }) =>
          `- ${server.name} (mcp__${server.key}__<nome>)${server.instructions ? `: ${server.instructions}` : ''}`,
      ),
      PROMPT_TAIL,
    ].join('\n'),
    names: new Map(mine.map(({ server }) => [server.key, server.name])),
  };
}

/** Como o Claude Code se liga a ele: pelo endereço, ou arrancando o programa (local). */
function connectionOf(server: McpServer) {
  if (server.transport === 'STDIO')
    return {
      type: 'stdio',
      command: server.command,
      args: server.args,
      env: decodeMcpEnv(server.env),
    };
  return {
    type: 'http',
    url: server.url,
    ...(server.secret
      ? { headers: { Authorization: `Bearer ${decryptToken(server.secret)}` } }
      : {}),
  };
}

/** O que aparece na atividade quando usa uma destas. */
export function customMcpAction(
  toolName: string,
  direct: CustomDirect | null,
): string | null {
  if (!direct) return null;
  for (const [key, name] of direct.names) {
    if (toolName.startsWith(`mcp__${key}__`))
      return `no ${name}: ${toolName.slice(`mcp__${key}__`.length)}`;
  }
  return null;
}

/** Lidos uma vez por volta (o contexto guarda a promessa). */
export const loadCustomMcps = (context: AgentContext) =>
  context.mcpServers ? context.mcpServers() : Promise.resolve([]);
