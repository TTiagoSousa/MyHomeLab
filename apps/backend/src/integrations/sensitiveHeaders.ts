/**
 * Cabeçalhos com credenciais que o axios tira quando um redirect leva a outro host. O
 * follow-redirects só tira o Authorization e o Cookie; as chaves das apps (x-api-key…)
 * seguiam para o endereço novo.
 */
export const APP_SENSITIVE_HEADERS = [
  'authorization',
  'proxy-authorization',
  'cookie',
  'x-api-key',
  'x-auth-token',
  'x-clickhouse-user',
  'x-clickhouse-key',
];
