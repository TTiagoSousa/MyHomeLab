import { AppIntegrationError } from 'src/integrations/app-integration.error';
import { describeFetchError, parseAppJson } from 'src/integrations/app-fetch';
import { fetchSameOrigin } from 'src/integrations/fetchSameOrigin';
import {
  AppRelease,
  cleanVersion,
  compareVersions,
  githubHeaders,
  rememberRelease,
} from 'src/integrations/releases';

// As apps da pilha de filmes e séries: Radarr, Sonarr e Prowlarr (a mesma API "Servarr",
// v3 nos dois primeiros e v1 no Prowlarr, com a chave de API em Settings → General no
// cabeçalho "X-Api-Key"), o Bazarr (legendas; /api/… com a chave em Settings → General no
// cabeçalho "X-API-KEY") e o qBittorrent (WebUI API v2; entra com o utilizador e a
// palavra-passe da WebUI em /api/v2/auth/login, que devolve o cookie da sessão; sem
// utilizador, só se a WebUI deixar entrar sem login nesta rede). Só se lê: o estado, a
// versão, os avisos de saúde e a fila. Instalar versões novas é do fluxo das atualizações.

export type MediaAppKind =
  'RADARR' | 'SONARR' | 'PROWLARR' | 'BAZARR' | 'QBITTORRENT';

export const MEDIA_APP_KINDS: MediaAppKind[] = [
  'RADARR',
  'SONARR',
  'PROWLARR',
  'BAZARR',
  'QBITTORRENT',
];

interface MediaAppInfo {
  name: string;
  /** O repositório das releases no GitHub. */
  repository: string;
  /** Como entra: chave de API ou utilizador e palavra-passe. */
  auth: 'apiKey' | 'login';
}

export const MEDIA_APPS: Record<MediaAppKind, MediaAppInfo> = {
  RADARR: { name: 'Radarr', repository: 'Radarr/Radarr', auth: 'apiKey' },
  SONARR: { name: 'Sonarr', repository: 'Sonarr/Sonarr', auth: 'apiKey' },
  PROWLARR: {
    name: 'Prowlarr',
    repository: 'Prowlarr/Prowlarr',
    auth: 'apiKey',
  },
  BAZARR: {
    name: 'Bazarr',
    repository: 'morpheus65535/bazarr',
    auth: 'apiKey',
  },
  QBITTORRENT: {
    name: 'qBittorrent',
    repository: 'qbittorrent/qBittorrent',
    auth: 'login',
  },
};

export const isMediaAppKind = (value: unknown): value is MediaAppKind =>
  typeof value === 'string' && value in MEDIA_APPS;

