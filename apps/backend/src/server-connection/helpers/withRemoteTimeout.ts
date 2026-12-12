/** O que o `timeout` do coreutils devolve quando cortou o comando (124) ou o matou (137). */
export const REMOTE_TIMEOUT_CODES = [124, 137];

/**
 * O comando embrulhado no `timeout` do próprio servidor, na shell de login (a mesma que o
 * SSH usaria). Fechar a ligação ao fim do tempo não parava o comando lá: continuava a
 * correr sem ninguém ver. Assim é o servidor que o termina (e, se não acabar, mata-o 5 s
 * depois). Sem `timeout` no servidor corre como antes.
 */
export function withRemoteTimeout(command: string, seconds: number): string {
  const quoted = `'${command.replace(/'/g, `'\\''`)}'`;
  const shell = '"${SHELL:-/bin/sh}"';
  return `if command -v timeout >/dev/null 2>&1; then exec timeout -k 5 ${seconds} ${shell} -c ${quoted}; else exec ${shell} -c ${quoted}; fi`;
}
