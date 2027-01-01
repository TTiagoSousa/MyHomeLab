import { createSign } from 'crypto';

/** O que interessa do JSON da conta de serviço (IAM → Contas de serviço → Chaves). */
export interface ServiceAccountKey {
  client_email: string;
  private_key: string;
  private_key_id?: string;
  project_id: string;
  token_uri: string;
}

/** Um MCP remoto oficial do Google Cloud (docs.cloud.google.com/mcp/supported-products). */
export interface GoogleCloudMcp {
  /** O prefixo da ligação no agente (mcp__gcp_<key>__<ferramenta>). */
  key: string;
  name: string;
  url: string;
  /** A API que tem de estar ativa no projeto (gcloud services enable …). */
  service: string;
}

export const TIMEOUT_MS = 20_000;
const PROTOCOL_VERSION = '2026-07-28';
const SCOPE = 'https://www.googleapis.com/auth/cloud-platform';
const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';

export const GOOGLE_CLOUD_MCPS: GoogleCloudMcp[] = [
  {
    key: 'cloudcli',
    name: 'Google Cloud CLI (gcloud)',
    url: 'https://cloudcli.googleapis.com/mcp',
    service: 'cloudcli.googleapis.com',
  },
  {
    key: 'resources',
    name: 'Resource Manager',
    url: 'https://cloudresourcemanager.googleapis.com/mcp',
    service: 'cloudresourcemanager.googleapis.com',
  },
  {
    key: 'run',
    name: 'Cloud Run',
    url: 'https://run.googleapis.com/mcp',
    service: 'run.googleapis.com',
  },
  {
    key: 'compute',
    name: 'Compute Engine',
    url: 'https://compute.googleapis.com/mcp',
    service: 'compute.googleapis.com',
  },
  {
    key: 'gke',
    name: 'GKE',
    url: 'https://container.googleapis.com/mcp',
    service: 'container.googleapis.com',
  },
  {
    key: 'storage',
    name: 'Cloud Storage',
    url: 'https://storage.googleapis.com/storage/mcp',
    service: 'storage.googleapis.com',
  },
  {
    key: 'sql',
    name: 'Cloud SQL',
    url: 'https://sqladmin.googleapis.com/mcp',
    service: 'sqladmin.googleapis.com',
  },
  {
    key: 'bigquery',
    name: 'BigQuery',
    url: 'https://bigquery.googleapis.com/mcp',
    service: 'bigquery.googleapis.com',
  },
  {
    key: 'firestore',
    name: 'Firestore',
    url: 'https://firestore.googleapis.com/mcp',
    service: 'firestore.googleapis.com',
  },
  {
    key: 'pubsub',
    name: 'Pub/Sub',
    url: 'https://pubsub.googleapis.com/mcp',
    service: 'pubsub.googleapis.com',
  },
  {
    key: 'logging',
    name: 'Cloud Logging',
    url: 'https://logging.googleapis.com/mcp',
    service: 'logging.googleapis.com',
  },
  {
    key: 'monitoring',
    name: 'Cloud Monitoring',
    url: 'https://monitoring.googleapis.com/mcp',
    service: 'monitoring.googleapis.com',
  },
  {
    key: 'billing',
    name: 'Cloud Billing',
    url: 'https://cloudbilling.googleapis.com/mcp',
    service: 'cloudbilling.googleapis.com',
  },
  {
    key: 'iam',
    name: 'IAM',
    url: 'https://iam.googleapis.com/mcp',
    service: 'iam.googleapis.com',
  },
];

/** Os que ficam ligados numa conta nova: o gcloud, o projeto, o Run, as VMs, os registos e as métricas. */
export const DEFAULT_GOOGLE_CLOUD_MCPS = [
  'cloudcli',
  'resources',
  'run',
  'compute',
  'logging',
  'monitoring',
];

export const googleCloudMcpOf = (key: string) =>
  GOOGLE_CLOUD_MCPS.find((mcp) => mcp.key === key) ?? null;

/** Só os que existem, sem repetir, pela ordem do catálogo. */
export const knownGoogleCloudMcps = (keys: string[]) =>
  GOOGLE_CLOUD_MCPS.filter((mcp) => keys.includes(mcp.key)).map(
    (mcp) => mcp.key,
  );

/** Lê o JSON da conta de serviço; erro em português se não for uma chave de conta de serviço. */
export function parseServiceAccount(text: string): ServiceAccountKey {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error('Isto não é JSON: cola o ficheiro da chave inteiro.');
  }
  const field = (name: string) =>
    typeof raw[name] === 'string' ? raw[name] : '';
  if (
    field('type') !== 'service_account' ||
    !field('client_email') ||
    !field('private_key').includes('PRIVATE KEY') ||
    !field('project_id')
  ) {
    throw new Error(
      'Não é a chave de uma conta de serviço (falta type "service_account", client_email, private_key ou project_id).',
    );
  }
  return {
    client_email: field('client_email'),
    private_key: field('private_key'),
    private_key_id: field('private_key_id') || undefined,
    project_id: field('project_id'),
    token_uri: field('token_uri') || DEFAULT_TOKEN_URI,
  };
}

