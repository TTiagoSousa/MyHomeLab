/**
 * O sinal de cada execução que este processo está a avançar: cancelar uma execução aborta
 * o passo que está a correr (um agente pára, um pedido HTTP corta), em vez de o deixar ir
 * até ao fim a gastar.
 */
const controllers = new Map<string, AbortController>();

/** Abre o sinal da execução; `release` fecha-o no fim da volta do motor. */
export function openRunSignal(runId: string) {
  const controller = new AbortController();
  controllers.set(runId, controller);
  return {
    signal: controller.signal,
    release: () => {
      if (controllers.get(runId) === controller) controllers.delete(runId);
    },
  };
}

/** Aborta os passos a correr destas execuções (as que não estão a correr aqui ignoram-se). */
export function abortRuns(runIds: string[]) {
  for (const id of runIds) controllers.get(id)?.abort();
}
