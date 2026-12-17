import { ApiTokenScope } from 'src/generated/prisma/client/client';

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** O que nunca se faz com um token: criar tokens, a cópia completa da instância e atualizar o sistema. */
const ALWAYS_BLOCKED = [
  /^\/api-tokens(?:\/|$)/,
  /^\/backups\/instance(?:\/|$)/,
  /^\/system\/update(?:\/|$)/,
];
const BLOCKED_WRITES = [
  /^\/auth(?:\/|$)/,
  /^\/user(?:\/|$)/,
  /^\/instance(?:\/|$)/,
];

/**
 * O caminho como o router o compara: o Express não distingue maiúsculas e aceita "%xx"
 * e barras repetidas, por isso as regras comparam contra a forma normalizada.
 */
export function normalizeApiPath(path: string): string {
  let decoded = path.split('?')[0];
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // Um "%" partido fica como está: o router também não o decifra.
  }
  return decoded.replace(/\/{2,}/g, '/').toLowerCase();
}

/**
 * Porque é que este pedido não passa com um token deste âmbito, ou null. O READ só lê;
 * o FULL faz o que o utilizador faz no site, menos gerir tokens, sessões e contas.
 */
export function apiTokenRefusal(
  scope: ApiTokenScope,
  method: string,
  path: string,
): string | null {
  const verb = method.toUpperCase();
  const normalized = normalizeApiPath(path);
  if (ALWAYS_BLOCKED.some((rule) => rule.test(normalized))) {
    return 'Isto faz-se só no site, com a sessão iniciada.';
  }
  if (READ_METHODS.has(verb)) return null;
  if (scope === ApiTokenScope.READ) {
    return 'Este token é só de leitura.';
  }
  if (BLOCKED_WRITES.some((rule) => rule.test(normalized))) {
    return 'Com um token não se mexe em sessões nem em contas.';
  }
  return null;
}
