import { AppIntegrationError } from 'src/integrations/app-integration.error';
import { describeFetchError } from 'src/integrations/app-fetch';
import { lisbonStamp } from 'src/utils/lisbonTime';

// O GitHub (github.com), com um token pessoal (fine-grained ou clássico) no cabeçalho
// Authorization. Serve para guiar os projetos: as issues, os pull requests e o CI (Actions)
// dos repositórios. Fica sempre em api.github.com (não há GitHub Enterprise aqui).

const API = 'https://api.github.com';

/** "dono/nome": letras, números, ".", "-" e "_" (como o GitHub aceita). */
const REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export interface GithubUser {
  login: string;
  name?: string | null;
  avatar_url?: string | null;
  html_url?: string | null;
}

export interface GithubLabel {
  name: string;
}

export interface GithubIssue {
  number: number;
  title: string;
  body?: string | null;
  state: 'open' | 'closed';
  html_url: string;
  user?: { login: string } | null;
  labels?: (GithubLabel | string)[];
  comments?: number;
  created_at: string;
  updated_at?: string;
  closed_at?: string | null;
  /** Só nos pull requests: a API das issues devolve-os misturados. */
  pull_request?: unknown;
}

export interface GithubComment {
  id: number;
  body?: string | null;
  html_url?: string;
  user?: { login: string } | null;
  created_at: string;
}

export interface GithubRepository {
  full_name: string;
  private: boolean;
  description?: string | null;
  html_url: string;
  default_branch?: string;
  open_issues_count?: number;
  pushed_at?: string | null;
  archived?: boolean;
  fork?: boolean;
}

export interface GithubPull {
  number: number;
  title: string;
  state: 'open' | 'closed';
  html_url: string;
  user?: { login: string } | null;
  draft?: boolean;
  merged_at?: string | null;
  created_at: string;
  updated_at?: string;
  head?: { ref?: string };
  base?: { ref?: string };
}

export interface GithubRun {
  id: number;
  name?: string | null;
  display_title?: string | null;
  run_number?: number;
  status?: string | null;
  conclusion?: string | null;
  head_branch?: string | null;
  event?: string;
  html_url: string;
  created_at: string;
}

export interface GithubRateLimit {
  limit: number;
  remaining: number;
  used: number;
  reset: number;
}

export type GithubIssueState = 'open' | 'closed' | 'all';

/** Os nomes das etiquetas de uma issue (vêm como objetos ou, às vezes, como texto). */
export const labelNames = (issue: Pick<GithubIssue, 'labels'>) =>
  (issue.labels ?? [])
    .map((label) => (typeof label === 'string' ? label : label.name))
    .filter(Boolean);

/** "dono/nome" a partir do que vier (também o endereço do repositório); senão, erro. */
export function parseGithubRepo(repo: string): string {
  const text = (repo ?? '')
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '');
  if (!REPO_PATTERN.test(text)) {
    throw new Error(
      `o repositório tem de ser "dono/nome" (ex.: octocat/hello-world)${repo?.trim() ? `, não «${repo.trim()}»` : ''}`,
    );
  }
  return text;
}

/** O número de uma issue ou de um pull request (inteiro positivo); senão, erro. */
export function parseIssueNumber(value: unknown): number {
  const number = Number(typeof value === 'string' ? value.trim() : value);
  if (!Number.isInteger(number) || number < 1) {
    throw new Error('diz o número da issue (ex.: 12)');
  }
  return number;
}

