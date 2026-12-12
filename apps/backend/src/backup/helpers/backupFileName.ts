const pad = (value: number) => String(value).padStart(2, '0');

/**
 * "forgejo-2026-10-26_030000.tar" — em UTC: a retenção ordena pelo nome, e na hora
 * local a mudança de hora trocava a ordem (e apagava o mais novo). UTC também não
 * depende do fuso configurado na máquina.
 */
export function backupFileName(
  prefix: string,
  date = new Date(),
  extension = 'json',
) {
  const day = `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  const time = `${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`;
  return `${prefix}-${day}_${time}.${extension}`;
}

/** Só os ficheiros com este formato contam como backups nossos (e podem ser apagados). */
export function isBackupFileName(prefix: string, name: string) {
  return new RegExp(
    `^${prefix}-\\d{4}-\\d{2}-\\d{2}_\\d{6}\\.(?:json|zip|tar|sql\\.gz)$`,
  ).test(name);
}
