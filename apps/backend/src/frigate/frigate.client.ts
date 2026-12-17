import axios, { AxiosInstance } from 'axios';
import { AppIntegrationError } from 'src/integrations/app-integration.error';
import { createLanAxios } from 'src/integrations/lanAxios';

// O Frigate (NVR com deteção de objetos): a API REST em <endereço>/api/…. Na porta
// autenticada (8971, HTTPS self-signed) entra-se com utilizador e palavra-passe em
// POST /api/login, que devolve o JWT no cookie "frigate_token" (dura a sessão do Frigate,
// por omissão 24 h: volta-se a pedir a cada ligação). Na porta interna (5000) não há login.
// /api/version diz a versão ("0.16.2-4d58206"), /api/stats o estado do serviço, das câmaras
// e dos detetores, /api/config as câmaras. Atualiza-se fora da API (a imagem do contentor).

/** O repositório das releases (as notas e as issues das atualizações). */
export const FRIGATE_REPOSITORY = 'blakeblackshear/frigate';

/** Tira o que se cola a mais: espaços, a barra do fim, um /api ou uma página da interface. */
export const normalizeFrigateUrl = (url: string) =>
  url
    .trim()
    .replace(/[#?].*$/, '')
    .replace(/\/+$/, '')
    .replace(
      /\/(api|review|explore|export|faces|classification|settings|system|config|logs|login)(\/.*)?$/i,
      '',
    );

export interface FrigateCredentials {
  baseUrl: string;
  username?: string | null;
  password?: string | null;
}

export interface FrigateCameraStats {
  camera_fps?: number;
  detection_fps?: number;
  process_fps?: number;
  skipped_fps?: number;
  detection_enabled?: boolean | number;
}

export interface FrigateStats {
  service?: {
    version?: string;
    latest_version?: string;
    uptime?: number;
    storage?: Record<string, { total?: number; used?: number }>;
  };
  cameras?: Record<string, FrigateCameraStats>;
  detectors?: Record<string, { inference_speed?: number }>;
}

/** A versão do Frigate sem o commit: "0.16.2-4d58206" → "v0.16.2". */
export const frigateTag = (version: string) =>
  `v${version.trim().replace(/^v/i, '').split('-')[0]}`;

function explain(error: unknown, what: string): Error {
  if (error instanceof AppIntegrationError) return error;
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    if (status === 401 || status === 403) {
      return new AppIntegrationError(
        'APP_AUTH_FAILED',
        'O Frigate recusou o utilizador ou a palavra-passe. Confirma-os no Frigate (Definições → Utilizadores).',
      );
    }
    if (status === 429) {
      return new Error(
        'o Frigate está a limitar as tentativas de login: espera um minuto',
      );
    }
    if (status) {
      return new Error(`o Frigate respondeu ${status} (${what})`);
    }
    return new AppIntegrationError(
      'APP_UNREACHABLE',
      `Não foi possível falar com o Frigate (${what}): ${error.code ?? error.message}`,
    );
  }
  return error instanceof Error ? error : new Error(String(error));
}

/** O JWT do login, tirado do cookie "frigate_token". */
async function login(http: AxiosInstance, user: string, password: string) {
  const response = await http.post('/api/login', { user, password });
  const cookies = response.headers['set-cookie'] ?? [];
  const token = cookies
    .map((cookie) => /frigate_token=([^;]+)/.exec(cookie)?.[1])
    .find(Boolean);
  if (!token) {
    throw new AppIntegrationError(
      'APP_AUTH_FAILED',
      'O Frigate aceitou o login mas não devolveu a sessão: este endereço é mesmo um Frigate?',
    );
  }
  return token;
}

export function createFrigateClient(credentials: FrigateCredentials) {
  const http = createLanAxios({
    baseURL: normalizeFrigateUrl(credentials.baseUrl),
    timeout: 20_000,
  });
  let session: Promise<string | null> | null = null;
  const token = () => {
    if (!credentials.username || !credentials.password) {
      return Promise.resolve(null);
    }
    session ??= login(http, credentials.username, credentials.password);
    return session;
  };
  const get = async <T>(path: string, what: string): Promise<T> => {
    try {
      const jwt = await token();
      const response = await http.get<T>(path, {
        headers: jwt
          ? { Cookie: `frigate_token=${jwt}`, Authorization: `Bearer ${jwt}` }
          : {},
      });
      return response.data;
    } catch (error) {
      throw explain(error, what);
    }
  };
  return {
    /** A versão instalada, como o Frigate a diz ("0.16.2-4d58206"). */
    async version() {
      const body = await get<unknown>('/api/version', 'a versão');
      const text = typeof body === 'string' ? body.trim() : '';
      if (!/^v?\d+\.\d+/.test(text)) {
        throw new Error(
          'este endereço não é um Frigate (o /api/version não diz a versão)',
        );
      }
      return text;
    },
    stats: () => get<FrigateStats>('/api/stats', 'o estado'),
    async cameras() {
      const config = await get<{ cameras?: Record<string, unknown> }>(
        '/api/config',
        'as câmaras',
      );
      return Object.keys(config.cameras ?? {});
    },
  };
}

/** A versão instalada, para as atualizações ("v0.16.2"). */
export async function frigateVersion(credentials: FrigateCredentials) {
  return frigateTag(await createFrigateClient(credentials).version());
}
