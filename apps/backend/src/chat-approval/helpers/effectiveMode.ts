import type {
  ChatSessionMeta,
  PermissionMode,
} from 'src/assistant/chatSessions';

/** Quanto tempo o modo Auto fica ligado de cada vez (depois volta a Perguntar). */
export const AUTO_MODE_MS = 8 * 60 * 60_000;

/**
 * O modo que vale agora nesta conversa. O Auto tem prazo (autoUntil): passado, volta a
 * Perguntar sem ninguém ter de o desligar — assim não fica esquecido ligado de um dia
 * para o outro. Um Auto antigo, sem prazo, também já acabou.
 */
export function effectiveMode(
  session: Pick<ChatSessionMeta, 'mode' | 'autoUntil'>,
  now = Date.now(),
): { mode: PermissionMode; autoUntil: string | null } {
  if (session.mode !== 'auto' || !session.autoUntil) {
    return { mode: 'ask', autoUntil: null };
  }
  const until = new Date(session.autoUntil).getTime();
  if (!Number.isFinite(until) || until <= now) {
    return { mode: 'ask', autoUntil: null };
  }
  return { mode: 'auto', autoUntil: session.autoUntil };
}