/** Tira o que se cola a mais: espaços, a barra do fim, um /api ou uma página da interface. */
export const normalizeMediaAppUrl = (url: string) =>
  url
    .trim()
    .replace(/[#?].*$/, '')
    .replace(/\/+$/, '')
    .replace(
      /\/(api|settings|system|activity|movies|series|indexers|wanted|calendar)(\/.*)?$/i,
      '',
    )
    .replace(/\/+$/, '');

/** Um aviso de saúde: o que a própria app diz que está mal. */
export interface MediaAppIssue {
  level: 'notice' | 'warning' | 'error';
  source: string;
  message: string;
  url?: string;
}

/** Uma entrada da fila (um download do Radarr/Sonarr ou um torrent ativo). */
export interface MediaAppQueueItem {
  title: string;
  status: string;
  progress: number | null;
  timeLeft: string | null;
  error: string | null;
}

export interface MediaAppStatus {
  version: string;
  /** O nome da instância, o ramo ou o sistema, quando a app os diz. */
  details: string[];
  /** O que a app tem (filmes, séries, indexadores, legendas em falta, torrents). */
  items: number;
  /** O que falta (filmes ou episódios em falta, indexadores parados). */
  missing: number;
  /** O que está na fila ou a descarregar. */
  queue: number;
  issues: MediaAppIssue[];
  /** A sessão entrou (no qBittorrent, o login). */
  loggedIn: boolean;
  /** Só no qBittorrent: velocidades e a ligação. */
  transfer?: {
    downloadSpeed: number;
    uploadSpeed: number;
    connection: string;
  };
}

export interface MediaAppCredentials {
  apiKey?: string | null;
  username?: string | null;
  password?: string | null;
}

async function request(
  kind: MediaAppKind,
  url: string,
  init: RequestInit,
  what: string,
): Promise<Response> {
  const name = MEDIA_APPS[kind].name;
  let response: Response;
  try {
    response = await fetchSameOrigin(url, {
      ...init,
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    throw new AppIntegrationError(
      'APP_UNREACHABLE',
      `Não foi possível falar com o ${name} (${what}): ${describeFetchError(error)}`,
    );
  }
  if (response.status === 401 || response.status === 403) {
    await response.body?.cancel();
    throw new AppIntegrationError(
      'APP_AUTH_FAILED',
      MEDIA_APPS[kind].auth === 'login'
        ? `O ${name} recusou a entrada (${what}): o utilizador ou a palavra-passe da WebUI estão errados, ou o IP ficou bloqueado por tentativas a mais.`
        : `O ${name} recusou a chave de API (${what}): copia-a outra vez de Settings → General.`,
    );
  }
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel();
    throw new AppIntegrationError(
      'APP_UNREACHABLE',
      `O ${name} mandou para outro endereço (${what}): há um login (SSO) ou um proxy à frente, ou o endereço está errado.`,
    );
  }
  if (!response.ok) {
    const text = (await response.text()).slice(0, 300);
    throw new Error(
      response.status === 404
        ? `o ${name} não encontrou isso (${what}): este endereço é mesmo um ${name}?`
        : `o ${name} respondeu ${response.status} (${what}): ${text}`,
    );
  }
  return response;
}

async function getJson<T>(
  kind: MediaAppKind,
  url: string,
  headers: Record<string, string>,
  what: string,
): Promise<T> {
  const response = await request(
    kind,
    url,
    { headers: { Accept: 'application/json', ...headers } },
    what,
  );
  return parseAppJson<T>(await response.text(), MEDIA_APPS[kind].name, what);
}

interface ServarrStatus {
  version?: string;
  appName?: string;
  instanceName?: string;
  branch?: string;
  osName?: string;
  osVersion?: string;
}

interface ServarrHealth {
  source?: string;
  type?: string;
  message?: string;
  wikiUrl?: string;
}

interface ServarrQueue {
  totalRecords?: number;
  records?: {
    title?: string;
    status?: string;
    trackedDownloadState?: string;
    trackedDownloadStatus?: string;
    size?: number;
    sizeleft?: number;
    timeleft?: string;
    errorMessage?: string;
    statusMessages?: { title?: string; messages?: string[] }[];
  }[];
}

const servarrLevel = (type?: string): MediaAppIssue['level'] =>
  type === 'error' ? 'error' : type === 'warning' ? 'warning' : 'notice';

/** Radarr, Sonarr e Prowlarr: a mesma API, só muda a versão dela e o que se conta. */
function servarrClient(
  kind: 'RADARR' | 'SONARR' | 'PROWLARR',
  root: string,
  apiKey: string,
) {
  const api = kind === 'PROWLARR' ? '/api/v1' : '/api/v3';
  const get = <T>(path: string, what: string) =>
    getJson<T>(kind, `${root}${api}${path}`, { 'X-Api-Key': apiKey }, what);

  const queue = async (): Promise<MediaAppQueueItem[]> => {
    if (kind === 'PROWLARR') return [];
    const page = await get<ServarrQueue>(
      '/queue?page=1&pageSize=50&includeUnknownMovieItems=true&includeUnknownSeriesItems=true',
      'a fila',
    );
    return (page.records ?? []).map((record) => ({
      title: record.title ?? '',
      status: record.trackedDownloadState ?? record.status ?? '',
      progress:
        record.size && record.sizeleft !== undefined
          ? Math.round(((record.size - record.sizeleft) / record.size) * 100)
          : null,
      timeLeft: record.timeleft ?? null,
      error:
        record.errorMessage ||
        record.statusMessages
          ?.flatMap((message) => message.messages ?? [])
          .join(' · ') ||
        null,
    }));
  };

  return {
    version: async () => {
      const status = await get<ServarrStatus>('/system/status', 'a versão');
      if (!status.version) {
        throw new Error(
          `este endereço não é um ${MEDIA_APPS[kind].name} (não diz a versão)`,
        );
      }
      return { version: status.version };
    },
    health: async (): Promise<MediaAppIssue[]> =>
      (await get<ServarrHealth[]>('/health', 'a saúde')).map((item) => ({
        level: servarrLevel(item.type),
        source: item.source ?? '',
        message: item.message ?? '',
        url: item.wikiUrl || undefined,
      })),
    queue,
    status: async (): Promise<MediaAppStatus> => {
      const [status, issues] = await Promise.all([
        get<ServarrStatus>('/system/status', 'a versão'),
        get<ServarrHealth[]>('/health', 'a saúde'),
      ]);
      let items = 0;
      let missing = 0;
      let queued = 0;
      if (kind === 'PROWLARR') {
        const [indexers, failing] = await Promise.all([
          get<unknown[]>('/indexer', 'os indexadores'),
          get<unknown[]>('/indexerstatus', 'os indexadores parados').catch(
            () => [],
          ),
        ]);
        items = indexers.length;
        missing = failing.length;
      } else {
        const [library, wanted, page] = await Promise.all([
          get<unknown[]>(
            kind === 'RADARR' ? '/movie' : '/series',
            kind === 'RADARR' ? 'os filmes' : 'as séries',
          ),
          get<{ totalRecords?: number }>(
            '/wanted/missing?page=1&pageSize=1&monitored=true',
            'o que falta',
          ).catch(() => ({ totalRecords: 0 })),
          get<ServarrQueue>('/queue?page=1&pageSize=1', 'a fila').catch(() => ({
            totalRecords: 0,
          })),
        ]);
        items = library.length;
        missing = wanted.totalRecords ?? 0;
        queued = page.totalRecords ?? 0;
      }
      return {
        version: cleanVersion(status.version ?? ''),
        details: [
          status.instanceName && status.instanceName !== status.appName
            ? status.instanceName
            : '',
          status.branch ? `ramo ${status.branch}` : '',
          [status.osName, status.osVersion].filter(Boolean).join(' '),
        ].filter(Boolean),
        items,
        missing,
        queue: queued,
        issues: issues.map((item) => ({
          level: servarrLevel(item.type),
          source: item.source ?? '',
          message: item.message ?? '',
          url: item.wikiUrl || undefined,
        })),
        loggedIn: true,
      };
    },
  };
}

interface BazarrStatus {
  data?: {
    bazarr_version?: string;
    sonarr_version?: string;
    radarr_version?: string;
    operating_system?: string;
    python_version?: string;
  };
}

interface BazarrBadges {
  episodes?: number;
  movies?: number;
  providers?: number;
  status?: number;
}

function bazarrClient(root: string, apiKey: string) {
  const get = <T>(path: string, what: string) =>
    getJson<T>('BAZARR', `${root}/api${path}`, { 'X-API-KEY': apiKey }, what);
  const health = async (): Promise<MediaAppIssue[]> => {
    const body = await get<{
      data?: { object?: string; issue?: string }[];
    }>('/system/health', 'a saúde');
    return (body.data ?? []).map((item) => ({
      level: 'warning' as const,
      source: item.object ?? '',
      message: item.issue ?? '',
    }));
  };
  return {
    version: async () => {
      const status = await get<BazarrStatus>('/system/status', 'a versão');
      if (!status.data?.bazarr_version) {
        throw new Error('este endereço não é um Bazarr (não diz a versão)');
      }
      return { version: status.data.bazarr_version };
    },
    health,
    queue: (): Promise<MediaAppQueueItem[]> => Promise.resolve([]),
    status: async (): Promise<MediaAppStatus> => {
      const [status, badges, issues] = await Promise.all([
        get<BazarrStatus>('/system/status', 'a versão'),
        get<BazarrBadges>('/badges', 'os contadores').catch(
          (): BazarrBadges => ({}),
        ),
        health(),
      ]);
      const data = status.data ?? {};
      return {
        version: cleanVersion(data.bazarr_version ?? ''),
        details: [
          data.sonarr_version ? `Sonarr ${data.sonarr_version}` : '',
          data.radarr_version ? `Radarr ${data.radarr_version}` : '',
          data.operating_system ?? '',
        ].filter(Boolean),
        items: badges.providers ?? 0,
        missing: (badges.episodes ?? 0) + (badges.movies ?? 0),
        queue: 0,
        issues,
        loggedIn: true,
      };
    },
  };
}

interface QbitTorrent {
  name?: string;
  state?: string;
  progress?: number;
  eta?: number;
}

interface QbitTransfer {
  dl_info_speed?: number;
  up_info_speed?: number;
  connection_status?: string;
}

const QBIT_ACTIVE = new Set([
  'downloading',
  'metaDL',
  'forcedMetaDL',
  'stalledDL',
  'queuedDL',
  'forcedDL',
  'checkingDL',
  'allocating',
]);

const QBIT_BROKEN = new Set(['error', 'missingFiles']);

const QBIT_INFINITE_ETA = 8_640_000;

function etaText(seconds?: number) {
  if (seconds === undefined || seconds < 0 || seconds >= QBIT_INFINITE_ETA) {
    return null;
  }
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours ? `${hours} h ${minutes} min` : `${minutes} min`;
}

function qbittorrentClient(
  root: string,
  username: string | null | undefined,
  password: string | null | undefined,
) {
  let cookie: Promise<string> | null = null;
  // A WebUI só aceita pedidos com um Referer (ou Origin) do mesmo endereço.
  const origin = new URL(root).origin;

  const login = async () => {
    if (!username) return '';
    const response = await request(
      'QBITTORRENT',
      `${root}/api/v2/auth/login`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Referer: `${origin}/`,
          Origin: origin,
        },
        body: new URLSearchParams({
          username,
          password: password ?? '',
        }).toString(),
      },
      'a entrada',
    );
    const text = (await response.text()).trim();
    const sid = (response.headers.get('set-cookie') ?? '')
      .split(/,(?=\s*[^;,=\s]+=)/)
      .map((part) => part.split(';')[0].trim())
      .find((part) => /^(QBT_)?SID[^=]*=/.test(part));
    if (!sid) {
      throw new AppIntegrationError(
        'APP_AUTH_FAILED',
        text === 'Fails.'
          ? 'O qBittorrent recusou o utilizador ou a palavra-passe da WebUI.'
          : `O qBittorrent não abriu a sessão (respondeu «${text.slice(0, 80)}»).`,
      );
    }
    return sid;
  };

  const session = () => (cookie ??= login());

  const call = async (path: string, what: string) => {
    const sid = await session();
    return request(
      'QBITTORRENT',
      `${root}/api/v2${path}`,
      {
        headers: {
          Referer: `${origin}/`,
          Accept: 'application/json',
          ...(sid ? { Cookie: sid } : {}),
        },
      },
      what,
    );
  };
  const json = async <T>(path: string, what: string) =>
    parseAppJson<T>(await (await call(path, what)).text(), 'qBittorrent', what);
  const version = async () => {
    const text = (await (await call('/app/version', 'a versão')).text()).trim();
    if (!/^v?\d+\.\d+/.test(text)) {
      throw new Error('este endereço não é um qBittorrent (não diz a versão)');
    }
    return { version: text };
  };
  const torrents = () => json<QbitTorrent[]>('/torrents/info', 'os torrents');
  const transfer = () =>
    json<QbitTransfer>('/transfer/info', 'as transferências');
  const issuesOf = (list: QbitTorrent[], info: QbitTransfer) => {
    const issues: MediaAppIssue[] = [];
    if (info.connection_status && info.connection_status !== 'connected') {
      issues.push({
        level: info.connection_status === 'disconnected' ? 'error' : 'warning',
        source: 'Ligação',
        message:
          info.connection_status === 'firewalled'
            ? 'A porta de escuta está bloqueada (firewalled): os downloads ficam mais lentos.'
            : 'O qBittorrent está sem ligação à rede.',
      });
    }
    const broken = list.filter((item) => QBIT_BROKEN.has(item.state ?? ''));
    if (broken.length) {
      issues.push({
        level: 'error',
        source: 'Torrents',
        message: `${broken.length} com erro ou ficheiros em falta: ${broken
          .slice(0, 5)
          .map((item) => item.name)
          .join(', ')}`,
      });
    }
    return issues;
  };
  return {
    version,
    health: async () => {
      const [list, info] = await Promise.all([torrents(), transfer()]);
      return issuesOf(list, info);
    },
    queue: async (): Promise<MediaAppQueueItem[]> =>
      (await torrents())
        .filter((item) => QBIT_ACTIVE.has(item.state ?? ''))
        .slice(0, 50)
        .map((item) => ({
          title: item.name ?? '',
          status: item.state ?? '',
          progress:
            item.progress !== undefined
              ? Math.round(item.progress * 100)
              : null,
          timeLeft: etaText(item.eta),
          error: null,
        })),
    status: async (): Promise<MediaAppStatus> => {
      const [{ version: installed }, list, info] = await Promise.all([
        version(),
        torrents(),
        transfer(),
      ]);
      return {
        version: cleanVersion(installed),
        details: [],
        items: list.length,
        missing: list.filter((item) => QBIT_BROKEN.has(item.state ?? ''))
          .length,
        queue: list.filter((item) => QBIT_ACTIVE.has(item.state ?? '')).length,
        issues: issuesOf(list, info),
        loggedIn: true,
        transfer: {
          downloadSpeed: info.dl_info_speed ?? 0,
          uploadSpeed: info.up_info_speed ?? 0,
          connection: info.connection_status ?? '',
        },
      };
    },
  };
}

/** O cliente da app escolhida, com a chave ou o login guardados. */
export function createMediaAppClient(
  kind: MediaAppKind,
  baseUrl: string,
  credentials: MediaAppCredentials,
) {
  const root = normalizeMediaAppUrl(baseUrl);
  if (kind === 'QBITTORRENT') {
    return qbittorrentClient(root, credentials.username, credentials.password);
  }
  const apiKey = credentials.apiKey ?? '';
  if (!apiKey) {
    throw new AppIntegrationError(
      'APP_AUTH_FAILED',
      `O ${MEDIA_APPS[kind].name} já não tem chave de API. Liga-o outra vez.`,
    );
  }
  return kind === 'BAZARR'
    ? bazarrClient(root, apiKey)
    : servarrClient(kind, root, apiKey);
}

/** A versão instalada, para as atualizações ("v5.14.0.9383"). */
export async function mediaAppVersion(
  kind: MediaAppKind,
  baseUrl: string,
  credentials: MediaAppCredentials,
) {
  const { version } = await createMediaAppClient(
    kind,
    baseUrl,
    credentials,
  ).version();
  return `v${cleanVersion(version ?? '')}`;
}

/**
 * O qBittorrent não publica releases no GitHub, só etiquetas ("release-5.1.2"): a versão
 * mais recente é a etiqueta mais alta sem sufixo (beta, rc).
 */
export function latestQbittorrentRelease(): Promise<AppRelease | null> {
  return rememberRelease('github-tags:qbittorrent', async () => {
    const response = await fetch(
      'https://api.github.com/repos/qbittorrent/qBittorrent/tags?per_page=50',
      { headers: githubHeaders(), signal: AbortSignal.timeout(15_000) },
    );
    if (!response.ok) {
      throw new Error(`O GitHub respondeu ${response.status}`);
    }
    const tags = (await response.json()) as { name: string }[];
    const versions = tags
      .map((tag) => /^release-(\d+\.\d+\.\d+)$/.exec(tag.name)?.[1])
      .filter((version): version is string => Boolean(version))
      .sort((a, b) => compareVersions(b, a));
    return versions[0]
      ? {
          version: versions[0],
          url: `https://www.qbittorrent.org/news`,
        }
      : null;
  });
}
