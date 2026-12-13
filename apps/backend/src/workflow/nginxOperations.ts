/**
 * As operações do nó "Nginx Proxy Manager": o estado e a versão e as atualizações. As "write" mudam
 * alguma coisa (abrir uma atualização) e não correm a sério num "Testar passo" simulado.
 * Instalar é do fluxo das atualizações (na máquina do Nginx Proxy Manager, com snapshot), não
 * deste nó.
 */
export const NGINX_OPERATIONS = {
  'status.get': { label: 'Estado e versão', write: false },
  'updates.list': { label: 'Ver atualizações', write: false },
  'updates.open': { label: 'Abrir para estudo', write: true },
} as const;

export type NginxOperation = keyof typeof NGINX_OPERATIONS;

export const nginxOperation = (operation: unknown) =>
  NGINX_OPERATIONS[operation as NginxOperation] as
    (typeof NGINX_OPERATIONS)[NginxOperation] | undefined;
