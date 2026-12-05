const HIDDEN = '[removido]';

/** Uma chave privada inteira (PEM), mesmo cortada no fim. */
const PRIVATE_KEY =
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g;

/** "Bearer <token>", "Basic <…>", "Token <…>". */
const AUTH_HEADER = /\b(Bearer|Basic|Token)\s+[A-Za-z0-9._~+/=-]{8,}/gi;

/** Um JWT (três partes em base64url separadas por pontos). */
const JWT = /\beyJ[\w-]{5,}\.[\w-]{5,}\.[\w-]{5,}/g;

/** chave=valor ou chave: valor, com uma chave que soa a segredo. */
const SECRET_PAIR =
  /\b([\w.-]*(?:password|passwd|pwd|secret|token|api[_-]?key|apikey|access[_-]?key|private[_-]?key|credential|senha|contrase(?:ñ|n)a)[\w.-]*)(["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;&]+)/gi;

/** Hexadecimal comprido (chaves, hashes de tokens). */
const LONG_HEX = /\b[0-9a-f]{32,}\b/gi;

/** Base64 comprido com letras grandes, pequenas e números (chaves de API, tokens). */
const LONG_BASE64 = /[A-Za-z0-9+_-]{40,}={0,2}/g;

const looksRandom = (text: string) =>
  /[a-z]/.test(text) && /[A-Z]/.test(text) && /\d/.test(text);

/**
 * Tira de um texto do registo dos agentes o que parece um segredo: pares chave=valor com
 * uma chave de password, segredo, token ou chave de API, tokens Bearer, JWT, chaves
 * privadas e hexadecimal ou base64 comprido. O registo fica 30 dias e mostra-se na
 * página; um segredo que um agente leu não fica lá.
 */
export function redactSecrets(text: string): string {
  return text
    .replace(PRIVATE_KEY, '[chave privada removida]')
    .replace(AUTH_HEADER, (_match, kind: string) => `${kind} ${HIDDEN}`)
    .replace(JWT, HIDDEN)
    .replace(
      SECRET_PAIR,
      (_match, key: string, separator: string) => `${key}${separator}${HIDDEN}`,
    )
    .replace(LONG_HEX, HIDDEN)
    .replace(LONG_BASE64, (match) => (looksRandom(match) ? HIDDEN : match));
}
