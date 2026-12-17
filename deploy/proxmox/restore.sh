#!/usr/bin/env bash
# Repõe um backup do MyHomeLab (o .zip com uma pasta por área, de Admin → Backup) como um
# espelho: todos os dados (conversas, memória, registos, …), o .env (menos a ligação desta
# máquina: DATABASE_URL, HOST, PORT) e a sessão do Claude Code. Tudo o que existe agora é
# substituído pelo que está no backup.
#
#   myhomelab-restore <backup.zip>      no CT, como root (pede a password do backup)
#   myhomelab-restore <backup.zip> --active   o mesmo, mas sem ficar em espera
#   restore.sh --from-request           pedido pela app (Admin → Backup → Repor): a app já
#                                       confirmou a password e deixou o .zip e a password em
#                                       $REQUESTS_DIR/restore/
#
# Antes de mexer guarda um dump da base de dados atual e uma cópia do .env; se um passo
# falhar, volta a eles. Os dados entram pelo backend (dist/src/cli/backup-tool.js import),
# tabela a tabela, a partir dos .jsonl do backup. O backup-tool corre como o utilizador da
# app (o código e o node_modules são dele) e as chaves voltam ao .env por este script, sem
# as da instalação nem as que mudam a shell ou o Node, e só com valores que a shell não
# expande. O progresso vai para
# $STATE_DIR/restore-status.json e o output para $STATE_DIR/restore.log.
#
# A instância reposta arranca EM ESPERA (INSTANCE_STANDBY_SINCE no .env): nada corre
# sozinho (workflows, disparos, regras do email, sincronizações, backups…) até um admin
# a ativar em Admin → Instância — assim um espelho ligado ao mesmo tempo que o original
# não faz tudo a dobrar. Com --active (só na linha de comandos) arranca já ativa.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
# shellcheck source=lib.sh
. "$SCRIPT_DIR/lib.sh"

require_root
export LANG=C.UTF-8 LC_ALL=C.UTF-8 PATH="/usr/local/bin:$PATH"
export PRISMA_HIDE_UPDATE_MESSAGE=1
cd "$APP_DIR"

REQUEST_DIR="$REQUESTS_DIR/restore"
TOOL="$APP_DIR/apps/backend/dist/src/cli/backup-tool.js"
BACKUP_CREATED_AT=""
STARTED_AT="$(date -Is)"
# O .env do backup entra todo menos estas (a mesma lista do mirrorEnv em
# apps/backend/src/backup/helpers/mirrorEnv.ts): a ligação desta máquina e as que mudam a
# forma como a shell ou o Node correm. Sem estas quatro os logins guardados não se leem:
# um valor inválido numa delas faz falhar a reposição; nas outras, fica a de cá.
# O .env é lido pela shell como root (load_env), por isso nada de $, `, \ ou aspas no meio.
CORE_ENV_KEYS="TOKEN_ENCRYPTION_KEY JWT_SECRET GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET"
SKIP_ENV_KEYS="DATABASE_URL HOST PORT INSTANCE_STANDBY_SINCE PATH HOME SHELL IFS ENV BASH_ENV PS4 NODE_OPTIONS NODE_PATH APP_DIR SYSTEM_UPDATES_DIR MYHOMELAB_ENV_FILE"
SAFE_ENV_VALUE='^("[A-Za-z0-9+/=._:@~,-]*"|[A-Za-z0-9+/=._:@~,-]*)$'
CLAUDE_STATUS=""

json() {
  local s="$1"
  s="${s//\\/\\\\}"; s="${s//\"/\\\"}"; s="${s//$'\n'/ }"; s="${s//$'\r'/}"
  printf '"%s"' "$s"
}

# status STATE STEP MESSAGE — escrito de forma atómica; a app lê-o.
status() {
  local finished=null
  case "$1" in success|failed) finished="$(json "$(date -Is)")" ;; esac
  {
    printf '{"state":%s,"step":%s,"message":%s,"backupCreatedAt":%s,' \
      "$(json "$1")" "$(json "$2")" "$(json "$3")" "$(json "$BACKUP_CREATED_AT")"
    printf '"startedAt":%s,"finishedAt":%s}\n' "$(json "$STARTED_AT")" "$finished"
  } | write_state_file restore-status.json
}