/** A data em que o token expira ("2027-01-31 00:00:00 UTC"), em ISO; null se não expira. */
const expiryOf = (header: string | null) => {
  if (!header) return null;
  const date = new Date(header.replace(' UTC', 'Z').replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

/** Os âmbitos de um token clássico; null num fine-grained (não os diz). */
const scopesOf = (header: string | null) =>
  header === null
    ? null
    : header
        .split(',')
        .map((scope) => scope.trim())
        .filter(Boolean);

interface GithubResponse<T> {
  data: T;
  headers: Headers;
}

async function request<T>(
  token: string,
  path: string,
  what: string,
  init: { method?: string; body?: unknown } = {},
): Promise<GithubResponse<T>> {
  let response: Response;
  try {
    response = await fetch(`${API}${path}`, {
      method: init.method ?? 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'MyHomeLab',
        ...(init.body === undefined
          ? {}
          : { 'Content-Type': 'application/json' }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    throw new AppIntegrationError(
      'APP_UNREACHABLE',
      `Não foi possível falar com o GitHub (${what}): ${describeFetchError(error)}`,
    );
  }
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    /* fica null */
  }
  if (!response.ok) {
    const message =
      typeof (body as { message?: unknown } | null)?.message === 'string'
        ? (body as { message: string }).message
        : text.slice(0, 300);
    if (response.status === 401) {
      throw new AppIntegrationError(
        'APP_AUTH_FAILED',
        'O GitHub recusou o token (apagado, expirado ou errado). Cria outro em Settings → Developer settings → Personal access tokens.',
      );
    }
    const limited =
      response.status === 429 ||
      (response.status === 403 &&
        (response.headers.get('x-ratelimit-remaining') === '0' ||
          /rate limit/i.test(message)));
    if (limited) {
      const reset = Number(response.headers.get('x-ratelimit-reset'));
      throw new Error(
        `o GitHub pôs um travão aos pedidos (limite atingido)${reset ? `: volta a tentar depois de ${lisbonStamp(new Date(reset * 1000).toISOString(), '?')}` : ''}`,
      );
    }
    if (response.status === 403) {
      throw new Error(
        `o token não tem acesso a isto (${what}): dá-lhe a permissão no GitHub. ${message}`.trim(),
      );
    }
    if (response.status === 404) {
      throw new Error(
        `o GitHub não encontrou ${what} (não existe ou o token não tem acesso a esse repositório)`,
      );
    }
    if (response.status === 410) {
      throw new Error(`as issues estão desligadas neste repositório (${what})`);
    }
    throw new Error(
      `o GitHub respondeu ${response.status} (${what}): ${message}`,
    );
  }
  return { data: body as T, headers: response.headers };
}

const query = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
};

const clamp = (value: number | undefined, fallback: number, max: number) =>
  Math.min(Math.max(Math.round(value ?? fallback) || fallback, 1), max);

export function createGithubClient(token: string) {
  const get = async <T>(path: string, what: string) =>
    (await request<T>(token, path, what)).data;

  return {
    /** Quem é o dono do token, os âmbitos (só nos clássicos) e quando expira. */
    user: async () => {
      const { data, headers } = await request<GithubUser>(
        token,
        '/user',
        'o utilizador',
      );
      return {
        user: data,
        scopes: scopesOf(headers.get('x-oauth-scopes')),
        expiresAt: expiryOf(
          headers.get('github-authentication-token-expiration'),
        ),
      };
    },
    /** O limite de pedidos à API (não conta para o limite). */
    rateLimit: async () => {
      const data = await get<{ resources?: { core?: GithubRateLimit } }>(
        '/rate_limit',
        'o limite de pedidos',
      );
      return data?.resources?.core ?? null;
    },
    /** Os repositórios do dono do token, de colaborador e das organizações (os mexidos há menos tempo primeiro). */
    repos: async (limit = 200) => {
      const wanted = clamp(limit, 200, 500);
      const found: GithubRepository[] = [];
      for (let page = 1; found.length < wanted; page += 1) {
        const batch = await get<GithubRepository[]>(
          `/user/repos${query({ affiliation: 'owner,collaborator,organization_member', sort: 'pushed', per_page: 100, page })}`,
          'os repositórios',
        );
        found.push(...(batch ?? []));
        if (!batch || batch.length < 100) break;
      }
      return found.slice(0, wanted);
    },
    /** As issues de um repositório (sem os pull requests), as mais recentes primeiro. */
    issues: async (
      repo: string,
      options: {
        state?: GithubIssueState;
        labels?: string[];
        since?: string;
        limit?: number;
      } = {},
    ) => {
      const name = parseGithubRepo(repo);
      const list = await get<GithubIssue[]>(
        `/repos/${name}/issues${query({
          state: options.state ?? 'open',
          labels: options.labels?.length ? options.labels.join(',') : undefined,
          since: options.since,
          sort: 'created',
          direction: 'desc',
          per_page: clamp(options.limit, 30, 100),
        })}`,
        `as issues de ${name}`,
      );
      return (list ?? []).filter((issue) => !issue.pull_request);
    },
    /** Uma issue e os comentários (até 100, os primeiros). */
    issue: async (repo: string, number: number) => {
      const name = parseGithubRepo(repo);
      const id = parseIssueNumber(number);
      const [issue, comments] = await Promise.all([
        get<GithubIssue>(`/repos/${name}/issues/${id}`, `a issue #${id}`),
        get<GithubComment[]>(
          `/repos/${name}/issues/${id}/comments?per_page=100`,
          `os comentários da #${id}`,
        ),
      ]);
      return { issue, comments: comments ?? [] };
    },
    createIssue: async (
      repo: string,
      input: { title: string; body?: string; labels?: string[] },
    ) => {
      const name = parseGithubRepo(repo);
      const title = input.title?.trim();
      if (!title) throw new Error('a issue precisa de um título');
      return (
        await request<GithubIssue>(
          token,
          `/repos/${name}/issues`,
          `criar a issue em ${name}`,
          {
            method: 'POST',
            body: {
              title,
              ...(input.body?.trim() ? { body: input.body } : {}),
              ...(input.labels?.length ? { labels: input.labels } : {}),
            },
          },
        )
      ).data;
    },
    comment: async (repo: string, number: number, body: string) => {
      const name = parseGithubRepo(repo);
      const id = parseIssueNumber(number);
      if (!body?.trim()) throw new Error('o comentário está vazio');
      return (
        await request<GithubComment>(
          token,
          `/repos/${name}/issues/${id}/comments`,
          `comentar a #${id}`,
          { method: 'POST', body: { body } },
        )
      ).data;
    },
    setIssueState: async (
      repo: string,
      number: number,
      state: 'open' | 'closed',
    ) => {
      const name = parseGithubRepo(repo);
      const id = parseIssueNumber(number);
      if (state !== 'open' && state !== 'closed') {
        throw new Error('o estado é "open" ou "closed"');
      }
      return (
        await request<GithubIssue>(
          token,
          `/repos/${name}/issues/${id}`,
          state === 'closed' ? `fechar a #${id}` : `reabrir a #${id}`,
          { method: 'PATCH', body: { state } },
        )
      ).data;
    },
    /** Os pull requests, os mexidos há menos tempo primeiro. */
    pulls: async (
      repo: string,
      state: GithubIssueState = 'open',
      limit = 30,
    ) => {
      const name = parseGithubRepo(repo);
      return (
        (await get<GithubPull[]>(
          `/repos/${name}/pulls${query({ state, sort: 'updated', direction: 'desc', per_page: clamp(limit, 30, 100) })}`,
          `os pull requests de ${name}`,
        )) ?? []
      );
    },
    /** As últimas execuções do GitHub Actions (CI), as mais recentes primeiro. */
    workflowRuns: async (
      repo: string,
      options: { status?: string; branch?: string } = {},
      limit = 10,
    ) => {
      const name = parseGithubRepo(repo);
      const data = await get<{ workflow_runs?: GithubRun[] }>(
        `/repos/${name}/actions/runs${query({ status: options.status?.trim(), branch: options.branch?.trim(), per_page: clamp(limit, 10, 50) })}`,
        `as execuções do Actions de ${name}`,
      );
      return data?.workflow_runs ?? [];
    },
  };
}

export type GithubClient = ReturnType<typeof createGithubClient>;
