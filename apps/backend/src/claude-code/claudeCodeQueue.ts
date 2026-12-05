/**
 * A vez de cada trabalho no Claude Code: cada um lança processos `claude` (o agente e os
 * subagentes dele), que gastam centenas de MB. Por utilizador correm no máximo `max` ao
 * mesmo tempo; os outros esperam pela vez.
 *
 * O chat passa à frente: uma conversa (ele está à espera) entra antes dos disparos,
 * estudos e workflows que estejam na fila, e com `max` ≥ 2 uma vaga fica sempre livre
 * para ele (o trabalho de fundo usa no máximo `max - 1`). Entre trabalhos da mesma
 * prioridade, a ordem de chegada.
 *
 * Só entra na fila o trabalho de topo: os subagentes de um trabalho que já tem vez correm dentro dela. Se esperassem,
 * um chefe à espera do subagente nunca largava a vez — ficava tudo preso.
 */
export type TurnPriority = 'chat' | 'background';

export interface TurnOptions {
  /** 'chat' passa à frente do trabalho de fundo; por omissão 'background'. */
  priority?: TurnPriority;
  /** O que é (aparece a quem fica à espera: "estou ocupado com …"). */
  label?: string;
  /** Quanto pode esperar pela vez; depois desiste com um TurnBusyError. */
  waitMs?: number;
  /** Cancelado enquanto espera: sai da fila. */
  signal?: AbortSignal;
  /** A posição na fila (1 = a próxima) sempre que muda; 0 quando arranca. */
  onPosition?: (position: number) => void;
}

/** Esperou demasiado pela vez: diz com o que está ocupado. */
export class TurnBusyError extends Error {
  constructor(readonly busyWith: string[]) {
    super(
      `Estou ocupado com ${busyWith.length ? busyWith.join(' e ') : 'outro trabalho'} — tenta daqui a pouco.`,
    );
  }
}

/** Cancelado (o "Parar") antes de ter vez. */
export class TurnAbortedError extends Error {
  constructor() {
    super('Parado antes de começar.');
  }
}

interface Waiter {
  priority: TurnPriority;
  label: string;
  start: () => void;
  onPosition?: (position: number) => void;
}

interface Running {
  priority: TurnPriority;
  label: string;
}

interface Line {
  limit: number;
  running: Running[];
  waiting: Waiter[];
}

const lines = new Map<string, Line>();

const lineOf = (key: string, limit: number): Line => {
  let line = lines.get(key);
  if (!line) {
    line = { limit, running: [], waiting: [] };
    lines.set(key, line);
  }
  line.limit = limit;
  return line;
};

/** Há vaga para este trabalho? O de fundo deixa uma vaga para o chat (com `max` ≥ 2). */
const fits = (line: Line, priority: TurnPriority) => {
  if (line.running.length >= line.limit) return false;
  if (priority === 'chat' || line.limit < 2) return true;
  const background = line.running.filter(
    (entry) => entry.priority === 'background',
  ).length;
  return background < line.limit - 1;
};

/** Arranca quem já cabe, pela ordem da fila, e avisa os outros da posição nova. */
const pump = (key: string, line: Line) => {
  for (let index = 0; index < line.waiting.length;) {
    const waiter = line.waiting[index];
    if (fits(line, waiter.priority)) {
      line.waiting.splice(index, 1);
      waiter.start();
    } else index += 1;
  }
  line.waiting.forEach((waiter, index) => waiter.onPosition?.(index + 1));
  if (!line.running.length && !line.waiting.length) lines.delete(key);
};

/** Corre `work` quando houver vez; a vez fica livre no fim, mesmo com erro. */
export async function inTurn<T>(
  key: string,
  max: number,
  work: () => Promise<T>,
  options: TurnOptions = {},
): Promise<T> {
  const line = lineOf(key, Math.max(1, max));
  const priority = options.priority ?? 'background';
  const entry: Running = { priority, label: options.label ?? 'outro trabalho' };
  if (options.signal?.aborted) throw new TurnAbortedError();

  // Só arranca já se ninguém da mesma prioridade (ou mais alta) estiver à frente.
  const ahead =
    priority === 'chat'
      ? line.waiting.some((waiter) => waiter.priority === 'chat')
      : line.waiting.length > 0;
  if (!ahead && fits(line, priority)) {
    line.running.push(entry);
  } else {
    await new Promise<void>((resolve, reject) => {
      let timer: NodeJS.Timeout | undefined;
      const leave = () => {
        clearTimeout(timer);
        options.signal?.removeEventListener('abort', onAbort);
        const at = line.waiting.indexOf(waiter);
        if (at >= 0) line.waiting.splice(at, 1);
        pump(key, line);
      };
      const onAbort = () => {
        leave();
        reject(new TurnAbortedError());
      };
      const waiter: Waiter = {
        priority,
        label: entry.label,
        onPosition: options.onPosition,
        start: () => {
          clearTimeout(timer);
          options.signal?.removeEventListener('abort', onAbort);
          line.running.push(entry);
          resolve();
        },
      };
      // O chat entra antes do primeiro trabalho de fundo à espera.
      const firstBackground = line.waiting.findIndex(
        (other) => other.priority === 'background',
      );
      if (priority === 'chat' && firstBackground >= 0) {
        line.waiting.splice(firstBackground, 0, waiter);
      } else line.waiting.push(waiter);
      options.signal?.addEventListener('abort', onAbort, { once: true });
      if (options.waitMs !== undefined) {
        timer = setTimeout(() => {
          const busyWith = [
            ...new Set(line.running.map((running) => running.label)),
          ];
          leave();
          reject(new TurnBusyError(busyWith));
        }, options.waitMs);
      }
      line.waiting.forEach((other, index) => other.onPosition?.(index + 1));
    });
  }
  options.onPosition?.(0);
  try {
    return await work();
  } finally {
    const at = line.running.indexOf(entry);
    if (at >= 0) line.running.splice(at, 1);
    pump(key, line);
  }
}

/** Quantos correm e quantos esperam (para a página Definições → IA e o chat). */
export function turnState(key: string): {
  running: number;
  waiting: number;
  waitingChat: number;
  busyWith: string[];
} {
  const line = lines.get(key);
  return {
    running: line?.running.length ?? 0,
    waiting: line?.waiting.length ?? 0,
    waitingChat:
      line?.waiting.filter((waiter) => waiter.priority === 'chat').length ?? 0,
    busyWith: [...new Set(line?.running.map((entry) => entry.label) ?? [])],
  };
}
