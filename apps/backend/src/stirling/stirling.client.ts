import axios from 'axios';
import { AppIntegrationError } from 'src/integrations/app-integration.error';
import { createLanAxios } from 'src/integrations/lanAxios';
import { rpcResult } from 'src/trek/trekMcp.client';

// O Stirling-PDF (as ferramentas de PDF): a API REST em <endereço>/api/v1, com a chave de API
// da conta (Definições da conta → Chave de API) no cabeçalho "X-API-KEY". As operações são
// todas POST multipart (o ficheiro em "fileInput" e os parâmetros como campos); a lista e os
// parâmetros de cada uma vêm do OpenAPI do próprio Stirling (/v1/api-docs). As definições do
// servidor (/api/v1/admin/settings) só respondem a uma chave de administrador. Com o MCP
// ligado no servidor (mcp.enabled), há também <endereço>/mcp com a mesma chave.

/** O repositório das releases (as notas e as issues das atualizações). */
export const STIRLING_REPOSITORY = 'Stirling-Tools/Stirling-PDF';

/** Tira o que se cola a mais: espaços, a barra do fim e um /api colado. */
export const normalizeStirlingUrl = (url: string) =>
  url
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/api(\/v1)?$/i, '');

export interface StirlingStatus {
  status: string;
  version: string;
}

/** Um parâmetro de uma operação, lido do OpenAPI. */
export interface StirlingParameter {
  name: string;
  type: string;
  required: boolean;
  description?: string;
  enum?: string[];
  default?: unknown;
  /** Um ficheiro (ex.: fileInput); `many` = aceita vários. */
  file?: { many: boolean };
}

export interface StirlingOperation {
  /** O caminho sem /api/v1, ex.: "misc/compress-pdf". */
  path: string;
  tag: string;
  summary: string;
  description?: string;
  parameters: StirlingParameter[];
}

export interface StirlingFile {
  name: string;
  data: Buffer;
  contentType: string;
}

/** O que uma operação devolve: um ficheiro (PDF, ZIP, imagem…) ou texto/JSON. */
export type StirlingResult =
  { kind: 'file'; file: StirlingFile } | { kind: 'text'; text: string };

function failure(error: unknown, what: string): AppIntegrationError {
  if (axios.isAxiosError(error)) {
    if (!error.response) {
      return new AppIntegrationError(
        'APP_UNREACHABLE',
        `Não foi possível falar com o Stirling-PDF (${what}): ${error.message}`,
      );
    }
    const status = error.response.status;
    const raw: unknown = error.response.data;
    const body =
      raw instanceof Buffer || raw instanceof ArrayBuffer
        ? Buffer.from(raw as ArrayBuffer).toString('utf8')
        : raw;
    const message =
      typeof body === 'string'
        ? body.slice(0, 300)
        : body && typeof body === 'object'
          ? ((picked) =>
              typeof picked === 'string'
                ? picked
                : JSON.stringify(body).slice(0, 300))(
              (body as Record<string, unknown>).message ??
                (body as Record<string, unknown>).error,
            )
          : '';
    if (status === 401) {
      return new AppIntegrationError(
        'APP_AUTH_FAILED',
        'O Stirling-PDF recusou a chave de API (foi trocada ou o login está desligado). Gera outra em Definições da conta → Chave de API.',
      );
    }
    if (status === 403) {
      return new AppIntegrationError(
        'APP_AUTH_FAILED',
        `O Stirling-PDF não deixou (${what})${message ? `: ${message}` : ''}. As definições do servidor precisam de uma chave de administrador.`,
      );
    }
    return new AppIntegrationError(
      status === 404 ? 'APP_NOT_SUPPORTED' : 'APP_UNREACHABLE',
      `O Stirling-PDF respondeu ${status} em ${what}${message ? `: ${message}` : ''}`,
    );
  }
  return new AppIntegrationError(
    'APP_UNREACHABLE',
    `Não foi possível falar com o Stirling-PDF: ${error instanceof Error ? error.message : String(error)}`,
  );
}

type Schema = {
  type?: string;
  format?: string;
  description?: string;
  enum?: unknown[];
  default?: unknown;
  items?: Schema;
  properties?: Record<string, Schema>;
  required?: string[];
  $ref?: string;
  allOf?: Schema[];
};

