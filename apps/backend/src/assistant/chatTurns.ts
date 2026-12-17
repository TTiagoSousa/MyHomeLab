/**
 * As voltas do chat que estão a correr, por conversa (na memória do backend). Servem
 * para três coisas:
 * - uma conversa só tem uma volta de cada vez: a mensagem que ele escreve enquanto a
 *   equipa trabalha não abre outra volta, entra nesta (inbox) e os agentes leem-na no
 *   passo seguinte, em vez de duas equipas a responder por cima uma da outra;
 * - o mesmo envio repetido (a mesma `requestId`, ex.: um duplo clique ou um reenvio do
 *   browser) não corre duas vezes: recebe a resposta do primeiro;
 * - o "Parar" e o estado que a página mostra ("na fila", o que a equipa está a fazer).
 */
import { LiveInput } from 'src/claude-code/liveInput';
import { LiveTranscript } from './liveTranscript';

/** Uma mensagem dele escrita enquanto a volta corre. */
export interface TurnMessage {
  id: string;
  text: string;
  at: Date;
  /** Os agentes que já a leram (a página mostra "lida por …"). */
  seenBy: string[];
  /** O Jarvis (o agente de topo) já a leu: responde-lhe na resposta desta volta. */
  seenByTop: boolean;
  /** Já teve resposta (ou foi entregue a uma ronda que lhe responde). */
  handled: boolean;
  /** Foi pelo stdin do Claude Code do Jarvis (ele lê-a entre dois passos, na mesma resposta). */
  native?: boolean;
}

export interface ChatTurn<T = unknown> {
  userId: string;
  conversationId: string;
  requestId?: string;
  controller: AbortController;
  startedAt: Date;
  /** Posição na fila do Claude Code: 0 = a correr, null = ainda não pediu vez. */
  queuePosition: number | null;
  /** O que a equipa já fez nesta volta (a mesma lista que fica gravada com a resposta). */
  actions: string[];
  /** O que ele escreveu entretanto (os agentes leem-no com o resultado da ferramenta seguinte). */
  inbox: TurnMessage[];
  /** Os passos ao vivo (texto, ferramentas, resultados), como no Claude Code. */
  live: LiveTranscript;
  /** O stdin do Claude Code do Jarvis: as mensagens a meio entram por aqui. */
  input: LiveInput;
  /** A resposta, quando acabar (para um envio repetido com a mesma requestId). */
  result?: Promise<T>;
}

/** Quanto tempo se lembra de um envio acabado (para os repetidos). */
const DONE_TTL_MS = 10 * 60_000;

const running = new Map<string, ChatTurn>();
const byRequest = new Map<
  string,
  { userId: string; result: Promise<unknown>; at: number }
>();

/** A volta que está a correr nesta conversa, se houver. */
export function runningTurn(conversationId: string): ChatTurn | null {
  return running.get(conversationId) ?? null;
}

/** Se ele tem alguma volta do chat a correr, em qualquer conversa. */
export function userHasRunningTurn(userId: string): boolean {
  for (const turn of running.values()) {
    if (turn.userId === userId) return true;
  }
  return false;
}

/**
 * Começa uma volta na conversa. Null quando já há uma a correr (a mensagem nova não
 * entra). O fim é com `finishTurn`, sempre.
 */
export function beginTurn(
  userId: string,
  conversationId: string,
  requestId?: string,
): ChatTurn | null {
  if (running.has(conversationId)) return null;
  const turn: ChatTurn = {
    userId,
    conversationId,
    requestId,
    controller: new AbortController(),
    startedAt: new Date(),
    queuePosition: null,
    actions: [],
    inbox: [],
    live: new LiveTranscript(),
    input: new LiveInput(),
  };
  // O eco de uma mensagem a meio: o Jarvis já a leu (a página mostra "lida").
  turn.live.onHeard = (text) => {
    const heard = turn.inbox.find(
      (entry) => entry.native && !entry.seenByTop && entry.text === text,
    );
    if (!heard) return;
    heard.seenByTop = true;
    if (!heard.seenBy.includes('Jarvis')) heard.seenBy.push('Jarvis');
  };
  running.set(conversationId, turn);
  return turn;
}

/** Guarda a resposta de um envio, para um repetido com a mesma requestId a receber. */
export function rememberRequest(
  userId: string,
  requestId: string,
  result: Promise<unknown>,
  now = Date.now(),
): void {
  for (const [key, entry] of byRequest) {
    if (now - entry.at > DONE_TTL_MS) byRequest.delete(key);
  }
  byRequest.set(requestId, { userId, result, at: now });
  result.catch(() => byRequest.delete(requestId));
}

/** A resposta de um envio que já chegou (a correr ou acabado há pouco), deste utilizador. */
export function repeatedRequest(
  userId: string,
  requestId: string | undefined,
  now = Date.now(),
): Promise<unknown> | null {
  if (!requestId) return null;
  const entry = byRequest.get(requestId);
  if (!entry || entry.userId !== userId || now - entry.at > DONE_TTL_MS) {
    return null;
  }
  return entry.result;
}

export function finishTurn(turn: ChatTurn): void {
  if (running.get(turn.conversationId) === turn) {
    running.delete(turn.conversationId);
  }
}

/** O "Parar": cancela a volta desta conversa (só a do próprio). False se não havia. */
export function stopTurn(userId: string, conversationId: string): boolean {
  const turn = running.get(conversationId);
  if (!turn || turn.userId !== userId) return false;
  turn.controller.abort();
  return true;
}
