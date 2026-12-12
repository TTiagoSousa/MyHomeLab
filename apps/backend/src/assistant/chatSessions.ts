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
  /** Quantas voltas já leva esta sessão (ao fim de SESSION_MAX_TURNS começa outra). */
  turns?: number;
  mode?: PermissionMode;
  /** Até quando vale o modo Auto (ISO); depois volta a Perguntar sozinho. */
  autoUntil?: string;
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

/**
 * As escritas de cada sessão, uma de cada vez: ler-juntar-gravar ao mesmo tempo (o modo
 * e uma regra "não perguntes mais", por exemplo) perdia uma das duas.
 */
const writing = new Map<string, Promise<unknown>>();

export function writeSession(
  conversationId: string,
  patch: Partial<ChatSessionMeta>,
): Promise<ChatSessionMeta> {
  const previous = writing.get(conversationId) ?? Promise.resolve();
  const next = previous
    .catch(() => undefined)
    .then(async () => {
      const merged = { ...(await readSession(conversationId)), ...patch };
      await mkdir(sessionDir(conversationId), { recursive: true });
      await writeFile(metaFile(conversationId), JSON.stringify(merged), {
        mode: 0o600,
      });
      return merged;
    });
  writing.set(conversationId, next);
  void next
    .catch(() => undefined)
    .then(() => {
      if (writing.get(conversationId) === next) writing.delete(conversationId);
    });
  return next;
}

/**
 * O ficheiro da sessão que o próprio Claude Code grava (o histórico do --resume):
 * <config>/projects/<cwd com tudo o que não é letra ou número trocado por "-">/<id>.jsonl.
 * Só com um id de sessão válido (nunca um caminho).
 */
export function claudeTranscriptFile(
  conversationId: string,
  sessionId: string,
): string | null {
  if (!UUID.test(sessionId)) return null;
  const config = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude');
  const project = sessionDir(conversationId).replace(/[^a-zA-Z0-9]/g, '-');
  return join(config, 'projects', project, `${sessionId.toLowerCase()}.jsonl`);
}

/** A conversa foi apagada: a sessão vai com ela (a pasta e o histórico do Claude Code). */
export async function dropSession(conversationId: string): Promise<void> {
  if (!UUID.test(conversationId)) return;
  const { sessionId } = await readSession(conversationId);
  const transcript = sessionId
    ? claudeTranscriptFile(conversationId, sessionId)
    : null;
  if (transcript) await rm(transcript, { force: true }).catch(() => undefined);
  await rm(sessionDir(conversationId), { recursive: true, force: true }).catch(
    () => undefined,
  );
}
