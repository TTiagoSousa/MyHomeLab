import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { copyClaudeHome } from './claudeHome';
import { mirrorEnv } from './mirrorEnv';

describe('espelho do backup', () => {
  it('leva o .env todo menos a ligação da máquina e o que muda a shell ou o Node', () => {
    const { keys, text } = mirrorEnv(
      [
        '# comentário',
        'NODE_ENV=production',
        'PORT=3100',
        'HOST=127.0.0.1',
        'DATABASE_URL="postgresql://a:b@localhost/x"',
        'INSTANCE_STANDBY_SINCE=2026-12-17T18:00:00Z',
        'JWT_SECRET="abc"',
        'FRONTEND_URL=https://lab.example.org',
        'PATH=/tmp',
        'NODE_OPTIONS=--require /tmp/x.js',
        'LD_PRELOAD=/tmp/x.so',
        'JWT_SECRET="repetida"',
        'minusculas=nao',
      ].join('\r\n'),
    );
    expect(keys).toEqual(['NODE_ENV', 'JWT_SECRET', 'FRONTEND_URL']);
    expect(text).toBe(
      'NODE_ENV=production\nJWT_SECRET="abc"\nFRONTEND_URL=https://lab.example.org\n',
    );
  });

  it('copia a sessão do Claude Code sem symlinks', async () => {
    const work = await mkdtemp(join(tmpdir(), 'mhl-claude-'));
    try {
      const home = join(work, 'home');
      await mkdir(join(home, '.claude', 'projects'), { recursive: true });
      await writeFile(join(home, '.claude', '.credentials.json'), '{"a":1}');
      await writeFile(join(home, '.claude.json'), '{}');
      await symlink(
        join(home, '.claude.json'),
        join(home, '.claude', 'link.json'),
      ).catch(() => undefined);
      const target = join(work, 'out');
      expect(await copyClaudeHome(home, target)).toBe(true);
      expect(
        await readFile(join(target, '.claude', '.credentials.json'), 'utf8'),
      ).toBe('{"a":1}');
      expect(await readFile(join(target, '.claude.json'), 'utf8')).toBe('{}');
      await expect(
        readFile(join(target, '.claude', 'link.json')),
      ).rejects.toThrow();
      expect(await copyClaudeHome(join(work, 'vazio'), target)).toBe(false);
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  });
});
