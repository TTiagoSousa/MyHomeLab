import { execFileSync } from 'child_process';
import { withRemoteTimeout } from './withRemoteTimeout';

const hasSh = (() => {
  try {
    execFileSync('sh', ['-c', 'true']);
    return process.platform !== 'win32';
  } catch {
    return false;
  }
})();

describe('withRemoteTimeout', () => {
  it('guarda o comando entre aspas, mesmo com aspas lá dentro', () => {
    const wrapped = withRemoteTimeout(`echo 'olá' && echo "$HOME"`, 115);
    expect(wrapped).toContain(`'echo '\\''olá'\\'' && echo "$HOME"'`);
    expect(wrapped).toContain('timeout -k 5 115');
  });

  (hasSh ? it : it.skip)('corre o mesmo comando numa shell', () => {
    const out = execFileSync(
      'sh',
      ['-c', withRemoteTimeout(`printf '%s' "a'b"`, 10)],
      { env: { ...process.env, SHELL: '/bin/sh' } },
    ).toString();
    expect(out).toBe("a'b");
  });
});