# merge_env_keys KEYS — troca (ou acrescenta) no $ENV_FILE as chaves do ficheiro KEYS,
# que o backup-tool escreveu como o utilizador da app.
merge_env_keys() {
  local keys line key value tmp
  local -A wanted=() replaced=()
  keys="$(as_app cat "$1")" || return 1
  while IFS= read -r line; do
    line="${line%$'\r'}"
    [[ "$line" =~ ^([A-Z][A-Z0-9_]*)=(.*)$ ]] || continue
    key="${BASH_REMATCH[1]}"
    value="${BASH_REMATCH[2]}"
    case " $SKIP_ENV_KEYS " in
      *" $key "*) continue ;;
    esac
    case "$key" in LD_*|BASH_FUNC*) continue ;; esac
    if ! [[ "$value" =~ $SAFE_ENV_VALUE ]]; then
      case " $CORE_ENV_KEYS " in
        *" $key "*)
          warn "The value of $key in the backup has characters that are not allowed."
          return 1 ;;
      esac
      warn "Keeping this server's $key: the backup's value has characters that are not allowed."
      continue
    fi
    wanted[$key]="$value"
  done <<<"$keys"
  # Em espera desde agora (ganha à escolha que veio na base de dados do backup); com
  # --active, a linha sai.
  if [ "$STANDBY" = 1 ]; then
    wanted[INSTANCE_STANDBY_SINCE]="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  else
    wanted[INSTANCE_STANDBY_SINCE]=""
  fi

  tmp="$(mktemp "${ENV_FILE}.XXXXXX")"
  while IFS= read -r line || [ -n "$line" ]; do
    key="${line%%=*}"
    if [[ "$line" =~ ^[A-Z][A-Z0-9_]*= ]] && [ -n "${wanted[$key]+set}" ]; then
      printf '%s=%s\n' "$key" "${wanted[$key]}"
      replaced[$key]=1
    else
      printf '%s\n' "$line"
    fi
  done < "$ENV_FILE" > "$tmp"
  for key in "${!wanted[@]}"; do
    [ -n "${replaced[$key]+set}" ] || printf '%s=%s\n' "$key" "${wanted[$key]}" >> "$tmp"
  done
  chown root:"$APP_USER" "$tmp"
  chmod 640 "$tmp"
  mv -f "$tmp" "$ENV_FILE"
  msg "Keys restored: ${!wanted[*]}"
}

ensure_update_dirs
# Uma coisa de cada vez: o mesmo cadeado das atualizações.
exec 9>"$STATE_DIR/.lock"
if ! flock -n 9; then
  # Pedido da app com uma atualização a correr: sai o pedido (senão a unit .path volta a
  # disparar) e o .zip e a password (não ficam no disco), e a app vê a falha. Uma
  # reposição a correr usa estes ficheiros: aí não se lhes mexe.
  # O pedido sai sempre (senão a unit .path dispara em ciclo até o systemd a travar).
  if [ "${1:-}" = "--from-request" ]; then
    rm -f "$REQUESTS_DIR/restore-request"
    if ! grep -q '"state":"running"' "$STATE_DIR/restore-status.json" 2>/dev/null; then
      as_app rm -rf "$REQUEST_DIR" || true
      status failed request "An update or another restore is running. Try again when it finishes."
    fi
  fi
  die "An update or a restore is already running."
fi

# WORK: do root (a cópia do .env). APP_WORK: do utilizador da app, onde o backup-tool
# escreve as chaves e a sessão do Claude Code (e, à mão, a cópia do .zip que ele vai ler).
WORK="$(mktemp -d /var/tmp/myhomelab-restore.XXXXXX)"
chmod 700 "$WORK"
APP_WORK="$(as_app mktemp -d /tmp/myhomelab-restore.XXXXXX)"
FROM_REQUEST=0
STANDBY=1
cleanup() {
  rm -rf "$WORK"
  as_app rm -rf "$APP_WORK" || true
  if [ "$FROM_REQUEST" = 1 ]; then as_app rm -rf "$REQUEST_DIR" || true; fi
}
trap cleanup EXIT

