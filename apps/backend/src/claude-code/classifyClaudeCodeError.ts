import type { ClaudeCodeErrorCode } from './claudeCode.runner';

/**
 * Que falha foi, pelo texto do Claude Code. O texto pode ser a resposta do próprio
 * modelo, que fala de "OAuth" ou "authentication" a propósito de qualquer coisa: só
 * contam as mensagens do CLI e da API (sessão em falta, token expirado/revogado, 401).
 */
export function classifyClaudeCodeError(text: string): ClaudeCodeErrorCode {
  if (/no conversation found/i.test(text)) return 'SESSION_LOST';
  if (
    /not logged in|please run \/login|invalid api key|oauth token (has )?(expired|been revoked|revoked)|"type":\s*"authentication_error"|api error:\s*401\b/i.test(
      text,
    )
  )
    return 'NOT_LOGGED_IN';
  if (/usage limit|rate limit|limit reached|out of extra usage/i.test(text))
    return 'LIMIT';
  return 'FAILED';
}
