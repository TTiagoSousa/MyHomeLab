import { cp, lstat } from 'fs/promises';
import { join } from 'path';

/**
 * A sessão e as definições do Claude Code do servidor ($HOME/.claude e $HOME/.claude.json
 * do utilizador da app), copiadas para `target`. Sem symlinks nem ficheiros especiais.
 * Devolve false quando não há nada para copiar.
 */
export async function copyClaudeHome(home: string, target: string) {
  let copied = false;
  for (const name of ['.claude', '.claude.json']) {
    const source = join(home, name);
    const info = await lstat(source).catch(() => null);
    if (!info || !(info.isDirectory() || info.isFile())) continue;
    await cp(source, join(target, name), {
      recursive: true,
      filter: async (path) => {
        const entry = await lstat(path).catch(() => null);
        return Boolean(entry && (entry.isDirectory() || entry.isFile()));
      },
    });
    copied = true;
  }
  return copied;
}