[ -f "$TOOL" ] || die "Missing $TOOL — build the backend first (myhomelab-update)."

if [ "${1:-}" = "--from-request" ]; then
  request="$REQUESTS_DIR/restore-request"
  [ -e "$request" ] || [ -L "$request" ] || exit 0
  # Lido como o utilizador da app (foi ele que o escreveu): um symlink não faz o root ler
  # um ficheiro do sistema.
  content=""
  if regular_file "$request"; then
    content="$(as_app head -c 64 "$request" | tr -d '[:space:]' || true)"
  fi
  # Apagado logo: enquanto existir, a unit .path volta a disparar.
  rm -f "$request"
  FROM_REQUEST=1
  start_state_log restore.log
  ZIP="$REQUEST_DIR/backup.zip"
  if [ "$content" != "restore/backup.zip" ] || ! regular_file "$ZIP" || ! regular_file "$REQUEST_DIR/password"; then
    status failed request "Invalid restore request"
    die "Invalid restore request: '$content'"
  fi
  BACKUP_PASSWORD="$(as_app cat "$REQUEST_DIR/password")"
  as_app rm -f "$REQUEST_DIR/password"
else
  ZIP="${1:-}"
  if [ "${2:-}" = "--active" ]; then STANDBY=0; fi
  if [ -z "$ZIP" ] || [ ! -f "$ZIP" ] || { [ -n "${2:-}" ] && [ "$STANDBY" = 1 ]; }; then
    die "Usage: myhomelab-restore <backup.zip> [--active]"
  fi
  # O backup-tool corre como o utilizador da app, que pode não conseguir ler o ficheiro
  # onde está (ex: /root): vai uma cópia para a pasta dele.
  as_app tee "$APP_WORK/backup.zip" < "$ZIP" > /dev/null
  ZIP="$APP_WORK/backup.zip"
  BACKUP_PASSWORD="${MYHOMELAB_BACKUP_PASSWORD:-}"
  if [ -z "$BACKUP_PASSWORD" ]; then
    read -rsp "Backup password: " BACKUP_PASSWORD
    echo
  fi
fi
# A password só vai para o ambiente do backup-tool (que a lê de lá), e não para todos os
# programas que a reposição lança (psql, git, systemctl…).
unset MYHOMELAB_BACKUP_PASSWORD
backup_tool() { MYHOMELAB_BACKUP_PASSWORD="$BACKUP_PASSWORD" as_app "$@"; }

status running check "Reading the backup"
if ! summary="$(backup_tool node "$TOOL" check "$ZIP" 2>&1)"; then
  status failed check "$summary"
  die "$summary"
fi
BACKUP_CREATED_AT="$(printf '%s' "$summary" | sed -n 's/^Backup from \([^ ]*\).*/\1/p')"
msg "$summary"

if [ "$FROM_REQUEST" = 0 ]; then
  warn "This replaces ALL MyHomeLab data (and its keys) with the backup."
  read -rp "Type RESTORE to continue: " answer
  [ "$answer" = "RESTORE" ] || die "Cancelled."
  start_state_log restore.log
fi

STEP=""
REPLACED=0
DB_DUMP=""
ENV_BEFORE="$WORK/env.before"
KEYS="$APP_WORK/keys.env"
rollback() {
  # Uma falha dentro de um subshell ( … ) dispara o trap lá e outra vez aqui: só aqui
  # (duas vezes perdia a sessão do Claude Code guardada em claude.before).
  [ "$BASHPID" = "$$" ] || exit 1
  trap - ERR
  set +e
  warn "Step '$STEP' failed — putting back what was there before."
  status running rollback "Step '$STEP' failed — restoring the previous data"
  local restored=true
  if [ "$REPLACED" = 1 ]; then
    if [ -f "$ENV_BEFORE" ]; then cp -p "$ENV_BEFORE" "$ENV_FILE"; fi
    put_back_claude_home
    restore_db "$DB_DUMP" || restored=false
  fi
  systemctl start "$SERVICE"
  if $restored && wait_backend; then
    status failed "$STEP" "Restore failed at '$STEP'. The previous data is back."
  else
    status failed "$STEP" "Restore failed at '$STEP' and putting the previous data back failed too. Check restore.log."
  fi
  exit 1
}
set -E
trap rollback ERR
step() { STEP="$1"; status running "$1" "$2"; }

