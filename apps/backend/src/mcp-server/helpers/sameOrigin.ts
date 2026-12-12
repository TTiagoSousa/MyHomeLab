/**
 * Os dois endereços apontam para o mesmo sítio (protocolo, host e porta)? Um endereço
 * que não se lê conta como outro sítio.
 */
export function sameOrigin(a: string, b: string): boolean {
  try {
    return new URL(a.trim()).origin === new URL(b.trim()).origin;
  } catch {
    return false;
  }
}
