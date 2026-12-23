/**
 * Instância em espera: uma cópia posta a correr ao lado do original (ex.: reposta do
 * PBS) fica assim, para não fazer nada lá fora (workflows, disparos, regras do email,
 * sincronizações, verificações…) enquanto o original ainda corre. Os agendadores perguntam
 * `instanceActive()` antes de cada volta; o que se faz uma vez ao arrancar (retomar o que
 * ficou a meio) espera pela ativação com `deferUntilActive()`.
 *
 * O estado vive em memória (lido da base ao arrancar e mudado em Admin), para os
 * agendadores não irem à base de cada vez.
 */

/** A linha guardada na base (InstanceMode). */
export interface InstanceModeRow {
  standby: boolean;
  changedAt: Date;
}

/** Em espera? Vale a última escolha feita em Admin (sem linha, ativa). */
export function decideStandby(row: InstanceModeRow | null): boolean {
  return row?.standby ?? false;
}

let standby = false;
const waiting: Array<() => unknown> = [];

/** Pode correr trabalho sozinho? (false = em espera) */
export function instanceActive(): boolean {
  return !standby;
}

/**
 * Para o que corre uma vez ao arrancar: em espera, guarda `start` para quando a
 * instância for ativada e devolve true (quem chama sai logo); ativa, devolve false.
 */
export function deferUntilActive(start: () => unknown): boolean {
  if (!standby) return false;
  waiting.push(start);
  return true;
}

/** Muda o estado; ao passar a ativa, corre o que estava à espera. */
export function setInstanceStandby(value: boolean): void {
  const wasStandby = standby;
  standby = value;
  if (!wasStandby || value) return;
  for (const start of waiting.splice(0)) {
    void Promise.resolve()
      .then(start)
      .catch(() => undefined);
  }
}
