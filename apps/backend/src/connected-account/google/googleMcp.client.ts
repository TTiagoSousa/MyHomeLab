import { ConnectionProvider } from 'src/generated/prisma/client/client';
import { GOOGLE_TIMEOUT_MS } from './google-oauth.client';

const PROTOCOL_VERSION = '2026-07-28';

/** Um MCP oficial da Google (o do Gmail, o do Drive, o do Sheets, o do Docs). */
export interface GoogleMcpServer {
  /** O prefixo da ligação no agente (gmail_<conta>, sheets_<conta>…). */
  key: string;
  /** O nome nas mensagens ("O MCP do Google Sheets …"). */
  name: string;
  /**
   * A versão "self" é a dos clientes sem formulários de aprovação (os agentes correm sem
   * ele a acompanhar): tira as ferramentas que pedem sempre aprovação. O que fica de fora
   * continua pelas ferramentas do MyHomeLab, com o "sim" dele.
   */
  url: string;
  /**
   * A permissão sem a qual este MCP não serve: um consentimento antigo (só com o Drive)
   * não liga o Sheets nem o Docs até ele carregar outra vez em Ligar MCP.
   */
  scope: string;
  /** As ferramentas que só leem (num disparo, ou com acesso só de leitura, só estas). */
  readTools: string[];
  /**
   * As que mudam e podem ir pelo MCP quando ele está a falar e pode escrever. Nunca
   * enviar, reencaminhar, responder, lixo ou apagar (passam pelo MyHomeLab, com o
   * cartão). Vazia: o MCP só lê, e mudar fica pelas ferramentas do MyHomeLab.
   */
  writeTools: string[];
}

/** Uma app Google com MCP oficial: um consentimento só, um ou mais MCP. */
export interface GoogleMcpApp {
  /** O nome nas mensagens. */
  name: string;
  /** O consentimento com o cliente de agente (mais o email, para confirmar a conta). */
  scopes: string[];
  servers: GoogleMcpServer[];
}

const USERINFO_EMAIL = 'https://www.googleapis.com/auth/userinfo.email';
const GMAIL_MODIFY = 'https://www.googleapis.com/auth/gmail.modify';
const DRIVE_READONLY = 'https://www.googleapis.com/auth/drive.readonly';
const DRIVE_FILE = 'https://www.googleapis.com/auth/drive.file';
const SPREADSHEETS = 'https://www.googleapis.com/auth/spreadsheets';
const DOCUMENTS = 'https://www.googleapis.com/auth/documents';

export const GOOGLE_MCP_APPS: Partial<
  Record<ConnectionProvider, GoogleMcpApp>
> = {
  [ConnectionProvider.GMAIL]: {
    name: 'Gmail',
    // Ler e mexer (etiquetas, arquivar, rascunhos); enviar fica pelo MyHomeLab.
    scopes: [GMAIL_MODIFY, USERINFO_EMAIL],
    servers: [
      {
        key: 'gmail',
        name: 'Gmail',
        url: 'https://gmailmcp.googleapis.com/mcp/v1self',
        scope: GMAIL_MODIFY,
        readTools: [
          'search_threads',
          'get_message',
          'get_thread',
          'get_draft',
          'list_drafts',
          'list_labels',
          'list_filters',
        ],
        // Os rascunhos ficam pelo draft_email: é ele que põe o cartão de enviar no chat.
        writeTools: [
          'create_label',
          'update_label',
          'label_message',
          'label_thread',
          'unlabel_message',
          'unlabel_thread',
          'update_message_labels',
        ],
      },
    ],
  },
  // O Drive liga, no mesmo consentimento, os MCP do Drive, do Sheets e do Docs: os ficheiros,
  // e o conteúdo das folhas e dos documentos (tabelas, formatos, larguras, separadores, texto).
  [ConnectionProvider.GOOGLE_DRIVE]: {
    name: 'Google Drive',
    scopes: [
      DRIVE_READONLY,
      DRIVE_FILE,
      SPREADSHEETS,
      DOCUMENTS,
      USERINFO_EMAIL,
    ],
    servers: [
      {
        key: 'drive',
        name: 'Google Drive',
        url: 'https://drivemcp.googleapis.com/mcp/v1self',
        scope: DRIVE_READONLY,
        readTools: [
          'search_files',
          'read_file_content',
          'download_file_content',
          'get_file_metadata',
          'get_file_permissions',
          'list_recent_files',
          'list_file_revisions',
          'get_shared_drive_metadata',
        ],
        // Mudar ficheiros só nos ligados a um projeto: a regra vive nas drive_* do
        // MyHomeLab e o MCP não a respeita, por isso aqui só se lê.
        writeTools: [],
      },
      {
        key: 'sheets',
        name: 'Google Sheets',
        url: 'https://sheetsmcp.googleapis.com/mcp/v1self',
        scope: SPREADSHEETS,
        readTools: ['get_values', 'get_spreadsheet'],
        writeTools: [],
      },
      {
        key: 'docs',
        name: 'Google Docs',
        url: 'https://docsmcp.googleapis.com/mcp/v1self',
        scope: DOCUMENTS,
        readTools: ['read_doc'],
        writeTools: [],
      },
    ],
  },
};

/** Os MCP desta app que o consentimento guardado deixa usar. */
export const grantedServers = (app: GoogleMcpApp, scopes: string[]) =>
  app.servers.filter((server) => scopes.includes(server.scope));

export const googleMcpApp = (provider: ConnectionProvider) =>
  GOOGLE_MCP_APPS[provider] ?? null;

interface JsonRpcReply {
  result?: { tools?: { name: string }[] };
  error?: { code?: number; message?: string };
}

/** A resposta vem em JSON ou em text/event-stream (a última linha data: com o resultado). */
function parseReply(text: string, app: GoogleMcpServer): JsonRpcReply {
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
  throw new Error(`O MCP do ${app.name} respondeu sem resultado.`);
}

/** As ferramentas que o MCP mostra com este token (falha se o recusar). */
export async function googleMcpTools(
  app: GoogleMcpServer,
  accessToken: string,
): Promise<string[]> {
  const response = await fetch(app.url, {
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
      `O MCP do ${app.name} respondeu ${response.status}${text ? `: ${text.slice(0, 200)}` : ''}`,
    );
  }
  const reply = parseReply(text, app);
  if (reply.error) {
    throw new Error(
      `O MCP do ${app.name} recusou: ${reply.error.message ?? reply.error.code ?? 'erro'}`,
    );
  }
  return (reply.result?.tools ?? []).map((tool) => tool.name);
}
