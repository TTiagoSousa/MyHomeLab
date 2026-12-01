import {
  AppRelease,
  cleanVersion,
  compareVersions,
  ReleaseNote,
  rememberRelease,
} from 'src/integrations/releases';

// O PostgreSQL não publica releases no GitHub (o postgres/postgres é só um espelho, sem
// releases nem issues). As versões vêm da lista oficial (postgresql.org/versions.json:
// uma linha por major com a última minor) e as notas das páginas das notas de cada versão
// (postgresql.org/docs/release/<versão>/).
// Uma atualização é só a minor mais recente da MESMA major (17.5 → 17.12): uma major nova
// (17 → 18) pede pg_upgrade ou dump/restore e nunca é oferecida como atualização — só se
// diz nas notas que existe.

export const POSTGRES_VERSIONS_URL = 'https://www.postgresql.org/versions.json';

export const postgresNotesUrl = (version: string) =>
  `https://www.postgresql.org/docs/release/${version}/`;

export interface PostgresMajor {
  major: string;
  latestMinor: string;
  current?: boolean;
  supported?: boolean;
  eolDate?: string;
  relDate?: string;
}

/** A major de uma versão: "17.5" → "17"; antes da 10 era a dois números ("9.6.24" → "9.6"). */
export function postgresMajor(version: string): string {
  const parts = cleanVersion(version).split('.');
  return Number(parts[0]) >= 10 ? parts[0] : parts.slice(0, 2).join('.');
}

/** A minor de uma versão dentro da major: "17.5" → 5; "9.6.24" → 24. */
const postgresMinor = (version: string) =>
  Number(
    cleanVersion(version).split('.')[
      Number(postgresMajor(version)) >= 10 ? 1 : 2
    ] ?? 0,
  ) || 0;

/** A versão mais recente da major instalada, pela lista oficial (null se a major não estiver lá). */
export function pickPostgresRelease(
  majors: PostgresMajor[],
  installed: string,
): AppRelease | null {
  const major = postgresMajor(installed);
  const row = majors.find((item) => item.major === major);
  if (!row || !/^\d+$/.test(String(row.latestMinor))) return null;
  const version = `${row.major}.${row.latestMinor}`;
  return { version, url: postgresNotesUrl(version) };
}

/** A major mais recente que existe e é mais nova do que a instalada (null se não houver). */
export function newerPostgresMajor(
  majors: PostgresMajor[],
  installed: string,
): PostgresMajor | null {
  return (
    majors
      .filter(
        (item) =>
          item.supported !== false &&
          compareVersions(item.major, postgresMajor(installed)) > 0,
      )
      .sort((a, b) => compareVersions(b.major, a.major))[0] ?? null
  );
}

async function fetchPostgresMajors(): Promise<PostgresMajor[]> {
  const response = await fetch(POSTGRES_VERSIONS_URL, {
    headers: { Accept: 'application/json', 'User-Agent': 'MyHomeLab' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`O postgresql.org respondeu ${response.status}`);
  }
  const majors = (await response.json()) as PostgresMajor[];
  if (!Array.isArray(majors)) {
    throw new Error('O postgresql.org não devolveu a lista das versões.');
  }
  return majors;
}

/** A minor mais recente da major instalada (com a cache de uma hora das releases). */
export function latestPostgresRelease(
  installed: string,
): Promise<AppRelease | null> {
  return rememberRelease(`postgresql:${postgresMajor(installed)}`, async () =>
    pickPostgresRelease(await fetchPostgresMajors(), installed),
  );
}

const ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

/** O texto das notas de uma versão, a partir da página (só o conteúdo, sem a navegação). */
export function postgresNotesText(html: string): string {
  const start = html.search(/<div class="sect1"/);
  if (start < 0) return '';
  const rest = html.slice(start);
  const end = rest.search(/<div class="navfooter"/);
  return (end >= 0 ? rest.slice(0, end) : rest)
    .replace(/<a [^>]*class="id_link"[^>]*>.*?<\/a>/g, '')
    .replace(/<div class="toc">[\s\S]*?<\/div>/, '')
    .replace(/<h[23][^>]*>/g, '\n## ')
    .replace(/<li[^>]*>/g, '\n- ')
    .replace(/<\/(p|h[1-6]|li|ul|div)>|<br\s*\/?>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#\d+|[a-z]+);/g, (entity: string, name: string) =>
      name.startsWith('#')
        ? String.fromCharCode(Number(name.slice(1)))
        : (ENTITIES[name] ?? entity),
    )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n\s*/g, '\n\n')
    .replace(/\n- \n+/g, '\n- ')
    .trim();
}

/** As versões entre `from` (exclusive) e `to` (inclusive), da mesma major: "17.5"→"17.8" dá 17.6, 17.7, 17.8. */
export function postgresVersionsBetween(from: string, to: string): string[] {
  const major = postgresMajor(to);
  if (postgresMajor(from) !== major) return [cleanVersion(to)];
  const versions: string[] = [];
  for (
    let minor = postgresMinor(from) + 1;
    minor <= postgresMinor(to);
    minor++
  ) {
    versions.push(`${major}.${minor}`);
  }
  return versions.slice(-30);
}

/**
 * As notas de cada versão entre a instalada e a nova (como o releaseHistory das apps com
 * releases), lidas das páginas do postgresql.org. Uma página que falhe fica com o link.
 */
export async function postgresReleaseHistory(
  from: string,
  to: string,
): Promise<ReleaseNote[]> {
  const notes = await Promise.all(
    postgresVersionsBetween(from, to).map(async (version) => {
      const url = postgresNotesUrl(version);
      const response = await fetch(url, {
        headers: { 'User-Agent': 'MyHomeLab' },
        signal: AbortSignal.timeout(20_000),
      }).catch(() => null);
      const text = response?.ok ? postgresNotesText(await response.text()) : '';
      const date =
        /Release date:\s*(\d{4}-\d{2}-\d{2})/.exec(text)?.[1] ?? null;
      return {
        version,
        url,
        publishedAt: date,
        body: text || `(não consegui ler as notas; estão em ${url})`,
      };
    }),
  );
  const majors = await fetchPostgresMajors().catch(() => []);
  const newer = newerPostgresMajor(majors, to);
  if (newer && notes.length) {
    const last = notes[notes.length - 1];
    last.body += `\n\n(Há uma major mais recente, a ${newer.major}.${newer.latestMinor}: não faz parte desta atualização. Uma major nova pede pg_upgrade ou dump/restore e só se faz com o sim dele, à parte.)`;
  }
  return notes;
}

/** O que o estudo diz no lugar das issues (o PostgreSQL não as tem no GitHub). */
export const POSTGRES_ISSUES_NOTE =
  'O PostgreSQL não usa issues no GitHub: os problemas conhecidos de uma minor estão nas notas da versão seguinte e na lista pgsql-bugs (https://www.postgresql.org/list/pgsql-bugs/). As minors só trazem correções (sem dump/restore), mas lê a secção "Migration to Version" de cada uma (REINDEX, passos à mão). Se não conseguires ler a lista, diz no estudo que ficou por ver.';
