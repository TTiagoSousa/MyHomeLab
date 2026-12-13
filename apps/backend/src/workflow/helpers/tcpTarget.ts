/** As portas por omissão das bases de dados que não falam HTTP. */
const DEFAULT_PORTS: Record<string, number> = {
  postgres: 5432,
  postgresql: 5432,
  mysql: 3306,
  mariadb: 3306,
  mongodb: 27017,
  redis: 6379,
  clickhouse: 9000,
  tcp: 0,
};

/**
 * O "host:porta" de uma app que não fala HTTP (uma base de dados ligada com
 * "postgres://host:porta/base"), para o passo "Ping" a testar por TCP. Sem esquema
 * conhecido ou sem porta, não há o que testar.
 */
export function tcpTarget(address: string | null): string | null {
  const value = address?.trim();
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const scheme = url.protocol.replace(/:$/, '').toLowerCase();
  if (!(scheme in DEFAULT_PORTS) || !url.hostname) return null;
  const port = Number(url.port) || DEFAULT_PORTS[scheme];
  return port ? `${url.hostname}:${port}` : null;
}
