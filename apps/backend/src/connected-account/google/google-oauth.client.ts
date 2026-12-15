const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v2/userinfo';

// Um pedido ao Google pendurado segurava o cron das regras (e a página) para sempre.
export const GOOGLE_TIMEOUT_MS = 30_000;

/**
 * O Google retirou o acesso (invalid_grant): o refresh token foi revogado ou expirou — numa
 * app OAuth em modo "Testing" acontece de 7 em 7 dias. Só se resolve voltando a ligar.
 */
export class GoogleAccessRevokedError extends Error {
  constructor() {
    super(
      'O Google retirou o acesso a esta conta (revogado ou expirado). Volta a ligá-la em Apps.',
    );
    this.name = 'GoogleAccessRevokedError';
  }
}

/** O que se liga com uma conta Google: o Gmail, o Google Tasks, o Drive ou o Calendar (cada um a sua conta). */
export type GoogleConnectionKind = 'gmail' | 'tasks' | 'drive' | 'calendar';

const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.labels',
  // Filtros do Gmail e resposta automática de férias.
  'https://www.googleapis.com/auth/gmail.settings.basic',
  // Acesso total: o único que deixa apagar emails de vez (sem passar pelo lixo).
  'https://mail.google.com/',
  'https://www.googleapis.com/auth/userinfo.email',
];

// Só as tarefas: ligar o Google Tasks não dá acesso ao email.
const TASKS_SCOPES = [
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/userinfo.email',
];

// Só os calendários (ler, criar, mudar e apagar calendários e eventos).
export const GOOGLE_CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar';
const CALENDAR_SCOPES = [
  GOOGLE_CALENDAR_SCOPE,
  'https://www.googleapis.com/auth/userinfo.email',
];

// O Drive todo (procurar, ler, criar, copiar) e as Folhas do Google (mexer nas células).
// Ligar o Drive não dá acesso ao email.
const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/userinfo.email',
];

const SCOPES: Record<GoogleConnectionKind, string[]> = {
  gmail: GMAIL_SCOPES,
  tasks: TASKS_SCOPES,
  drive: DRIVE_SCOPES,
  calendar: CALENDAR_SCOPES,
};

/** O tipo de ligação que veio no pedido (omissão: o Gmail). */
export const googleKind = (value: unknown): GoogleConnectionKind =>
  value === 'tasks' || value === 'drive' || value === 'calendar'
    ? value
    : 'gmail';

/**
 * Os MCP oficiais da Google (Gmail, Drive) só aceitam tokens de um cliente OAuth marcado
 * como "Use this client for an AI-powered agent": um segundo cliente, à parte do da API
 * (GOOGLE_AGENT_CLIENT_ID / GOOGLE_AGENT_CLIENT_SECRET). Os scopes são os de cada app
 * (`GOOGLE_MCP_APPS`).
 */
export type GoogleClient = 'app' | 'agent';

const CLIENT_ENV: Record<GoogleClient, { id: string; secret: string }> = {
  app: { id: 'GOOGLE_CLIENT_ID', secret: 'GOOGLE_CLIENT_SECRET' },
  agent: { id: 'GOOGLE_AGENT_CLIENT_ID', secret: 'GOOGLE_AGENT_CLIENT_SECRET' },
};

/** Se o cliente de agente está no .env (sem ele não se liga o MCP). */
export const googleAgentConfigured = () =>
  Boolean(
    process.env.GOOGLE_AGENT_CLIENT_ID &&
    process.env.GOOGLE_AGENT_CLIENT_SECRET,
  );

function getEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} não está definida`);
  return value;
}

export function buildGoogleConsentUrl(
  state: string,
  kind: GoogleConnectionKind,
): string {
  const params = new URLSearchParams({
    client_id: getEnv('GOOGLE_CLIENT_ID'),
    redirect_uri: getEnv('GOOGLE_OAUTH_REDIRECT_URI'),
    response_type: 'code',
    access_type: 'offline',
    prompt: 'consent',
    scope: SCOPES[kind].join(' '),
    state,
  });

  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

/** O consentimento do MCP de uma app, com o cliente de agente, para a conta `email`. */
export function buildGoogleAgentConsentUrl(
  state: string,
  scopes: string[],
  email: string | null,
): string {
  const params = new URLSearchParams({
    client_id: getEnv(CLIENT_ENV.agent.id),
    redirect_uri: getEnv('GOOGLE_OAUTH_REDIRECT_URI'),
    response_type: 'code',
    access_type: 'offline',
    prompt: 'consent',
    scope: scopes.join(' '),
    state,
    ...(email ? { login_hint: email } : {}),
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

interface GoogleTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  scope: string;
  token_type: string;
}

export async function exchangeGoogleCode(
  code: string,
  client: GoogleClient = 'app',
): Promise<GoogleTokenResponse> {
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: getEnv(CLIENT_ENV[client].id),
      client_secret: getEnv(CLIENT_ENV[client].secret),
      redirect_uri: getEnv('GOOGLE_OAUTH_REDIRECT_URI'),
      grant_type: 'authorization_code',
      code,
    }),
    signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(
      `Falha ao trocar código Google por tokens: ${response.status}`,
    );
  }

  return response.json() as Promise<GoogleTokenResponse>;
}

interface GoogleRefreshResponse {
  access_token: string;
  expires_in: number;
  scope: string;
  token_type: string;
}

export async function refreshGoogleAccessToken(
  refreshToken: string,
  client: GoogleClient = 'app',
): Promise<GoogleRefreshResponse> {
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: getEnv(CLIENT_ENV[client].id),
      client_secret: getEnv(CLIENT_ENV[client].secret),
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
    signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS),
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      error?: string;
    };
    if (body.error === 'invalid_grant') throw new GoogleAccessRevokedError();
    throw new Error(
      `Falha ao renovar o token Google: ${response.status}${body.error ? ` (${body.error})` : ''}`,
    );
  }

  return response.json() as Promise<GoogleRefreshResponse>;
}

/** Tira o acesso do token no Google (ao desligar o MCP). Uma falha não impede desligar. */
export async function revokeGoogleToken(token: string): Promise<void> {
  await fetch('https://oauth2.googleapis.com/revoke', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token }),
    signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS),
  }).catch(() => undefined);
}

export async function fetchGoogleEmailAddress(
  accessToken: string,
): Promise<string> {
  const response = await fetch(GOOGLE_USERINFO_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Falha ao obter perfil Google: ${response.status}`);
  }

  const data = (await response.json()) as { email: string };
  return data.email;
}
