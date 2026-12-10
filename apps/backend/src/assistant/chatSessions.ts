import { mkdir, readFile, rm, writeFile } from 'fs/promises';
import { homedir } from 'os';
import { join } from 'path';

/** Como o Jarvis trata o que pede o sim dele nesta conversa (o seletor do chat). */
export type PermissionMode = 'ask' | 'auto';

/**
 * O que fica de uma conversa entre mensagens, como uma sessão do Claude Code: o id da
 * sessão (o --resume), até onde o histórico já lá está, o modo das permissões e o que
 * ele disse para não perguntar mais.
 */
export interface ChatSessionMeta {
  sessionId?: string;
  /** A hora da última mensagem que a sessão já tem (as seguintes vão no pedido). */
  syncedAt?: string;
  mode?: PermissionMode;
  /** As regras "Sim, e não perguntes mais isto" (ex.: "server_run_command:apt-get"). */
  allow?: string[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A pasta das sessões: CHAT_SESSIONS_DIR, ou ~/.myhomelab/chat-sessions. */
const root = () =>
  process.env.CHAT_SESSIONS_DIR ??
  join(homedir(), '.myhomelab', 'chat-sessions');

/** A pasta de uma conversa (o cwd do Claude Code dela). Só ids de conversa válidos. */
export function sessionDir(conversationId: string): string {
  if (!UUID.test(conversationId)) {
    throw new Error('Conversa inválida para uma sessão.');
  }
  return join(root(), conversationId.toLowerCase());
}

const metaFile = (conversationId: string) =>
  join(sessionDir(conversationId), 'session.json');

export async function readSession(
  conversationId: string,
): Promise<ChatSessionMeta> {
  try {
    return JSON.parse(
      await readFile(metaFile(conversationId), 'utf8'),
    ) as ChatSessionMeta;
  } catch {
    return {};
  }
}

export async function writeSession(
  conversationId: string,
  patch: Partial<ChatSessionMeta>,
): Promise<ChatSessionMeta> {
  const next = { ...(await readSession(conversationId)), ...patch };
  await mkdir(sessionDir(conversationId), { recursive: true });
  await writeFile(metaFile(conversationId), JSON.stringify(next), {
    mode: 0o600,
  });
  return next;
}

/** A conversa foi apagada: a sessão vai com ela. */
export async function dropSession(conversationId: string): Promise<void> {
  if (!UUID.test(conversationId)) return;
  await rm(sessionDir(conversationId), { recursive: true, force: true }).catch(
    () => undefined,
  );
}
