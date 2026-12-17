/**
 * Instância em espera: um espelho reposto de um backup arranca assim, para não fazer
 * nada lá fora (workflows, disparos, regras do email, sincronizações, backups,
 * verificações…) enquanto o original ainda corre. Os agendadores perguntam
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

/** A hora do INSTANCE_STANDBY_SINCE do .env (escrita pelo restore.sh), ou null. */
export function standbySinceFromEnv(
  value = process.env.INSTANCE_STANDBY_SINCE,
): Date | null {
  const text = value?.trim().replace(/^"(.*)"$/, '$1');
  if (!text) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Em espera? Uma reposição (INSTANCE_STANDBY_SINCE) ganha a qualquer mudança anterior a
 * ela — a linha da base veio do backup, com a escolha do original. Depois disso, vale a
 * última escolha feita em Admin.
 */
export function decideStandby(
  since: Date | null,
  row: InstanceModeRow | null,
): boolean {
  if (since && (!row || row.changedAt.getTime() < since.getTime())) return true;
  return row?.standby ?? false;
}

let standby = standbySinceFromEnv() !== null;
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