interface OpenApi {
  paths?: Record<
    string,
    Record<
      string,
      {
        tags?: string[];
        summary?: string;
        description?: string;
        requestBody?: { content?: Record<string, { schema?: Schema }> };
      }
    >
  >;
  components?: { schemas?: Record<string, Schema> };
}

/** As operações do OpenAPI: os POST multipart de /api/v1 (fora a administração e o login). */
export function operationsOf(spec: OpenApi): StirlingOperation[] {
  const schemas = spec.components?.schemas ?? {};
  const resolve = (schema: Schema | undefined, depth = 0): Schema => {
    if (!schema || depth > 6) return {};
    if (schema.$ref) {
      return resolve(schemas[schema.$ref.split('/').pop() ?? ''], depth + 1);
    }
    if (schema.allOf?.length) {
      const parts = schema.allOf.map((part) => resolve(part, depth + 1));
      return {
        type: 'object',
        properties: parts.reduce<Record<string, Schema>>(
          (all, part) => ({ ...all, ...(part.properties ?? {}) }),
          {},
        ),
        required: parts.flatMap((part) => part.required ?? []),
      };
    }
    return schema;
  };
  const operations: StirlingOperation[] = [];
  for (const [fullPath, methods] of Object.entries(spec.paths ?? {})) {
    const post = methods.post;
    if (!post || !fullPath.startsWith('/api/v1/')) continue;
    const path = fullPath.slice('/api/v1/'.length);
    if (
      /^(admin|auth|user|settings|proprietary|security\/(login|logout))/.test(
        path,
      )
    )
      continue;
    const multipart = post.requestBody?.content?.['multipart/form-data'];
    if (!multipart) continue;
    const schema = resolve(multipart.schema);
    const required = new Set(schema.required ?? []);
    const parameters = Object.entries(schema.properties ?? {}).map(
      ([name, raw]): StirlingParameter => {
        const field = resolve(raw);
        const isFile =
          field.format === 'binary' ||
          (field.type === 'array' && resolve(field.items).format === 'binary');
        return {
          name,
          type: field.type ?? 'string',
          required: required.has(name),
          description: field.description?.slice(0, 300),
          enum: field.enum?.map(String),
          default: field.default,
          ...(isFile ? { file: { many: field.type === 'array' } } : {}),
        };
      },
    );
    operations.push({
      path,
      tag: post.tags?.[0] ?? path.split('/')[0],
      summary: (post.summary ?? path).slice(0, 200),
      description: post.description?.slice(0, 600),
      parameters,
    });
  }
  return operations.sort((a, b) => a.path.localeCompare(b.path));
}

const fileName = (disposition: string | undefined, fallback: string) => {
  const match = disposition?.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
  return match ? decodeURIComponent(match[1]) : fallback;
};

const MCP_PROTOCOL = '2025-03-26';

