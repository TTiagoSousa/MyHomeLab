import { execFile } from 'child_process';
import { promises as fs } from 'fs';
import { join } from 'path';
import { PrismaService } from 'src/prisma/prisma.service';
import { claudeBin } from 'src/claude-code/claudeCode.runner';
import { backupProblems } from './backupProblems';
import { repoDir } from './git';
import { readBackupStatus } from './readBackupStatus';
import { updatesDir } from './updateFiles';

export interface HealthCheck {
  name: 'database' | 'migrations' | 'backup' | 'disk' | 'claudeCode';
  ok: boolean;
  detail: string;
}

export interface HealthReport {
  ok: boolean;
  checkedAt: string;
  checks: HealthCheck[];
}

/** Abaixo disto (ou de 10% do disco) o disco conta como quase cheio. */
const DISK_MIN_FREE_BYTES = 1024 ** 3;
const CLAUDE_CHECK_EVERY_MS = 10 * 60_000;
let claudeCache: { at: number; check: HealthCheck } | null = null;

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

async function checkDatabase(prisma: PrismaService): Promise<HealthCheck> {
  const start = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { name: 'database', ok: true, detail: `${Date.now() - start} ms` };
  } catch (error) {
    return { name: 'database', ok: false, detail: message(error) };
  }
}

/** As pastas de prisma/migrations que ainda não estão aplicadas (ou que falharam a meio). */
async function checkMigrations(prisma: PrismaService): Promise<HealthCheck> {
  try {
    const folders = (
      await fs.readdir(
        join(repoDir(), 'apps', 'backend', 'prisma', 'migrations'),
        {
          withFileTypes: true,
        },
      )
    )
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
    const rows = await prisma.$queryRaw<
      {
        migration_name: string;
        finished_at: Date | null;
        rolled_back_at: Date | null;
      }[]
    >`SELECT migration_name, finished_at, rolled_back_at FROM _prisma_migrations`;
    const applied = new Set(
      rows
        .filter((row) => row.finished_at && !row.rolled_back_at)
        .map((row) => row.migration_name),
    );
    const failed = rows.filter(
      (row) => !row.finished_at && !row.rolled_back_at,
    );
    const pending = folders.filter((name) => !applied.has(name));
    if (failed.length) {
      return {
        name: 'migrations',
        ok: false,
        detail: `Migração a meio ou falhada: ${failed.map((row) => row.migration_name).join(', ')}`,
      };
    }
    if (pending.length) {
      return {
        name: 'migrations',
        ok: false,
        detail: `${pending.length} por aplicar: ${pending.slice(0, 3).join(', ')}`,
      };
    }
    return {
      name: 'migrations',
      ok: true,
      detail: `${applied.size} aplicadas, a última ${[...applied].sort().pop() ?? '-'}`,
    };
  } catch (error) {
    return { name: 'migrations', ok: false, detail: message(error) };
  }
}

async function checkBackup(): Promise<HealthCheck> {
  if (!updatesDir()) {
    return {
      name: 'backup',
      ok: true,
      detail: 'Sem backups automáticos (só na instalação do servidor).',
    };
  }
  const status = await readBackupStatus();
  if (!status) {
    return {
      name: 'backup',
      ok: true,
      detail: 'Ainda não correu nenhum backup diário desde a atualização.',
    };
  }
  const problems = backupProblems(status);
  if (problems.failed) {
    return { name: 'backup', ok: false, detail: problems.failed };
  }
  const parts = [
    `Último: ${status.finishedAt ?? '?'}`,
    status.offsite ? `cópia em ${status.offsite}` : 'só no container',
  ];
  if (status.verified) parts.push('reposição testada');
  return { name: 'backup', ok: !problems.noOffsite, detail: parts.join(' · ') };
}

async function checkDisk(): Promise<HealthCheck> {
  try {
    const info = await fs.statfs(repoDir());
    const free = info.bavail * info.bsize;
    const total = info.blocks * info.bsize;
    const freeGb = (free / 1024 ** 3).toFixed(1);
    const percent = total ? Math.round((free / total) * 100) : 0;
    const ok = free >= DISK_MIN_FREE_BYTES && percent >= 10;
    return {
      name: 'disk',
      ok,
      detail: `${freeGb} GB livres (${percent}%)`,
    };
  } catch (error) {
    return { name: 'disk', ok: false, detail: message(error) };
  }
}

function runClaudeVersion(): Promise<HealthCheck> {
  return new Promise((resolve) => {
    execFile(
      claudeBin(),
      ['--version'],
      { timeout: 15_000 },
      (error, stdout) => {
        if (error) {
          resolve({
            name: 'claudeCode',
            ok: false,
            detail: `Não arranca: ${error.message}`,
          });
          return;
        }
        resolve({
          name: 'claudeCode',
          ok: true,
          detail: stdout.trim().split('\n')[0] || 'instalado',
        });
      },
    );
  });
}

/** O Claude Code arranca? (guardado 10 minutos: lançar o binário custa uns segundos). */
async function checkClaudeCode(): Promise<HealthCheck> {
  if (claudeCache && Date.now() - claudeCache.at < CLAUDE_CHECK_EVERY_MS) {
    return claudeCache.check;
  }
  const check = await runClaudeVersion();
  claudeCache = { at: Date.now(), check };
  return check;
}

/**
 * A verificação completa do próprio MyHomeLab: base de dados, migrações aplicadas,
 * idade do último backup (e se tem cópia fora do container), espaço em disco e o
 * Claude Code.
 */
export async function checkHealth(
  prisma: PrismaService,
): Promise<HealthReport> {
  const checks = await Promise.all([
    checkDatabase(prisma),
    checkMigrations(prisma),
    checkBackup(),
    checkDisk(),
    checkClaudeCode(),
  ]);
  return {
    ok: checks.every((check) => check.ok),
    checkedAt: new Date().toISOString(),
    checks,
  };
}
