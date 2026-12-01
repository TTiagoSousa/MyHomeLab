/**
 * Ler uma coisa dentro de um CT (por SSH no host e "pct exec"), para quem não tem o
 * ServerCommandService à mão — ex.: a versão instalada de uma app que não a diz pela API
 * (VERSION_SOURCES). O ServerCommandService regista-se aqui ao arrancar. Só para leituras:
 * não fica no registo dos comandos nem tira snapshot.
 */
export type GuestReader = (
  serverId: string,
  vmid: number,
  script: string,
) => Promise<string>;

let reader: GuestReader | null = null;

export function registerGuestReader(next: GuestReader) {
  reader = next;
}

/** Corre `script` (sh) dentro do CT `vmid` do servidor e devolve a saída; falha se o código não for 0. */
export function readInGuest(
  serverId: string,
  vmid: number,
  script: string,
): Promise<string> {
  if (!reader) {
    return Promise.reject(
      new Error('Os comandos nos servidores não estão disponíveis.'),
    );
  }
  return reader(serverId, vmid, script);
}