export function createStirlingClient(baseUrl: string, apiKey: string) {
  const root = normalizeStirlingUrl(baseUrl);
  const http = createLanAxios({
    baseURL: root,
    timeout: 60_000,
    maxBodyLength: Infinity,
    maxContentLength: Infinity,
    headers: { 'X-API-KEY': apiKey },
  });
  const call = async <T>(what: string, run: () => Promise<{ data: T }>) => {
    try {
      return (await run()).data;
    } catch (error) {
      throw failure(error, what);
    }
  };
  // O MCP (HTTP "streamable"): initialize → notifications/initialized e depois os pedidos,
  // com a sessão que o servidor der.
  const mcpSession = async () => {
    let session: string | undefined;
    let nextId = 1;
    const request = async (
      method: string,
      params: Record<string, unknown>,
      timeout = 15_000,
    ) => {
      const id = method.startsWith('notifications/') ? null : nextId++;
      const response = await http.post<string>(
        '/mcp',
        { jsonrpc: '2.0', ...(id === null ? {} : { id }), method, params },
        {
          timeout,
          responseType: 'text',
          transformResponse: (data: unknown) => data,
          headers: {
            Accept: 'application/json, text/event-stream',
            'MCP-Protocol-Version': MCP_PROTOCOL,
            ...(session ? { 'Mcp-Session-Id': session } : {}),
          },
        },
      );
      const header = response.headers['mcp-session-id'] as string | undefined;
      if (header) session = header;
      return id === null ? null : rpcResult(response.data, id, 'Stirling-PDF');
    };
    await request('initialize', {
      protocolVersion: MCP_PROTOCOL,
      capabilities: {},
      clientInfo: { name: 'MyHomeLab', version: '1' },
    });
    await request('notifications/initialized', {}).catch(() => null);
    return request;
  };
  // Uma ferramenta do MCP; o erro dela (isError) vira exceção com o texto.
  const mcpCall = async (name: string, args: Record<string, unknown>) => {
    try {
      const request = await mcpSession();
      const result = (await request(
        'tools/call',
        { name, arguments: args },
        300_000,
      )) as McpCallResult;
      if (result?.isError) {
        throw new AppIntegrationError(
          'APP_UNREACHABLE',
          `O MCP do Stirling-PDF recusou ${name}: ${mcpText(result).slice(0, 300) || 'erro'}`,
        );
      }
      return result;
    } catch (error) {
      if (error instanceof AppIntegrationError) throw error;
      throw failure(error, `MCP ${name}`);
    }
  };
  // Não deita erros: diz porque não dá.
  const mcpProbe = async (): Promise<StirlingMcpProbe> => {
    try {
      const request = await mcpSession();
      const result = (await request('tools/list', {})) as {
        tools?: { name: string; annotations?: { readOnlyHint?: boolean } }[];
      };
      return {
        tools: (result?.tools ?? []).map((tool) => ({
          name: tool.name,
          readOnly: tool.annotations?.readOnlyHint === true,
        })),
      };
    } catch (error) {
      const status = axios.isAxiosError(error) ? error.response?.status : null;
      if (status === 401 || status === 403) {
        return {
          reason: 'auth',
          detail:
            'O MCP está ligado mas não aceita a chave de API (está em OAuth: mcp.auth.mode tem de ser apikey).',
        };
      }
      if (status === 404 || status === 405) {
        return {
          reason: 'off',
          detail: 'O MCP não está ligado neste servidor (mcp.enabled).',
        };
      }
      return {
        reason: 'down',
        detail: `O MCP não respondeu: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  };

  return {
    status: () =>
      call('/api/v1/info/status', () =>
        http.get<StirlingStatus>('/api/v1/info/status'),
      ),
    /** O OpenAPI do Stirling, já como a lista das operações. */
    operations: async () =>
      operationsOf(
        await call('/v1/api-docs', () =>
          http.get<OpenApi>('/v1/api-docs', { timeout: 60_000 }),
        ),
      ),
    /** As operações desligadas no servidor (ENDPOINTS_TO_REMOVE / GROUPS_TO_REMOVE). */
    disabledEndpoints: () =>
      call('/api/v1/settings/get-endpoints-status', () =>
        http.get<Record<string, boolean>>(
          '/api/v1/settings/get-endpoints-status',
        ),
      ),
    /** Corre uma operação: os ficheiros e os campos em multipart. */
    run: async (
      path: string,
      fields: Record<string, unknown>,
      files: { field: string; file: StirlingFile }[],
    ): Promise<StirlingResult> => {
      const form = new FormData();
      for (const { field, file } of files) {
        form.append(
          field,
          new Blob([new Uint8Array(file.data)], { type: file.contentType }),
          file.name,
        );
      }
      for (const [name, value] of Object.entries(fields)) {
        if (value === undefined || value === null) continue;
        const values = Array.isArray(value) ? value : [value];
        for (const item of values) {
          form.append(
            name,
            typeof item === 'object' ? JSON.stringify(item) : String(item),
          );
        }
      }
      try {
        const response = await http.post<ArrayBuffer>(`/api/v1/${path}`, form, {
          responseType: 'arraybuffer',
          timeout: 10 * 60_000,
        });
        const contentType = String(
          response.headers['content-type'] ?? 'application/octet-stream',
        );
        const data = Buffer.from(response.data);
        if (/json|text\//i.test(contentType)) {
          return { kind: 'text', text: data.toString('utf8').slice(0, 20_000) };
        }
        return {
          kind: 'file',
          file: {
            name: fileName(
              response.headers['content-disposition'] as string | undefined,
              'resultado.pdf',
            ),
            data,
            contentType: contentType.split(';')[0],
          },
        };
      } catch (error) {
        throw failure(error, `/api/v1/${path}`);
      }
    },
    /** As definições do servidor (só administrador); os segredos vêm escondidos pelo Stirling. */
    settings: (section?: string) =>
      call('/api/v1/admin/settings', () =>
        http.get<Record<string, unknown>>(
          section
            ? `/api/v1/admin/settings/section/${encodeURIComponent(section)}`
            : '/api/v1/admin/settings',
        ),
      ),
    /** Muda definições com chaves em notação de pontos (valem depois de reiniciar). */
    updateSettings: (settings: Record<string, unknown>) =>
      call('/api/v1/admin/settings', () =>
        http.put<Record<string, unknown>>('/api/v1/admin/settings', {
          settings,
        }),
      ),
    /** As mudanças à espera de um reinício. */
    pendingSettings: () =>
      call('/api/v1/admin/settings/delta', () =>
        http.get<Record<string, unknown>>('/api/v1/admin/settings/delta'),
      ),
    /** Se o MCP está ligado neste servidor (mcp.enabled): a lista das ferramentas dele. */
    mcpTools: async (): Promise<StirlingMcpTool[] | null> => {
      const probe = await mcpProbe();
      return 'tools' in probe && probe.tools.length ? probe.tools : null;
    },
    /** O MCP visto agora: as ferramentas, ou porque não dá (desligado, OAuth, em baixo). */
    mcpProbe: () => mcpProbe(),
    /** Põe um ficheiro no Stirling pelo MCP (stirling_upload): o fileId para as operações. */
    mcpUpload: async (file: StirlingFile) => {
      const result = await mcpCall('stirling_upload', {
        file: file.data.toString('base64'),
        fileName: file.name,
      });
      const fileId = mcpFileId(result);
      if (!fileId) {
        throw new AppIntegrationError(
          'APP_UNREACHABLE',
          `O MCP do Stirling-PDF não devolveu o fileId: ${mcpText(result).slice(0, 200)}`,
        );
      }
      return fileId;
    },
    /** Traz um ficheiro do Stirling pelo MCP (stirling_download), até ao limite inline. */
    mcpDownload: async (fileId: string): Promise<StirlingFile> => {
      const result = await mcpCall('stirling_download', { fileId });
      const file = mcpFile(result, fileId);
      if (!file) {
        throw new AppIntegrationError(
          'APP_UNREACHABLE',
          `O MCP do Stirling-PDF não devolveu o ficheiro ${fileId} (pode passar do limite inline, mcp.maxInlineResponseBytes): ${mcpText(result).slice(0, 200)}`,
        );
      }
      return file;
    },
    /**
     * Liga o MCP no servidor com a chave de API (mcp.enabled e mcp.auth.mode=apikey, que por
     * omissão é OAuth) e reinicia o Stirling para valer. Só com chave de administrador.
     * Devolve false quando o Stirling não se deixa reiniciar pela API (ex.: "development
     * mode"): as definições ficam gravadas e valem quando for reiniciado à mão.
     */
    enableMcp: async (): Promise<boolean> => {
      await call('/api/v1/admin/settings', () =>
        http.put<Record<string, unknown>>('/api/v1/admin/settings', {
          settings: { 'mcp.enabled': true, 'mcp.auth.mode': 'apikey' },
        }),
      );
      try {
        await http.post('/api/v1/admin/settings/restart');
        return true;
      } catch (error) {
        const status = axios.isAxiosError(error)
          ? error.response?.status
          : null;
        if (status === 503 || status === 404 || status === 405) return false;
        throw failure(error, '/api/v1/admin/settings/restart');
      }
    },
    mcpUrl: () => `${root}/mcp`,
  };
}

export type StirlingClient = ReturnType<typeof createStirlingClient>;

/** Uma ferramenta do MCP do Stirling. */
export interface StirlingMcpTool {
  name: string;
  readOnly: boolean;
}

interface McpContent {
  type: string;
  text?: string;
  data?: string;
  mimeType?: string;
  resource?: { uri?: string; mimeType?: string; blob?: string; text?: string };
}

interface McpCallResult {
  content?: McpContent[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

const mcpText = (result: McpCallResult | null) =>
  (result?.content ?? [])
    .map((item) => item.text ?? item.resource?.text ?? '')
    .filter(Boolean)
    .join('\n');

/** Os objetos JSON que vêm na resposta (structuredContent e o texto que for JSON). */
function mcpObjects(result: McpCallResult | null): Record<string, unknown>[] {
  const objects: Record<string, unknown>[] = [];
  if (result?.structuredContent) objects.push(result.structuredContent);
  for (const item of result?.content ?? []) {
    const text = item.text ?? item.resource?.text;
    if (!text?.trim().startsWith('{')) continue;
    try {
      objects.push(JSON.parse(text) as Record<string, unknown>);
    } catch {
      // texto que só parece JSON
    }
  }
  return objects;
}

const FILE_ID_KEYS = ['fileId', 'file_id', 'id'];

/** O fileId de uma resposta do MCP (campo, ou o stirling://file/<id>). */
export function mcpFileId(result: McpCallResult | null): string | null {
  for (const object of mcpObjects(result)) {
    for (const key of FILE_ID_KEYS) {
      const value = object[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
  }
  const uri = [
    ...(result?.content ?? []).map((item) => item.resource?.uri ?? ''),
    mcpText(result),
  ].join('\n');
  return (
    /stirling:\/\/file\/([\w.-]+)/.exec(uri)?.[1] ??
    /"?file_?id"?\s*[:=]\s*"?([\w.-]+)/i.exec(uri)?.[1] ??
    null
  );
}

const BASE64_KEYS = ['base64', 'data', 'content', 'file', 'blob'];
const NAME_KEYS = ['fileName', 'filename', 'name'];

/** O ficheiro de uma resposta do MCP: um resource com blob, uma imagem, ou base64 num JSON. */
export function mcpFile(
  result: McpCallResult | null,
  fileId: string,
): StirlingFile | null {
  const objects = mcpObjects(result);
  const named = objects
    .flatMap((object) => NAME_KEYS.map((key) => object[key]))
    .find((value): value is string => typeof value === 'string' && !!value);
  const typed = objects
    .map((object) => object.mimeType ?? object.contentType)
    .find((value): value is string => typeof value === 'string');
  const name = (fallbackType?: string) =>
    named ??
    `${fileId}${(fallbackType ?? typed) === 'application/pdf' || !(fallbackType ?? typed) ? '.pdf' : ''}`;
  for (const item of result?.content ?? []) {
    const blob =
      item.resource?.blob ?? (item.type === 'image' ? item.data : undefined);
    if (blob) {
      const contentType =
        item.resource?.mimeType ?? item.mimeType ?? typed ?? 'application/pdf';
      return {
        name: name(contentType),
        data: Buffer.from(blob, 'base64'),
        contentType,
      };
    }
  }
  for (const object of objects) {
    for (const key of BASE64_KEYS) {
      const value = object[key];
      if (
        typeof value === 'string' &&
        value.length > 32 &&
        /^[A-Za-z0-9+/=\s]+$/.test(value)
      ) {
        const contentType = typed ?? 'application/pdf';
        return {
          name: name(contentType),
          data: Buffer.from(value, 'base64'),
          contentType,
        };
      }
    }
  }
  return null;
}

/** O MCP do Stirling: as ferramentas, ou o porquê de não dar. */
export type StirlingMcpProbe =
  | { tools: StirlingMcpTool[] }
  | { reason: 'off' | 'auth' | 'down'; detail: string };

/** A versão instalada, para as atualizações ("v3.3.0"). */
export async function stirlingVersion(baseUrl: string, apiKey: string) {
  const { version } = await createStirlingClient(baseUrl, apiKey).status();
  if (!version) throw new Error('O Stirling-PDF não disse a versão.');
  return `v${version.replace(/^v/, '')}`;
}
