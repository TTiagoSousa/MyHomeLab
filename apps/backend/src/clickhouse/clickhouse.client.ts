import { AppIntegrationError } from 'src/integrations/app-integration.error';
import { describeFetchError } from 'src/integrations/app-fetch';
import { fetchSameOrigin } from 'src/integrations/fetchSameOrigin';
import {
  AppRelease,
  cleanVersion,
  compareVersions,
  githubHeaders,
  rememberRelease,
} from 'src/integrations/releases';

// O ClickHouse pela interface HTTP (porta 8123, ou 8443 com TLS; muitas vezes atrás de um
// proxy com HTTPS). O SQL vai no corpo de um POST para a raiz ("/"), o utilizador e a password
// nos cabeçalhos X-ClickHouse-User / X-ClickHouse-Key e as definições (readonly,
// max_result_rows, …) nos parâmetros do endereço. /ping responde "Ok." sem login. A interface
// web /play é só uma página: o endereço colado com /play fica sem ele. O MCP oficial
// (mcp-clickhouse) é um programa Python à parte (stdio): não se usa, ficam as clickhouse_*.

export const CLICKHOUSE_REPOSITORY = 'ClickHouse/ClickHouse';

/** Tira o que se cola a mais: espaços, a barra do fim, o /play (ou /dashboard) e a query. */
export const normalizeClickhouseUrl = (url: string) =>
  url
    .trim()
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '')
    .replace(/\/(play|dashboard|ping)(\/.*)?$/i, '')
    .replace(/\/+$/, '');

export interface ClickhouseResult<T = Record<string, unknown>> {
  meta: { name: string; type: string }[];
  data: T[];
  rows: number;
  rows_before_limit_at_least?: number;
  statistics?: { elapsed: number; rows_read: number; bytes_read: number };
}

/** Os números grandes (UInt64) vêm como texto no JSON: aqui passam a número. */
export const num = (value: unknown) =>
  typeof value === 'number' ? value : Number(value ?? 0) || 0;

/** "1.2 GiB" a partir de bytes. */
export function bytes(value: unknown): string {
  let size = num(value);
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'];
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit++;
  }
  return `${size >= 10 || unit === 0 ? Math.round(size) : size.toFixed(1)} ${units[unit]}`;
}

/** Um nome entre crases, para meter no SQL sem injeção. */
export const quoteName = (name: string) =>
  `\`${name.replace(/\\/g, '\\\\').replace(/`/g, '\\`')}\``;

