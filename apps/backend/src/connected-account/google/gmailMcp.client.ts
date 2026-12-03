import { GOOGLE_TIMEOUT_MS } from './google-oauth.client';

/**
 * O MCP oficial do Gmail (Streamable HTTP, sem sessão). A versão "self" é a dos clientes
 * sem formulários de aprovação (os agentes correm sem ele a acompanhar): tira as
 * ferramentas que pedem sempre aprovação (enviar, responder, reencaminhar, etiquetas
 * sensíveis). Enviar continua pelas ferramentas do MyHomeLab, com o "sim" dele.
 */
export const GMAIL_MCP_URL = 'https://gmailmcp.googleapis.com/mcp/v1self';
const PROTOCOL_VERSION = '2026-07-28';

/** As ferramentas que só leem (num disparo, ou com acesso só de leitura, só estas). */
export const GMAIL_MCP_READ_TOOLS = [
  'search_threads',
  'get_message',
  'get_thread',
  'get_draft',
  'list_drafts',
  'list_labels',
  'list_filters',
];

interface JsonRpcReply {
  result?: { tools?: { name: string }[] };
  error?: { code?: number; message?: string };
}

/** A resposta vem em JSON ou em text/event-stream (a última linha data: com o resultado). */
function parseReply(text: string): JsonRpcReply {
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) return JSON.parse(trimmed) as JsonRpcReply;
  const data = trimmed
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trim())
    .filter(Boolean);
  for (const line of data.reverse()) {
    const reply = JSON.parse(line) as JsonRpcReply;
    if (reply.result || reply.error) return reply;
  }
  throw new Error('O MCP do Gmail respondeu sem resultado.');
}

/** As ferramentas que o MCP do Gmail mostra com este token (falha se o recusar). */
export async function gmailMcpTools(accessToken: string): Promise<string[]> {
  const response = await fetch(GMAIL_MCP_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': PROTOCOL_VERSION,
      // O protocolo sem sessão pede o método também no cabeçalho (igual ao do corpo).
      'Mcp-Method': 'tools/list',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/list',
      params: {
        _meta: {
          'io.modelcontextprotocol/protocolVersion': PROTOCOL_VERSION,
          'io.modelcontextprotocol/clientInfo': {
            name: 'MyHomeLab',
            version: '1',
          },
          'io.modelcontextprotocol/clientCapabilities': {},
        },
      },
    }),
    signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(
      `O MCP do Gmail respondeu ${response.status}${text ? `: ${text.slice(0, 200)}` : ''}`,
    );
  }
  const reply = parseReply(text);
  if (reply.error) {
    throw new Error(
      `O MCP do Gmail recusou: ${reply.error.message ?? reply.error.code ?? 'erro'}`,
    );
  }
  return (reply.result?.tools ?? []).map((tool) => tool.name);
}
