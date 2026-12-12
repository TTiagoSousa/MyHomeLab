#!/usr/bin/env bash
# Dump da base de dados para /var/backups/myhomelab, comprimido, mantendo 14 dias.
# Corre pelo cron (/etc/cron.d/myhomelab-backup), a partir da cópia do root em
# /usr/local/lib/myhomelab; pode correr-se à mão.
#
#   backup.sh            dump (e, ao domingo, o teste de reposição)
#   backup.sh --verify   dump e teste de reposição já
#
# Com BACKUP_OFFSITE_DIR no ficheiro de ambiente (uma pasta montada de outra máquina),
# vai lá parar uma cópia de cada dump, com os mesmos 14 dias. O resultado fica em
# $STATE_DIR/backup-status.json: o backend lê-o e avisa os administradores quando o
# backup falha, fica velho ou não tem cópia fora daqui.
#
# Repor:  gunzip -c <ficheiro> | runuser -u postgres -- psql -d myhomelab
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
# shellcheck source=lib.sh
. "$SCRIPT_DIR/lib.sh"

require_root
KEEP_DAYS="${KEEP_DAYS:-14}"
VERIFY=0
if [ "${1:-}" = "--verify" ] || [ "$(date +%u)" = 7 ]; then VERIFY=1; fi

json() {
  local s="$1"
  s="${s//\\/\\\\}"; s="${s//\"/\\\"}"; s="${s//$'\n'/ }"; s="${s//$'\r'/}"
  printf '"%s"' "$s"
}

FILE=""
OFFSITE=""
VERIFIED=null
# backup_status STATE MESSAGE — o resultado, para o backend.
backup_status() {
  local offsite=null
  [ -z "$OFFSITE" ] || offsite="$(json "$OFFSITE")"
  printf '{"state":%s,"message":%s,"file":%s,"offsite":%s,"verified":%s,"finishedAt":%s}\n' \
    "$(json "$1")" "$(json "$2")" "$(json "$FILE")" "$offsite" "$VERIFIED" "$(json "$(date -Is)")" \
    | write_state_file "$BACKUP_STATUS"
}

ensure_update_dirs
STEP="start"
trap '[ "$BASHPID" = "$$" ] || exit 1; rm -f "${FILE:-/nonexistent}.tmp"; backup_status failed "The backup failed at step $STEP (see /var/log/myhomelab-backup.log)."' ERR

# O cadeado das atualizações e reposições: um dump a meio de uma reposição guardava uma
# base meio reposta. Espera que acabem (até 2 horas).
STEP="lock"
exec 9>"$STATE_DIR/.lock"
if ! flock -w 7200 9; then
  backup_status failed "An update or restore was still running after 2 hours — no backup today."
  die "An update or restore is running — no backup."
fi

STEP="space"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
require_free_space "$BACKUP_DIR" 200

STEP="dump"
ensure_postgres
FILE="$BACKUP_DIR/myhomelab-$(date +%Y%m%d-%H%M).sql.gz"
dump_to "$FILE"

if [ "$VERIFY" = 1 ]; then
  STEP="verify"
  verify_dump "$FILE"
  VERIFIED=true
fi

STEP="offsite"
load_env
if [ -n "${BACKUP_OFFSITE_DIR:-}" ]; then
  # Só uma pasta montada: sem o disco remoto lá, a cópia ia parar ao disco do container.
  if ! mountpoint -q "$BACKUP_OFFSITE_DIR" && ! mountpoint -q "$(dirname "$BACKUP_OFFSITE_DIR")"; then
    backup_status failed "BACKUP_OFFSITE_DIR ($BACKUP_OFFSITE_DIR) is not a mounted folder — the dump stayed only here."
    die "BACKUP_OFFSITE_DIR is not mounted."
  fi
  cp "$FILE" "$BACKUP_OFFSITE_DIR/$(basename "$FILE").tmp"
  mv -f "$BACKUP_OFFSITE_DIR/$(basename "$FILE").tmp" "$BACKUP_OFFSITE_DIR/$(basename "$FILE")"
  find "$BACKUP_OFFSITE_DIR" -maxdepth 1 -name 'myhomelab-*.sql.gz' -mtime +"$KEEP_DAYS" -delete
  OFFSITE="$BACKUP_OFFSITE_DIR"
fi

STEP="cleanup"
find "$BACKUP_DIR" -name 'myhomelab-*.sql.gz' -mtime +"$KEEP_DAYS" -delete
find "$BACKUP_DIR" -name '*.sql.gz.tmp' -mmin +60 -delete

trap - ERR
backup_status success "Backup $(basename "$FILE") ($(du -h "$FILE" | cut -f1))."
msg "Backup: $FILE ($(du -h "$FILE" | cut -f1))${OFFSITE:+, copy in $OFFSITE}"
