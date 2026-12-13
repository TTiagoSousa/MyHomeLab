/**
 * As operações do nó "ClickHouse": o estado, as bases de dados (a lista e o ping a uma ou a
 * todas) e as atualizações. As "write" mudam alguma coisa (abrir uma atualização) e não correm
 * a sério num "Testar passo" simulado. Instalar é do fluxo das atualizações (na máquina do
 * ClickHouse, com snapshot), não deste nó.
 */
export const CLICKHOUSE_OPERATIONS = {
  'status.get': { label: 'Estado e versão', write: false },
  'databases.list': { label: 'Bases de dados', write: false },
  'databases.ping': { label: 'Ping às bases de dados', write: false },
  'updates.list': { label: 'Ver atualizações', write: false },
  'updates.open': { label: 'Abrir para estudo', write: true },
} as const;

export type ClickhouseOperation = keyof typeof CLICKHOUSE_OPERATIONS;

export const clickhouseOperation = (operation: unknown) =>
  CLICKHOUSE_OPERATIONS[operation as ClickhouseOperation] as
    (typeof CLICKHOUSE_OPERATIONS)[ClickhouseOperation] | undefined;
