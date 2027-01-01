import axios from 'axios';
import { AppIntegrationError } from 'src/integrations/app-integration.error';
import { rpcResult } from 'src/trek/trekMcp.client';

/** Uma ferramenta de um MCP, como fica guardada (e como a página a mostra). */
export interface McpToolInfo {
  name: string;
  description: string;
  readOnly: boolean;
}

export interface RawTool {
  name: string;
  title?: string;
  description?: string;
  annotations?: { readOnlyHint?: boolean; title?: string };
}

export const PROTOCOL_VERSION = '2025-03-26';
const TIMEOUT_MS = 20_000;
const DESCRIPTION_MAX = 300;

/** Uma ferramenta como o servidor a deu → como fica guardada. */
export const toolInfoOf = (tool: RawTool): McpToolInfo => ({
  name: tool.name,
  description: (tool.title ?? tool.description ?? '')
    .split('\n')[0]
    .slice(0, DESCRIPTION_MAX),
  readOnly: Boolean(tool.annotations?.readOnlyHint),
});

/**
 * Lê as ferramentas de um MCP remoto (HTTP, com ou sem sessão): initialize →
 * notifications/initialized → tools/list, com a chave como Bearer se houver.
 */
export async function probeMcp(
  url: string,
  secret: string | null,
): Promise<McpToolInfo[]> {
  let sessionId: string | undefined;
  let nextId = 1;
  const post = async (method: string, params: Record<string, unknown>) => {
    const id = method.startsWith('notifications/') ? undefined : nextId++;
    const response = await axios.post<string>(
      url,
      { jsonrpc: '2.0', ...(id ? { id } : {}), method, params },
      {
        timeout: TIMEOUT_MS,
        responseType: 'text',
        transformResponse: (data: unknown) => data,
        validateStatus: (status) => status < 300,
        headers: {
          Accept: 'application/json, text/event-stream',
          'Content-Type': 'application/json',
          'MCP-Protocol-Version': PROTOCOL_VERSION,
          ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
          ...(sessionId ? { 'Mcp-Session-Id': sessionId } : {}),
        },
      },
    );
    const header = response.headers['mcp-session-id'] as string | undefined;
    if (header) sessionId = header;
    return id ? rpcResult(response.data, id, 'MCP') : null;
  };
  try {
    await post('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: 'MyHomeLab', version: '1' },
    });
    await post('notifications/initialized', {}).catch(() => null);
    const result = (await post('tools/list', {})) as { tools?: RawTool[] };
    return (result.tools ?? []).map(toolInfoOf);
  } catch (error) {
    if (error instanceof AppIntegrationError) throw error;
    const detail = axios.isAxiosError(error)
      ? error.response
        ? error.response.status === 401 || error.response.status === 403
          ? `recusou a ligação (${error.response.status}): falta a chave ou está errada`
          : `respondeu ${error.response.status}`
        : error.message
      : String(error);
    throw new AppIntegrationError(
      'APP_UNREACHABLE',
      `Não foi possível falar com o MCP: ${detail}`,
    );
  }
}
