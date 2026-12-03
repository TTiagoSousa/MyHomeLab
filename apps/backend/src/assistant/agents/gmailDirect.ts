import { userWroteThisTurn } from 'src/agent/helpers/userIsSpeaking';
import {
  AppAccessLevel,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import {
  GMAIL_MCP_READ_TOOLS,
  GMAIL_MCP_URL,
} from 'src/connected-account/google/gmailMcp.client';
import { gmailMcpAccessToken } from 'src/connected-account/helpers/gmailMcp';
import { AgentContext } from './agent-context';
import { DirectMcp } from './trekDirect';

export const GMAIL_SERVER = 'gmail';

/**
 * As ferramentas de email do MyHomeLab que o MCP oficial também faz (pesquisa do Gmail,
 * conversas, rascunhos, etiquetas): com uma delas, o agente recebe o MCP. Ficam as duas:
 * o MCP primeiro e estas de reserva — a Google esconde no MCP sem aprovação o que a
 * política dela pede para aprovar (ex.: emails de fora), e aí estas leem pela API.
 */
export const GMAIL_MCP_REPLACES = new Set([
  'search_emails',
  'read_email',
  'draft_email',
  'modify_email',
]);

/**
 * O MCP oficial do Gmail ligado diretamente ao agente que tem as ferramentas de email,
 * quando a conta Gmail que ele pode usar tem o MCP ligado (Apps → Gmail → Conta). Só com
 * uma conta: com várias, ficam as ferramentas do MyHomeLab, que escolhem a conta. Só ler
 * quando o acesso dele é de leitura ou num disparo (sem ele a acompanhar). Null quando
 * não dá: ficam as ferramentas do MyHomeLab.
 */
export async function gmailDirect(
  agentTools: string[],
  context: AgentContext,
  agentKey: string,
): Promise<(DirectMcp & { email: string }) | null> {
  if (!agentTools.some((tool) => GMAIL_MCP_REPLACES.has(tool))) return null;
  const access = await context.appAccess();
  const levelOf = (id: string) =>
    access.find((entry) => entry.type === 'APP' && entry.id === id)?.levels[
      agentKey
    ] ?? AppAccessLevel.WRITE;
  const accounts = (
    await context.connectedAccountRepository.findAllActiveByUser(context.userId)
  ).filter(
    (account) =>
      account.provider === ConnectionProvider.GMAIL &&
      levelOf(account.id) !== AppAccessLevel.NONE,
  );
  if (accounts.length !== 1) return null;
  const [account] = accounts;
  const mcp = await context.connectedAccountRepository.findMcp(account.id);
  if (!mcp || mcp.lastError) return null;
  try {
    const token = await gmailMcpAccessToken(mcp.refreshToken);
    const readOnly =
      levelOf(account.id) === AppAccessLevel.READ ||
      !userWroteThisTurn(context.source);
    return {
      email: account.emailAddress ?? 'Gmail',
      servers: {
        [GMAIL_SERVER]: {
          type: 'http',
          url: GMAIL_MCP_URL,
          headers: { Authorization: `Bearer ${token}` },
        },
      },
      allowedTools: readOnly
        ? GMAIL_MCP_READ_TOOLS.map((tool) => `mcp__${GMAIL_SERVER}__${tool}`)
        : [`mcp__${GMAIL_SERVER}__*`],
    };
  } catch {
    return null;
  }
}
