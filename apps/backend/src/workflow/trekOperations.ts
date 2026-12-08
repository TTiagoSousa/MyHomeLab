/**
 * As operações do nó "TREK": a configuração pública (a versão), as viagens e as outras
 * ferramentas de leitura do MCP do TREK, os backups (com o login de admin) e as
 * atualizações. As "write" mudam alguma coisa (um backup novo, abrir uma atualização) e
 * não correm a sério num "Testar passo" simulado.
 */
export const TREK_OPERATIONS = {
  'health.get': { label: 'Estado e versão', write: false },
  'trips.list': { label: 'Ver as viagens', write: false },
  'tool.read': { label: 'Ler pelo MCP', write: false },
  'backups.list': { label: 'Ver os backups', write: false },
  'backup.create': { label: 'Fazer um backup', write: true },
  'updates.list': { label: 'Ver atualizações', write: false },
  'updates.open': { label: 'Abrir para estudo', write: true },
} as const;

export type TrekOperation = keyof typeof TREK_OPERATIONS;

export const trekOperation = (operation: unknown) =>
  TREK_OPERATIONS[operation as TrekOperation] as
    (typeof TREK_OPERATIONS)[TrekOperation] | undefined;
