import { execFileSync, spawnSync } from 'child_process';
import { mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { readFileSync } from 'fs';

const RESTORE_SH = resolve(
  __dirname,
  '../../../../../deploy/proxmox/restore.sh',
);
const hasBash = spawnSync('bash', ['-c', 'true']).status === 0;

/** As variáveis e o merge_env_keys do restore.sh, tal e qual, com o resto a fingir. */
function mergeHarness(): string {
  const script = readFileSync(RESTORE_SH, 'utf8').replace(/\r\n/g, '\n');
  const vars = script
    .split('\n')
    .filter((line) =>
      /^(CORE_ENV_KEYS|SKIP_ENV_KEYS|SAFE_ENV_VALUE)=/.test(line),
    );
  const start = script.indexOf('merge_env_keys() {');
  const end = script.indexOf('\n}\n', start);
  return [
    'set -euo pipefail',
    'as_app() { "$@"; }',
    'chown() { :; }',
    'msg() { :; }',
    'warn() { echo "$*" >&2; }',
    ...vars,
    script.slice(start, end + 2),
    'merge_env_keys "$1"',
  ].join('\n');
}

(hasBash ? describe : describe.skip)('restore.sh: em espera', () => {
  let work: string;
  beforeEach(async () => {
    work = await mkdtemp(join(tmpdir(), 'mhl-restore-'));
  });
  afterEach(() => rm(work, { recursive: true, force: true }));

  const run = async (standby: '0' | '1') => {
    const envFile = join(work, '.env').replace(/\\/g, '/');
    const keys = join(work, 'keys.env').replace(/\\/g, '/');
    const harness = join(work, 'merge.sh').replace(/\\/g, '/');
    await writeFile(envFile, 'PORT=3100\nINSTANCE_STANDBY_SINCE=old\n');
    await writeFile(
      keys,
      'JWT_SECRET=abc\nINSTANCE_STANDBY_SINCE=2020-01-01T00:00:00Z\n',
    );
    await writeFile(harness, mergeHarness());
    execFileSync('bash', [harness, keys], {
      env: {
        ...process.env,
        ENV_FILE: envFile,
        STANDBY: standby,
        APP_USER: 'root',
      },
    });
    return readFile(envFile, 'utf8');
  };

  it('a instância reposta fica em espera desde agora (não a do backup)', async () => {
    const env = await run('1');
    expect(env).toContain('PORT=3100');
    expect(env).toContain('JWT_SECRET=abc');
    const since = /INSTANCE_STANDBY_SINCE=(.*)/.exec(env)?.[1] ?? '';
    expect(since).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    expect(Date.now() - new Date(since).getTime()).toBeLessThan(60_000);
  });

  it('com --active a linha fica vazia', async () => {
    const env = await run('0');
    expect(env).toMatch(/^INSTANCE_STANDBY_SINCE=$/m);
  });
});
