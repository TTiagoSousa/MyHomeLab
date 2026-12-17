/**
 * O .env que vai no backup (espelho): tudo menos a ligação desta máquina (base de
 * dados, host e porta) e as variáveis que mudam a forma como a shell ou o Node correm
 * (o restore.sh, como root, lê o .env com `source`). A mesma lista está no restore.sh.
 * O INSTANCE_STANDBY_SINCE também fica: é desta máquina (o restore.sh escreve o seu).
 */
export const INSTALL_ENV_KEYS = [
  'DATABASE_URL',
  'HOST',
  'PORT',
  'INSTANCE_STANDBY_SINCE',
] as const;

const UNSAFE_KEYS = new Set([
  'PATH',
  'HOME',
  'SHELL',
  'IFS',
  'ENV',
  'BASH_ENV',
  'PS4',
  'NODE_OPTIONS',
  'NODE_PATH',
  'APP_DIR',
  'SYSTEM_UPDATES_DIR',
  'MYHOMELAB_ENV_FILE',
]);

const KEY_LINE = /^([A-Z][A-Z0-9_]*)=(.*)$/;

export const isMirrorKey = (key: string) =>
  !(INSTALL_ENV_KEYS as readonly string[]).includes(key) &&
  !UNSAFE_KEYS.has(key) &&
  !key.startsWith('LD_') &&
  !key.startsWith('BASH_FUNC');

/** As linhas KEY=valor do .env que vão no backup, tal e qual (sem comentários). */
export function mirrorEnv(content: string) {
  const keys: string[] = [];
  const lines: string[] = [];
  for (const raw of content.split(/\r?\n/)) {
    const match = KEY_LINE.exec(raw.trim());
    if (!match || !isMirrorKey(match[1]) || keys.includes(match[1])) continue;
    keys.push(match[1]);
    lines.push(`${match[1]}=${match[2]}`);
  }
  return { keys, text: lines.length ? lines.join('\n') + '\n' : '' };
}
