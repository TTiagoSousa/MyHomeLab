import type { ChatSessionMeta } from '../chatSessions';

/**
 * Ao fim de tantas voltas na mesma sessão do Claude Code, começa-se outra: o --resume
 * arrasta a conversa inteira (com os resultados das ferramentas), cada volta fica mais
 * lenta e cara, e a nova parte do histórico gravado, com teto (boundHistory).
 */
export const SESSION_MAX_TURNS = 30;

/**
 * A sessão a continuar (--resume) nesta volta: a gravada, ou nenhuma quando já leva
 * SESSION_MAX_TURNS voltas (aí a volta começa uma nova, com o histórico em texto).
 */
export function sessionToContinue(meta: ChatSessionMeta): ChatSessionMeta {
  if (meta.sessionId && (meta.turns ?? 0) >= SESSION_MAX_TURNS) {
    return { ...meta, sessionId: undefined, syncedAt: undefined, turns: 0 };
  }
  return meta;
}