# A sessão do Claude Code ($APP_HOME/.claude e .claude.json): a de cá fica em
# $APP_WORK/claude.before até ao fim, para o rollback; a do backup toma o lugar.
CLAUDE_NEW="$APP_WORK/claude"
CLAUDE_BEFORE="$APP_WORK/claude.before"
CLAUDE_SWAPPED=0
swap_claude_home() {
  as_app mkdir -p "$CLAUDE_BEFORE"
  CLAUDE_SWAPPED=1
  local name
  for name in .claude .claude.json; do
    if as_app test -e "$APP_HOME/$name"; then as_app mv "$APP_HOME/$name" "$CLAUDE_BEFORE/$name"; fi
    if as_app test -e "$CLAUDE_NEW/$name"; then as_app mv "$CLAUDE_NEW/$name" "$APP_HOME/$name"; fi
  done
  as_app chmod -R go-rwx "$APP_HOME/.claude" "$APP_HOME/.claude.json" 2>/dev/null || true
}
put_back_claude_home() {
  [ "$CLAUDE_SWAPPED" = 1 ] || return 0
  local name
  for name in .claude .claude.json; do
    as_app rm -rf "$APP_HOME/$name" || true
    if as_app test -e "$CLAUDE_BEFORE/$name"; then as_app mv "$CLAUDE_BEFORE/$name" "$APP_HOME/$name" || true; fi
  done
}

step dump "Saving the current database"
dump_db before-restore
cp -p "$ENV_FILE" "$ENV_BEFORE"

step database "Restoring the data"
load_env
systemctl stop "$SERVICE"
REPLACED=1
backup_tool env DATABASE_URL="$DATABASE_URL" node "$TOOL" import "$ZIP" "$KEYS"
BACKUP_PASSWORD=""

step keys "Restoring the keys"
merge_env_keys "$KEYS"

if as_app test -d "$CLAUDE_NEW"; then
  step claude "Restoring the Claude Code session"
  swap_claude_home
fi

step migrate "Applying database migrations"
migrate_db

step start "Starting MyHomeLab"
systemctl start "$SERVICE"
wait_backend

trap - ERR
# As chaves mudaram com o .env do backup: o ficheiro de credenciais do root fica a par.
if [ -f /root/myhomelab-credentials.txt ]; then
  write_credentials_keys /root/myhomelab-credentials.txt "restore of the backup from ${BACKUP_CREATED_AT:-?} on $(date '+%Y-%m-%d %H:%M')" \
    || warn "Could not update /root/myhomelab-credentials.txt."
fi
# A sessão do Claude Code ficou a valer? (não falha a reposição: entra-se outra vez em
# Definições → IA ou com claude auth login como o utilizador da app)
if command -v claude >/dev/null 2>&1; then
  auth="$(cd / && as_app timeout -k 5 30 claude auth status </dev/null 2>/dev/null || true)"
  if [[ "$auth" =~ "loggedIn":[[:space:]]*true ]]; then
    CLAUDE_STATUS=" Claude Code: signed in."
  else
    CLAUDE_STATUS=" Claude Code: not signed in — sign in again in Settings → AI."
  fi
  msg "${CLAUDE_STATUS# }"
fi
STANDBY_STATUS=""
if [ "$STANDBY" = 1 ]; then
  STANDBY_STATUS=" On standby: nothing runs on its own until an admin turns this instance on in Admin."
fi
status success "done" "Restored the backup from ${BACKUP_CREATED_AT:-an unknown date}.${CLAUDE_STATUS}${STANDBY_STATUS}"
msg "Restored. Sign in again: the sessions belong to the restored data."
if [ "$STANDBY" = 1 ]; then
  msg "This instance is on standby: turn it on in Admin → Instance once the original is off."
fi
