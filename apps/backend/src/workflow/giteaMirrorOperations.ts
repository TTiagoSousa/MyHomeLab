/**
 * As operações do nó "Gitea Mirror": o estado e a versão e as atualizações. As "write" mudam
 * alguma coisa (abrir uma atualização) e não correm a sério num "Testar passo" simulado.
 * Instalar é do fluxo das atualizações (na máquina do Gitea Mirror, com snapshot), não
 * deste nó.
 */
export const GITEA_MIRROR_OPERATIONS = {
  'status.get': { label: 'Estado e versão', write: false },
  'updates.list': { label: 'Ver atualizações', write: false },
  'updates.open': { label: 'Abrir para estudo', write: true },
} as const;

export type GiteaMirrorOperation = keyof typeof GITEA_MIRROR_OPERATIONS;

export const giteaMirrorOperation = (operation: unknown) =>
  GITEA_MIRROR_OPERATIONS[operation as GiteaMirrorOperation] as
    (typeof GITEA_MIRROR_OPERATIONS)[GiteaMirrorOperation] | undefined;
