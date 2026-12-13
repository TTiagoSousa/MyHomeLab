/**
 * A chave de uma base de dados nos resultados dos pings (PingResult) e nos avisos:
 * "db:<id da app>:<nome da base>". O diagrama da Estrutura lê as bases daqui.
 */
export const DATABASE_KEY_PREFIX = 'db:';

export const databaseKey = (accountId: string, name: string) =>
  `${DATABASE_KEY_PREFIX}${accountId}:${name}`;

/** "db:<app>:<base>" → { accountId, name }; outra chave → null. O nome pode ter dois pontos. */
export function parseDatabaseKey(key: string) {
  if (!key.startsWith(DATABASE_KEY_PREFIX)) return null;
  const rest = key.slice(DATABASE_KEY_PREFIX.length);
  const colon = rest.indexOf(':');
  if (colon <= 0 || colon === rest.length - 1) return null;
  return { accountId: rest.slice(0, colon), name: rest.slice(colon + 1) };
}