const base64url = (value: string | Buffer) =>
  Buffer.from(value).toString('base64url');

const tokens = new Map<string, { token: string; expiresAt: number }>();

/**
 * Um token de acesso (1 hora) da conta de serviço: um JWT assinado com a chave dela trocado
 * no token_uri (fluxo jwt-bearer). Guarda-se até faltarem 5 minutos.
 */
export async function googleCloudToken(
  key: ServiceAccountKey,
): Promise<string> {
  const cacheKey = `${key.client_email}|${key.private_key_id ?? key.private_key.slice(-40)}`;
  const cached = tokens.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() + 5 * 60_000) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(
    JSON.stringify({
      alg: 'RS256',
      typ: 'JWT',
      ...(key.private_key_id ? { kid: key.private_key_id } : {}),
    }),
  );
  const claims = base64url(
    JSON.stringify({
      iss: key.client_email,
      scope: SCOPE,
      aud: key.token_uri,
      iat: now,
      exp: now + 3600,
    }),
  );
  let signature: string;
  try {
    signature = base64url(
      createSign('RSA-SHA256')
        .update(`${header}.${claims}`)
        .sign(key.private_key),
    );
  } catch {
    throw new Error('A chave privada da conta de serviço não é válida.');
  }
  const response = await fetch(key.token_uri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claims}.${signature}`,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!response.ok || !body.access_token) {
    throw new Error(
      `A Google recusou a conta de serviço: ${body.error_description ?? body.error ?? response.status}`,
    );
  }
  tokens.set(cacheKey, {
    token: body.access_token,
    expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000,
  });
  return body.access_token;
}

/** Os cabeçalhos de um pedido à Google em nome do projeto (a quota e a faturação vão para ele). */
export const googleCloudHeaders = (token: string, projectId: string) => ({
  Authorization: `Bearer ${token}`,
  'x-goog-user-project': projectId,
});

/** O projeto (Resource Manager v3): o nome, o estado e onde está (organizations/… ou folders/…). Precisa de resourcemanager.projects.get. */
export async function googleCloudProject(
  token: string,
  projectId: string,
): Promise<{
  projectId: string;
  displayName: string | null;
  state: string | null;
  parent: string | null;
}> {
  const response = await fetch(
    `https://cloudresourcemanager.googleapis.com/v3/projects/${encodeURIComponent(projectId)}`,
    {
      headers: googleCloudHeaders(token, projectId),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    },
  );
  const body = (await response.json().catch(() => ({}))) as {
    projectId?: string;
    displayName?: string;
    state?: string;
    parent?: string;
    error?: { message?: string };
  };
  if (!response.ok) {
    throw new Error(
      `O projeto ${projectId} não abriu (${response.status}${body.error?.message ? `: ${body.error.message}` : ''}).`,
    );
  }
  return {
    projectId: body.projectId ?? projectId,
    displayName: body.displayName ?? null,
    state: body.state ?? null,
    parent: body.parent ?? null,
  };
}

/** Uma ferramenta de um MCP do Google Cloud: o nome e se o servidor diz que só lê. */
export interface GoogleCloudTool {
  name: string;
  readOnly: boolean;
}

interface JsonRpcReply {
  result?: {
    tools?: { name: string; annotations?: { readOnlyHint?: boolean } }[];
  };
  error?: { code?: number; message?: string };
}

/** A resposta vem em JSON ou em text/event-stream (a última linha data: com o resultado). */
function parseReply(text: string): JsonRpcReply {
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) return JSON.parse(trimmed) as JsonRpcReply;
  const lines = trimmed
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trim())
    .filter(Boolean)
    .reverse();
  for (const line of lines) {
    const reply = JSON.parse(line) as JsonRpcReply;
    if (reply.result || reply.error) return reply;
  }
  throw new Error('respondeu sem resultado');
}

/**
 * As ferramentas de um MCP do Google Cloud (protocolo sem sessão, 2026-07-28: o método
 * também no cabeçalho, a versão e o cliente no _meta). Falha se a API não estiver ativa
 * no projeto ou a conta não tiver o papel MCP Tool User.
 */
export async function googleCloudMcpTools(
  mcp: GoogleCloudMcp,
  token: string,
  projectId: string,
): Promise<GoogleCloudTool[]> {
  const response = await fetch(mcp.url, {
    method: 'POST',
    headers: {
      ...googleCloudHeaders(token, projectId),
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': PROTOCOL_VERSION,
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
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(
      `${mcp.name} respondeu ${response.status}${text ? `: ${text.slice(0, 200)}` : ''}`,
    );
  }
  const reply = parseReply(text);
  if (reply.error) {
    throw new Error(
      `${mcp.name} recusou: ${reply.error.message ?? reply.error.code ?? 'erro'}`,
    );
  }
  return (reply.result?.tools ?? []).map((tool) => ({
    name: tool.name,
    readOnly: Boolean(tool.annotations?.readOnlyHint),
  }));
}
