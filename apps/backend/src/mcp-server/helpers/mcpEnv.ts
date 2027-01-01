import { decryptToken, encryptToken } from 'src/utils/crypto/token-cipher';

/** As variáveis de um MCP local, cifradas juntas (podem ter segredos). */
export const encodeMcpEnv = (env: Record<string, string>): string | null =>
  Object.keys(env).length ? encryptToken(JSON.stringify(env)) : null;

export const decodeMcpEnv = (stored: string | null): Record<string, string> =>
  stored ? (JSON.parse(decryptToken(stored)) as Record<string, string>) : {};

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MAX_KEYS = 30;
const VALUE_MAX = 4000;

/** As variáveis como vieram da página, ou null se alguma não serve. */
export function validMcpEnv(input: unknown): Record<string, string> | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const entries = Object.entries(input as Record<string, unknown>);
  if (entries.length > MAX_KEYS) return null;
  const ok = entries.every(
    ([key, value]) =>
      NAME.test(key) && typeof value === 'string' && value.length <= VALUE_MAX,
  );
  return ok ? (Object.fromEntries(entries) as Record<string, string>) : null;
}
