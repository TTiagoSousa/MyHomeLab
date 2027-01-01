/**
 * O ambiente de um MCP local: só o básico do sistema e as variáveis dele. Nunca os
 * segredos do MyHomeLab (.env), que o programa não tem de ver.
 */
const BASE_KEYS = [
  'PATH',
  'HOME',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
  'SYSTEMROOT',
  'TEMP',
  'TMP',
  'LANG',
  'HTTPS_PROXY',
  'HTTP_PROXY',
  'NO_PROXY',
];

export function stdioEnv(extra: Record<string, string>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const key of BASE_KEYS)
    if (process.env[key]) env[key] = process.env[key];
  return { ...env, ...extra };
}