/** Um texto entre plicas, para meter no SQL sem injeção. */
export const quoteText = (text: string) =>
  `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

const AUTH_CODES = new Set([192, 193, 194, 516]);
const READONLY_CODE = 164;

/**
 * O 164 só quer dizer "o utilizador já é só de leitura" quando é a definição que não se
 * pode mudar. Um INSERT/DROP recusado pelo readonly dá o mesmo código ("Cannot execute
 * query in readonly mode"): repetir sem readonly fazia a escrita.
 */
const cannotSetReadonly = (error: unknown) =>
  (error as { clickhouseCode?: number }).clickhouseCode === READONLY_CODE &&
  /Cannot modify '[^']+' setting in readonly mode/i.test(
    error instanceof Error ? error.message : '',
  );

/** As instruções que só leem. O resto (INSERT, ALTER, DROP, KILL, SYSTEM…) é recusado. */
const READ_STATEMENT =
  /^\(*\s*(select|with|show|describe|desc|explain|exists)\b/i;

/** Tira os comentários do início ("-- …", "/* … *\/") antes de ver a primeira palavra. */
const withoutLeadingComments = (sql: string) =>
  sql.replace(/^(?:\s+|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)*/, '');

/** Lança se a instrução não for de leitura (as leituras nunca escrevem, nem por fallback). */
export function assertClickhouseRead(sql: string): void {
  if (!READ_STATEMENT.test(withoutLeadingComments(sql))) {
    throw new Error(
      'Só leitura: aqui só correm SELECT, WITH, SHOW, DESCRIBE, EXPLAIN ou EXISTS. Para escrever usa clickhouse_execute.',
    );
  }
}

/** O erro do ClickHouse ("Code: 60. DB::Exception: …") em pt-PT, com o código. */
function clickhouseError(status: number, text: string, header: string | null) {
  const code = Number(header ?? /Code: (\d+)/.exec(text)?.[1] ?? 0);
  if (status === 401 || status === 403 || AUTH_CODES.has(code)) {
    return new AppIntegrationError(
      'APP_AUTH_FAILED',
      'O ClickHouse recusou o utilizador ou a password (ou o utilizador não pode entrar deste endereço).',
    );
  }
  const message = text
    .replace(/\s+/g, ' ')
    .replace(/\(version [^)]*\)/, '')
    .trim()
    .slice(0, 500);
  const error = new Error(
    `o ClickHouse respondeu ${status}${code ? ` (código ${code})` : ''}: ${message}`,
  ) as Error & { clickhouseCode?: number };
  error.clickhouseCode = code;
  return error;
}

export function createClickhouseClient(
  baseUrl: string,
  user: string,
  password: string,
) {
  const root = normalizeClickhouseUrl(baseUrl);

  const send = async (
    sql: string,
    settings: Record<string, string | number>,
    timeoutMs: number,
  ): Promise<string> => {
    const params = new URLSearchParams(
      Object.entries(settings).map(([key, value]) => [key, String(value)]),
    );
    let response: Response;
    try {
      response = await fetchSameOrigin(`${root}/?${params.toString()}`, {
        method: 'POST',
        headers: {
          'X-ClickHouse-User': user,
          'X-ClickHouse-Key': password,
          'Content-Type': 'text/plain; charset=utf-8',
        },
        body: sql,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      throw new AppIntegrationError(
        'APP_UNREACHABLE',
        `Não foi possível falar com o ClickHouse: ${describeFetchError(error)}`,
      );
    }
    const text = await response.text();
    if (!response.ok) {
      throw clickhouseError(
        response.status,
        text,
        response.headers.get('X-ClickHouse-Exception-Code'),
      );
    }
    // Um erro a meio do resultado vem com 200 e o texto do erro no fim.
    if (/\bCode: \d+\. DB::Exception/.test(text.slice(-2000))) {
      throw clickhouseError(500, text.slice(-1000), null);
    }
    return text;
  };

  /** Uma leitura (SELECT/SHOW/DESCRIBE) em JSON, sem poder escrever e com as linhas limitadas. */
  const select = async <T = Record<string, unknown>>(
    sql: string,
    maxRows = 1000,
  ): Promise<ClickhouseResult<T>> => {
    const parse = (text: string) =>
      (text.trim()
        ? JSON.parse(text)
        : { meta: [], data: [], rows: 0 }) as ClickhouseResult<T>;
    const statement = sql.trim().replace(/;+\s*$/, '');
    assertClickhouseRead(statement);
    try {
      // readonly=2: não escreve nem muda o esquema, mas deixa pôr as outras definições.
      return parse(
        await send(
          statement,
          {
            readonly: 2,
            default_format: 'JSON',
            max_result_rows: maxRows,
            result_overflow_mode: 'break',
            max_execution_time: 60,
          },
          75_000,
        ),
      );
    } catch (error) {
      // Um utilizador já só de leitura (readonly=1 no perfil) não pode mudar definições.
      if (!cannotSetReadonly(error)) throw error;
      // Sem max_result_rows, o ClickHouse mandava a tabela inteira e só se cortava aqui
      // (memória do backend). Um SELECT/WITH vai dentro de um LIMIT, como no Postgres; os
      // SHOW/DESCRIBE não cabem numa subconsulta, mas são pequenos.
      const limited = /^(select|with)\b/i.test(statement)
        ? `SELECT * FROM (\n${statement}\n) LIMIT ${Math.max(1, Math.floor(maxRows))}`
        : statement;
      const result = parse(
        await send(limited, { default_format: 'JSON' }, 75_000),
      );
      return { ...result, data: result.data.slice(0, maxRows) };
    }
  };

  return {
    root,
    select,
    /** Qualquer instrução (DDL, INSERT, ALTER, KILL…). Devolve o texto da resposta. */
    execute: (sql: string, timeoutMs = 300_000) =>
      send(
        sql.trim().replace(/;+\s*$/, ''),
        { default_format: 'JSON' },
        timeoutMs,
      ),
    /** Uma leitura que devolve só o texto (SHOW CREATE …, SHOW ACCESS). */
    raw: async (sql: string) => {
      const statement = sql.trim().replace(/;+\s*$/, '');
      assertClickhouseRead(statement);
      return send(`${statement} FORMAT TSVRaw`, { readonly: 2 }, 60_000).catch(
        (error: unknown) => {
          if (!cannotSetReadonly(error)) throw error;
          return send(`${statement} FORMAT TSVRaw`, {}, 60_000);
        },
      );
    },
    version: async () => {
      const result = await select<{ version: string }>(
        'SELECT version() AS version',
      );
      const version = result.data[0]?.version;
      if (!version) throw new Error('O ClickHouse não disse a versão.');
      return version;
    },
    whoami: async () => {
      const result = await select<{ user: string; version: string }>(
        'SELECT currentUser() AS user, version() AS version',
      );
      return result.data[0];
    },
  };
}

export type ClickhouseClient = ReturnType<typeof createClickhouseClient>;

/** A versão instalada, para as atualizações ("25.8.2.29"). */
export function clickhouseVersion(
  baseUrl: string,
  user: string,
  password: string,
) {
  return createClickhouseClient(baseUrl, user, password).version();
}

/**
 * A correção mais recente da linha instalada do ClickHouse ("26.3" em 26.3.9.8). Cada mês sai
 * uma linha nova e cada uma traz mudanças incompatíveis: passar de linha (26.3 → 26.11) nunca
 * se oferece como atualização, fica para a recomendação do estudo (como no PostgreSQL). As tags
 * são "v26.10.7.24-stable" e "v26.3.77.6-lts", e saem correções de linhas antigas depois das novas.
 */
export function latestClickhouseRelease(
  installed: string,
): Promise<AppRelease | null> {
  const line = clickhouseLine(installed);
  return rememberRelease(
    `github:${CLICKHOUSE_REPOSITORY}:line:${line ?? 'any'}`,
    () => fetchClickhouseRelease(line),
  );
}

/** A linha de uma versão do ClickHouse: os dois primeiros números ("26.3"). */
export function clickhouseLine(version: string): string | null {
  return /^v?(\d+\.\d+)\./.exec(version.trim())?.[1] ?? null;
}

async function fetchClickhouseRelease(
  line: string | null,
): Promise<AppRelease | null> {
  const response = await fetch(
    `https://api.github.com/repos/${CLICKHOUSE_REPOSITORY}/releases?per_page=100`,
    { headers: githubHeaders(), signal: AbortSignal.timeout(15_000) },
  );
  if (!response.ok) throw new Error(`O GitHub respondeu ${response.status}`);
  const releases = (await response.json()) as {
    tag_name: string;
    html_url: string;
    prerelease: boolean;
    draft: boolean;
  }[];
  const best = releases
    .filter(
      (item) =>
        !item.prerelease &&
        !item.draft &&
        /-(stable|lts)$/i.test(item.tag_name),
    )
    .map((item) => ({
      version: cleanVersion(item.tag_name).replace(/-(stable|lts)$/i, ''),
      url: item.html_url,
    }))
    .filter((item) => !line || clickhouseLine(item.version) === line)
    .sort((a, b) => compareVersions(b.version, a.version))[0];
  return best ?? null;
}
