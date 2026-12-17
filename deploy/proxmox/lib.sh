#!/usr/bin/env bash
# Funções partilhadas pelo install.sh, update.sh, restore.sh, backup.sh e config.sh.
# Corre dentro do CT, como root. Não se executa sozinho: faz-se `source`.

# Usadas pelos scripts que fazem source deste ficheiro.
# shellcheck disable=SC2034
APP_USER="${APP_USER:-myhomelab}"
# A pasta do repo. A cópia do root (ROOT_LIB) traz o install.env com ela; a partir do
# próprio repo (install.sh, ou um update.sh antigo a passar para o novo) é a de cima.
LIB_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ -z "${APP_DIR:-}" ]; then
  if [ -f "$LIB_DIR/install.env" ]; then
    # shellcheck source=/dev/null
    . "$LIB_DIR/install.env"
  elif [ -d "$LIB_DIR/../../.git" ]; then
    APP_DIR="$(cd "$LIB_DIR/../.." && pwd)"
  fi
fi
APP_DIR="${APP_DIR:-/opt/myhomelab}"
APP_HOME="/var/lib/myhomelab"
ENV_FILE="${ENV_FILE:-/etc/myhomelab/myhomelab.env}"
WEB_ROOT="/var/www/myhomelab"
SERVICE="myhomelab"
BACKUP_DIR="/var/backups/myhomelab"
DB_NAME="myhomelab"
DB_USER="myhomelab"
BACKEND_PORT=3000
# Where the app asks for updates and restores and reads their progress (see
# configure_updater). The parent belongs to root: the app user owns $APP_HOME and could
# swap a folder in there for one of its own.
#   requests/  the app user writes the requests here, and nothing else
#   state/     root writes the status, the logs and the lock; the app only reads them
UPDATES_DIR="/var/lib/myhomelab-updates"
REQUESTS_DIR="$UPDATES_DIR/requests"
STATE_DIR="$UPDATES_DIR/state"
# Older versions kept all of it in one folder of the app user.
LEGACY_UPDATES_DIR="$APP_HOME/updates"
# The scripts root runs (systemd units, cron, /usr/bin/myhomelab-*) are a copy owned by
# root — never the files in $APP_DIR, which the app user (and whatever runs as it, the
# backend or an npm postinstall) can change.
ROOT_LIB="/usr/local/lib/myhomelab"
ROOT_SCRIPTS=(lib.sh update.sh restore.sh backup.sh config.sh)
# A cópia do repositório que só o root mexe: é daqui que a atualização escolhe a versão,
# verifica a assinatura da tag e tira os scripts que corre. O repo em $APP_DIR é do
# utilizador da app (pode mudar o remote, criar tags ou trocar ficheiros).
MIRROR_DIR="$UPDATES_DIR/repo.git"
# Com este ficheiro (formato allowed_signers do ssh-keygen), só se instalam tags
# assinadas por uma das chaves lá postas.
ALLOWED_SIGNERS="/etc/myhomelab/allowed_signers"
# Cópia offsite dos dumps diários (BACKUP_OFFSITE_DIR no ficheiro de ambiente) e o
# resultado do último backup, que o backend lê para avisar.
BACKUP_STATUS="backup-status.json"
# O build que estava a correr, posto de lado durante uma atualização: o rollback volta
# a ele sem rede nem compilar.
PREVIOUS_BUILD_DIR="$APP_DIR/.previous-build"
BUILD_PATHS=(
  node_modules
  packages/shared/node_modules
  packages/shared/dist
  apps/backend/node_modules
  apps/backend/dist
  apps/backend/src/generated
  apps/frontend/node_modules
  apps/frontend/dist
)
# What the configure step of myhomelab-update rewrites; saved before and put back by the
# rollback (snapshot_system / restore_system).
SYSTEM_PATHS=(
  "/etc/systemd/system/${SERVICE}.service"
  /etc/systemd/system/myhomelab-updater.path
  /etc/systemd/system/myhomelab-updater.service
  /etc/systemd/system/myhomelab-restore.path
  /etc/systemd/system/myhomelab-restore.service
  /etc/systemd/system/postgresql@.service.d/myhomelab.conf
  /etc/nginx/sites-available/myhomelab
  /etc/nginx/snippets/myhomelab-headers.conf
  /etc/cron.d/myhomelab-backup
  /usr/bin/myhomelab-update
  /usr/bin/myhomelab-config
  /usr/bin/myhomelab-restore
  "$ROOT_LIB"
)

msg()  { printf '\033[1;36m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m!!\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31mxx\033[0m %s\n' "$*" >&2; exit 1; }

require_root() { [ "$(id -u)" -eq 0 ] || die "Run this as root."; }

# Um ficheiro normal e não um atalho: nas pastas do utilizador da app, um nome pode ser
# um symlink para um ficheiro do sistema.
regular_file() { [ -f "$1" ] && [ ! -L "$1" ]; }

# Corre um comando como o utilizador da app, na pasta do repo, com o HOME dele (é
# lá que fica a cache do npm — fora do repo).
as_app() {
  runuser -u "$APP_USER" -- env HOME="$APP_HOME" PATH="/usr/local/bin:/usr/bin:/bin" "$@"
}

# Carrega o ficheiro de ambiente para os comandos seguintes (o Prisma precisa do
# DATABASE_URL nas migrações). Lido linha a linha e não com `source`: um valor com
# $(…) ou `…` corria como root. Aceita KEY=valor, KEY="valor" e KEY='valor', como o
# EnvironmentFile do systemd; o resto da linha fica tal e qual (sem expansões).
load_env() {
  [ -f "$ENV_FILE" ] || die "Missing $ENV_FILE — run install.sh first."
  local line key value
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    [[ "$line" =~ ^[[:space:]]*(export[[:space:]]+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$ ]] || continue
    key="${BASH_REMATCH[2]}"
    value="${BASH_REMATCH[3]}"
    case "$key" in
      PATH|HOME|SHELL|IFS|ENV|BASH_ENV|PS4|LD_*|BASH_FUNC*) continue ;;
    esac
    if [[ "$value" =~ ^\"(.*)\"[[:space:]]*$ ]] || [[ "$value" =~ ^\'(.*)\'[[:space:]]*$ ]]; then
      value="${BASH_REMATCH[1]}"
    fi
    export "$key=$value"
  done < "$ENV_FILE"
}

# write_credentials_keys FILE — as linhas da base de dados e da TOKEN_ENCRYPTION_KEY no
# ficheiro de credenciais do root, com os valores do ficheiro de ambiente de agora (a
# instalação escreve-as; uma reposição troca as chaves e tem de as pôr a par).
write_credentials_keys() {
  local file="$1" tmp
  load_env
  tmp="$(mktemp "$file.XXXXXX")"
  if [ -f "$file" ]; then
    grep -v -e '^Database: ' -e '^TOKEN_ENCRYPTION_KEY: ' -e '^Keys updated: ' "$file" > "$tmp" || true
  fi
  {
    echo "Database:             ${DATABASE_URL:-}"
    echo "TOKEN_ENCRYPTION_KEY: ${TOKEN_ENCRYPTION_KEY:-}   (never change it)"
    [ -z "${2:-}" ] || echo "Keys updated:         $2"
  } >> "$tmp"
  chmod 600 "$tmp"
  mv -f "$tmp" "$file"
}

# Um valor que pode ir para o ficheiro de ambiente: sem aspas, $, `, \ nem quebras de
# linha (o systemd e o load_env leem-no igual, e nada é executado).
env_value_ok() {
  [[ "$1" != *[\"\$\`\\]* ]] && [[ "$1" != *$'\n'* ]]
}

# --- pastas dos pedidos e do estado ------------------------------------------------

# Cria (ou corrige, numa instalação antiga) as pastas dos pedidos e do estado. O
# $UPDATES_DIR é do root, por isso o utilizador da app não consegue pôr lá nomes seus.
ensure_update_dirs() {
  mkdir -p "$UPDATES_DIR" "$REQUESTS_DIR" "$STATE_DIR"
  chown root:root "$UPDATES_DIR"
  chmod 755 "$UPDATES_DIR"
  chown "$APP_USER:$APP_USER" "$REQUESTS_DIR"
  chmod 750 "$REQUESTS_DIR"
  chown root:"$APP_USER" "$STATE_DIR"
  chmod 750 "$STATE_DIR"
}

# write_state_file NAME < conteúdo — escreve $STATE_DIR/NAME de forma atómica (mktemp
# na própria pasta e mv), legível pelo backend.
write_state_file() {
  local tmp
  tmp="$(mktemp "$STATE_DIR/.tmp.XXXXXX")"
  cat > "$tmp"
  chgrp "$APP_USER" "$tmp"
  chmod 640 "$tmp"
  mv -f "$tmp" "$STATE_DIR/$1"
}

# start_state_log NAME — começa $STATE_DIR/NAME vazio e manda para lá (e para o
# terminal) todo o output a partir daqui.
start_state_log() {
  write_state_file "$1" < /dev/null
  exec > >(tee -a "$STATE_DIR/$1") 2>&1
}

# --- a cópia dos scripts do root ---------------------------------------------------

# stage_root_scripts SRC DEST — copia os scripts de SRC (uma pasta do repo, do
# utilizador da app) para DEST, uma pasta nova só do root. Os ficheiros são lidos como o
# utilizador da app: um symlink lá dentro não faz o root copiar um ficheiro do sistema.
stage_root_scripts() {
  local src="$1" dest="$2" file
  mkdir -p "$dest"
  chown root:root "$dest"
  chmod 755 "$dest"
  for file in "${ROOT_SCRIPTS[@]}"; do
    if ! as_app test -f "$src/$file"; then
      case "$file" in
        lib.sh|update.sh) warn "Missing $src/$file."; return 1 ;;
        *) continue ;;
      esac
    fi
    as_app cat "$src/$file" > "$dest/$file" || return 1
    chown root:root "$dest/$file"
    if [ "$file" = lib.sh ]; then chmod 644 "$dest/$file"; else chmod 755 "$dest/$file"; fi
  done
  printf 'APP_DIR=%q\n' "$APP_DIR" > "$dest/install.env"
  chmod 644 "$dest/install.env"
}

# stage_root_scripts_from_mirror COMMIT DEST — o mesmo, mas lidos do $MIRROR_DIR (do
# root) no commit dado: o utilizador da app não consegue trocá-los a meio.
stage_root_scripts_from_mirror() {
  local commit="$1" dest="$2" file
  mkdir -p "$dest"
  chown root:root "$dest"
  chmod 755 "$dest"
  for file in "${ROOT_SCRIPTS[@]}"; do
    if ! mirror_git cat-file -e "$commit:deploy/proxmox/$file" 2>/dev/null; then
      case "$file" in
        lib.sh|update.sh) warn "Missing deploy/proxmox/$file in $commit."; return 1 ;;
        *) continue ;;
      esac
    fi
    mirror_git show "$commit:deploy/proxmox/$file" > "$dest/$file" || return 1
    chown root:root "$dest/$file"
    if [ "$file" = lib.sh ]; then chmod 644 "$dest/$file"; else chmod 755 "$dest/$file"; fi
  done
  printf 'APP_DIR=%q\n' "$APP_DIR" > "$dest/install.env"
  chmod 644 "$dest/install.env"
}

# --- a cópia do repositório do root ---------------------------------------------------

mirror_git() { git --git-dir="$MIRROR_DIR" "$@"; }

# O endereço do repositório: só https, sem credenciais nem caracteres estranhos (o git
# do root não pode ir buscar a um transporte que corra comandos).
valid_repo_url() {
  [[ "$1" =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[A-Za-z0-9._~-]+)+/?$ ]]
}

# ensure_mirror [URL] — cria o $MIRROR_DIR (bare, do root) se ainda não existir. Sem
# URL usa o MYHOMELAB_REPO_URL ou o origin do repo da app (numa instalação que ainda não
# tinha a cópia: confia-se nele uma vez, como na instalação).
ensure_mirror() {
  local url="${1:-${MYHOMELAB_REPO_URL:-}}"
  if [ -d "$MIRROR_DIR" ] && [ ! -L "$MIRROR_DIR" ]; then trust_mirror; return 0; fi
  [ -n "$url" ] || url="$(as_app git -C "$APP_DIR" remote get-url origin 2>/dev/null || true)"
  url="${url%.git}.git"
  valid_repo_url "$url" || { warn "Invalid repository address: '$url' (set MYHOMELAB_REPO_URL to the https address)."; return 1; }
  msg "Creating root's copy of the repository ($url)…"
  rm -rf "$MIRROR_DIR"
  git init --quiet --bare "$MIRROR_DIR"
  mirror_git remote add origin "$url"
  chown -R root:root "$MIRROR_DIR"
  chmod -R go-w,a+rX "$MIRROR_DIR"
  trust_mirror
}

# trust_mirror — o utilizador da app lê a cópia do root. O git (2.45.1+) recusa um repo
# de outro dono e o -c safe.directory não chega ao upload-pack do fetch local: fica na
# configuração do sistema, só para esta pasta.
trust_mirror() {
  git config --system --get-all safe.directory 2>/dev/null | grep -qxF "$MIRROR_DIR" \
    || git config --system --add safe.directory "$MIRROR_DIR" \
    || warn "Could not trust $MIRROR_DIR in the system git config."
}

# fetch_mirror — as branches e as tags do origin, como root (só https).
fetch_mirror() {
  local url
  url="$(mirror_git remote get-url origin)"
  valid_repo_url "$url" || { warn "Invalid repository address in $MIRROR_DIR: '$url'."; return 1; }
  GIT_PROTOCOL_FROM_USER=0 mirror_git -c protocol.allow=never -c protocol.https.allow=always \
    fetch --quiet --prune --force origin '+refs/heads/*:refs/heads/*' '+refs/tags/*:refs/tags/*'
  chmod -R go-w,a+rX "$MIRROR_DIR"
}

# verify_release_tag TAG — com $ALLOWED_SIGNERS, a tag tem de estar assinada (ssh) por
# uma das chaves de lá. Sem o ficheiro só avisa.
verify_release_tag() {
  if [ ! -f "$ALLOWED_SIGNERS" ]; then
    warn "No $ALLOWED_SIGNERS: the signature of $1 is not checked."
    return 0
  fi
  msg "Checking the signature of $1…"
  mirror_git -c gpg.format=ssh -c gpg.ssh.allowedSignersFile="$ALLOWED_SIGNERS" verify-tag "refs/tags/$1" \
    || { warn "The tag $1 is not signed by a key in $ALLOWED_SIGNERS."; return 1; }
}

# app_fetch_from_mirror — o repo da app recebe da cópia do root as tags e as branches
# (como origin/*). O git recusa um repo de outro dono sem o safe.directory.
app_fetch_from_mirror() {
  local attempt
  for attempt in 1 2 3; do
    if as_app git -c safe.directory="$MIRROR_DIR" -C "$APP_DIR" fetch --quiet --force --no-write-fetch-head \
        "$MIRROR_DIR" '+refs/tags/*:refs/tags/*' '+refs/heads/*:refs/remotes/origin/*'; then
      return 0
    fi
    # O backend também faz fetch das tags (de 5 em 5 minutos): um cadeado ocupado passa.
    [ "$attempt" = 3 ] || sleep 5
  done
  return 1
}

# install_root_scripts STAGED — põe em $ROOT_LIB os scripts já copiados por
# stage_root_scripts (pasta do root).
install_root_scripts() {
  local tmp
  msg "Installing the maintenance scripts in $ROOT_LIB…"
  mkdir -p "$(dirname "$ROOT_LIB")"
  tmp="$(mktemp -d "${ROOT_LIB}.new.XXXXXX")"
  cp -a "$1/." "$tmp/"
  chown -R root:root "$tmp"
  chmod 755 "$tmp"
  rm -rf "$ROOT_LIB"
  mv "$tmp" "$ROOT_LIB"
}

# refresh_root_scripts SRC — as duas de cima de seguida (install.sh).
refresh_root_scripts() {
  local work
  work="$(mktemp -d /var/tmp/myhomelab-scripts.XXXXXX)"
  stage_root_scripts "$1" "$work/scripts" || return 1
  install_root_scripts "$work/scripts" || return 1
  rm -rf "$work"
}

# snapshot_system FILE — guarda num tar o que o passo configure vai reescrever.
snapshot_system() {
  local existing=() path
  for path in "${SYSTEM_PATHS[@]}"; do
    if [ -e "$path" ] || [ -L "$path" ]; then existing+=("$path"); fi
  done
  tar -cPpf "$1" -T /dev/null "${existing[@]}"
}

# restore_system FILE — repõe o que snapshot_system guardou (e apaga o que não existia).
restore_system() {
  msg "Putting back the previous services, nginx site and scripts…"
  rm -rf "${SYSTEM_PATHS[@]}"
  tar -xPpf "$1" || return 1
  systemctl daemon-reload
  systemctl restart myhomelab-updater.path myhomelab-restore.path 2>/dev/null || true
  if nginx -t >/dev/null 2>&1; then systemctl reload nginx; else warn "nginx -t fails after the rollback."; return 1; fi
}

# --- build, base de dados e serviço --------------------------------------------------

# Dependências, shared, backend e frontend. O frontend é compilado para a API em
# /api, que o nginx encaminha para o backend.
build_app() {
  msg "Installing dependencies (npm ci)…"
  # --include=dev: o build precisa do Nest CLI, do Vite e do TypeScript, e o
  # NODE_ENV=production do ficheiro de ambiente faria o npm saltá-los.
  ( cd "$APP_DIR" && as_app npm ci --include=dev --no-audit --no-fund )
  msg "Building the shared package, backend and frontend…"
  load_env
  ( cd "$APP_DIR" && as_app npm run build:shared )
  # O prisma.config.ts lê o DATABASE_URL mesmo só para gerar o cliente.
  ( cd "$APP_DIR" && as_app env DATABASE_URL="$DATABASE_URL" npm run build -w @myhomelab/backend )
  ( cd "$APP_DIR" && as_app env VITE_API_URL=/api npm run build -w @myhomelab/frontend )
}

# stash_build COMMIT — põe de lado (mv, na mesma pasta: não copia nada) o build que está
# a correr, que é o do COMMIT. O npm ci e o nest build apagavam-no logo no início; assim
# um build que falha (rede, disco cheio) não deixa a app sem a versão que funcionava, e o
# rollback volta a ela sem rede nem compilar (restore_stashed_build).
# Um stash que ficou de uma atualização cortada a meio e é do mesmo COMMIT é o bom: fica
# ele, e o que está no lugar (meio build) vai fora.
stash_build() {
  local commit="$1" path kept=""
  kept="$(as_app cat "$PREVIOUS_BUILD_DIR/.commit" 2>/dev/null || true)"
  if [ -n "$kept" ] && [ "$kept" = "$commit" ]; then
    msg "Keeping the build of ${commit:0:7} left by an interrupted update."
    return 0
  fi
  as_app rm -rf "$PREVIOUS_BUILD_DIR"
  as_app mkdir -p "$PREVIOUS_BUILD_DIR"
  for path in "${BUILD_PATHS[@]}"; do
    if as_app test -e "$APP_DIR/$path"; then
      as_app mkdir -p "$PREVIOUS_BUILD_DIR/$(dirname "$path")"
      as_app mv "$APP_DIR/$path" "$PREVIOUS_BUILD_DIR/$path"
    fi
  done
  printf '%s\n' "$commit" | as_app tee "$PREVIOUS_BUILD_DIR/.commit" > /dev/null
}

# restore_stashed_build COMMIT — volta a pôr o build guardado por stash_build, se for do
# COMMIT. Falha (e o rollback compila) se não houver um.
restore_stashed_build() {
  local commit="$1" path kept
  kept="$(as_app cat "$PREVIOUS_BUILD_DIR/.commit" 2>/dev/null || true)"
  [ -n "$kept" ] && [ "$kept" = "$commit" ] || return 1
  msg "Putting back the previous build (no download, no compile)…"
  for path in "${BUILD_PATHS[@]}"; do
    as_app rm -rf "${APP_DIR:?}/$path"
    if as_app test -e "$PREVIOUS_BUILD_DIR/$path"; then
      as_app mv "$PREVIOUS_BUILD_DIR/$path" "$APP_DIR/$path" || return 1
    fi
  done
  as_app rm -rf "$PREVIOUS_BUILD_DIR"
}

drop_stashed_build() { as_app rm -rf "$PREVIOUS_BUILD_DIR" || true; }

# require_free_space PATH MB — falha se a partição de PATH tiver menos de MB livres.
require_free_space() {
  local avail
  avail="$(df -Pm "$1" 2>/dev/null | awk 'NR==2 {print $4}')"
  [ -n "$avail" ] || return 0
  if [ "$avail" -lt "$2" ]; then
    warn "Only ${avail} MB free in $(df -P "$1" | awk 'NR==2 {print $6}') — need at least $2 MB."
    return 1
  fi
}

# Dump da base de dados antes de uma atualização (as migrações podem apagar dados e o
# rollback do código não os traz de volta). Fica em $BACKUP_DIR com os dumps do cron,
# e é apagado com eles ao fim de 14 dias. Deixa o caminho em DB_DUMP.
# O argumento opcional dá o fim do nome (por omissão before-update). Um dump que falha
# (ex: disco cheio) não deixa o .tmp para trás.
dump_db() {
  ensure_postgres
  mkdir -p "$BACKUP_DIR"
  chmod 700 "$BACKUP_DIR"
  DB_DUMP="$BACKUP_DIR/$DB_NAME-$(date +%Y%m%d-%H%M)-${1:-before-update}.sql.gz"
  msg "Saving the database to $DB_DUMP…"
  if ! dump_to "$DB_DUMP"; then
    warn "Could not save the database (disk full?)."
    return 1
  fi
}

# dump_to FILE — pg_dump comprimido para FILE, por um .tmp que sai se falhar.
dump_to() {
  local file="$1"
  if ! { runuser -u postgres -- pg_dump --clean --if-exists "$DB_NAME" | gzip > "$file.tmp"; }; then
    rm -f "$file.tmp"
    return 1
  fi
  mv "$file.tmp" "$file"
  chmod 600 "$file"
}

# load_dump DB FILE — cria a base DB vazia (do $DB_USER) e carrega o dump. Para a
# reposição e para o teste dos backups.
load_dump() {
  local db="$1" dump="$2"
  runuser -u postgres -- dropdb --if-exists --force "$db" || return 1
  runuser -u postgres -- createdb -O "$DB_USER" "$db" || return 1
  if ! { gunzip -c "$dump" | runuser -u postgres -- psql -q -v ON_ERROR_STOP=1 -d "$db" > /dev/null; }; then
    runuser -u postgres -- dropdb --if-exists --force "$db" || true
    return 1
  fi
}

# verify_dump FILE — repõe o dump numa base à parte, confirma que tem as tabelas da app
# (e utilizadores) e apaga-a. Um backup que nunca se experimentou repor não conta.
verify_dump() {
  local db="${DB_NAME}_verify" users
  msg "Testing the dump: restoring it into $db…"
  load_dump "$db" "$1" || { warn "The dump $1 could not be restored."; return 1; }
  users="$(runuser -u postgres -- psql -d "$db" -tAc 'SELECT count(*) FROM "User"' 2>/dev/null || true)"
  runuser -u postgres -- dropdb --if-exists --force "$db" || true
  if ! [[ "$users" =~ ^[0-9]+$ ]] || [ "$users" -eq 0 ]; then
    warn "The restored dump has no users — it is not a usable backup."
    return 1
  fi
  msg "Dump OK: restored and read back ($users users)."
}

# Garante que o PostgreSQL aceita ligações. Se o OOM killer o matou, o cluster fica
# parado (o postgresql.service continua "active (exited)"): arranca os clusters e espera.
ensure_postgres() {
  local cluster
  runuser -u postgres -- pg_isready -q 2>/dev/null && return 0
  warn "PostgreSQL is not accepting connections — starting it…"
  for cluster in $(pg_lsclusters -h 2>/dev/null | awk '{print $1 "-" $2}'); do
    systemctl start "postgresql@${cluster}" || true
  done
  for _ in $(seq 1 30); do
    runuser -u postgres -- pg_isready -q 2>/dev/null && return 0
    sleep 1
  done
  warn "PostgreSQL did not start. Logs: journalctl -u 'postgresql@*' -n 50"
  return 1
}

# Sem memória, o kernel deve matar o backend (ou o Claude Code que ele lança) e não o
# PostgreSQL; e se mesmo assim o matar, o systemd volta a arrancá-lo. Sem isto ficava
# parado até alguém reparar, e os dumps do cron e das atualizações falhavam.
configure_postgres() {
  mkdir -p /etc/systemd/system/postgresql@.service.d
  cat > /etc/systemd/system/postgresql@.service.d/myhomelab.conf <<'EOF'
[Service]
OOMScoreAdjust=-900
Restart=on-failure
RestartSec=5
EOF
  systemctl daemon-reload
}

# Repõe a base de dados de um dump: carrega-o numa base nova à parte (assim também saem
# as tabelas que as migrações novas criaram) e só no fim troca as duas pelo nome. Se o
# dump não carregar, a base atual fica como estava. Para o backend antes da troca.
restore_db() {
  local dump="$1" staging="${DB_NAME}_restoring" old
  msg "Restoring the database from $dump…"
  ensure_postgres || return 1
  if ! load_dump "$staging" "$dump"; then
    warn "The dump could not be loaded — the current database was not touched."
    return 1
  fi
  old="${DB_NAME}_replaced_$(date +%Y%m%d%H%M%S)"
  systemctl stop "$SERVICE"
  if ! runuser -u postgres -- psql -q -v ON_ERROR_STOP=1 -d postgres >/dev/null <<SQL
SELECT pg_terminate_backend(pid, 10000) FROM pg_stat_activity WHERE datname = '${DB_NAME}' AND pid <> pg_backend_pid();
ALTER DATABASE "${DB_NAME}" RENAME TO "${old}";
ALTER DATABASE "${staging}" RENAME TO "${DB_NAME}";
SQL
  then
    # A meio da troca: a base atual volta ao nome dela.
    if ! runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'" -d postgres | grep -q 1; then
      runuser -u postgres -- psql -q -d postgres -c "ALTER DATABASE \"${old}\" RENAME TO \"${DB_NAME}\";" || true
    fi
    warn "Could not swap in the restored database — the current one was kept."
    return 1
  fi
  runuser -u postgres -- dropdb --if-exists --force "$old" || warn "Could not drop $old (drop it by hand)."
}

migrate_db() {
  msg "Applying database migrations…"
  load_env
  ( cd "$APP_DIR/apps/backend" && as_app env DATABASE_URL="$DATABASE_URL" npx prisma migrate deploy )
}

# Publica o frontend sem apagar o que está lá: quem tem a página aberta continua a pedir
# os ficheiros (/assets, com hash no nome) da versão anterior, e um 404 partia a
# navegação até recarregar. Os assets novos entram primeiro e o index.html por último;
# ficam os da versão nova e os da anterior (a lista vai em $ASSETS_MANIFEST, fora do
# que o nginx serve), o resto sai. Os ficheiros são lidos como o utilizador da app (o
# dist é dele) e os atalhos ficam de fora.
ASSETS_MANIFEST="${WEB_ROOT}.assets"
publish_frontend() {
  local src="$APP_DIR/apps/frontend/dist" stage name
  local -A keep=()
  msg "Publishing the frontend to $WEB_ROOT…"
  as_app test -f "$src/index.html" || { warn "Missing $src/index.html."; return 1; }
  mkdir -p "$WEB_ROOT/assets"
  stage="$(mktemp -d "${WEB_ROOT}.new.XXXXXX")"
  if ! { as_app tar -C "$src" -cf - . | tar -C "$stage" -xf - --no-same-owner --no-same-permissions; }; then
    rm -rf "$stage"
    return 1
  fi
  find "$stage" ! -type f ! -type d -delete
  chown -R root:root "$stage"
  chmod -R a+rX,go-w "$stage"
  [ ! -d "$stage/assets" ] || cp -a "$stage/assets/." "$WEB_ROOT/assets/"
  for name in "$stage"/* "$stage"/.[!.]*; do
    [ -e "$name" ] || continue
    case "$(basename "$name")" in assets|index.html) continue ;; esac
    rm -rf "${WEB_ROOT:?}/$(basename "$name")"
    cp -a "$name" "$WEB_ROOT/"
  done
  cp -a "$stage/index.html" "$WEB_ROOT/.index.html.new"
  mv -f "$WEB_ROOT/.index.html.new" "$WEB_ROOT/index.html"
  # Fora da versão nova: os ficheiros de topo saem já; dos assets ficam os desta versão e
  # os da anterior.
  for name in "$WEB_ROOT"/* "$WEB_ROOT"/.[!.]*; do
    [ -e "$name" ] || continue
    [ -e "$stage/$(basename "$name")" ] || rm -rf "$name"
  done
  ( cd "$stage/assets" 2>/dev/null && find . -type f ) > "$ASSETS_MANIFEST.new" || true
  # Sem lista (a primeira vez) não se sabe quais são os da anterior: ficam todos.
  if [ -f "$ASSETS_MANIFEST" ]; then
    while IFS= read -r name; do [ -z "$name" ] || keep[$name]=1; done < "$ASSETS_MANIFEST"
    while IFS= read -r name; do [ -z "$name" ] || keep[$name]=1; done < "$ASSETS_MANIFEST.new"
    while IFS= read -r -d '' name; do
      [ -n "${keep[$name]+set}" ] || rm -f "$WEB_ROOT/assets/$name"
    done < <(cd "$WEB_ROOT/assets" && find . -type f -print0)
  fi
  find "$WEB_ROOT/assets" -mindepth 1 -type d -empty -delete
  mv -f "$ASSETS_MANIFEST.new" "$ASSETS_MANIFEST"
  rm -rf "$stage"
  chmod -R a+rX "$WEB_ROOT"
}

restart_backend() {
  msg "Restarting the backend…"
  systemctl restart "$SERVICE"
  wait_backend
}

# O npm ci e o build chegam aos 600 MB com o backend ainda a correr. Se faltar
# memória, o OOM killer deve matar o backend (o systemd volta a arrancá-lo) e não
# a atualização: um npm ci morto a meio deixa o node_modules apagado e o backend
# sem arrancar. Os filhos herdam o valor deste processo.
protect_from_oom() {
  echo -900 > "/proc/$$/oom_score_adj" 2>/dev/null || true
  local pid
  pid="$(systemctl show -p MainPID --value "$SERVICE" 2>/dev/null || true)"
  if [ -n "$pid" ] && [ "$pid" != 0 ]; then
    echo 1000 > "/proc/$pid/oom_score_adj" 2>/dev/null || true
  fi
}

# Espera até o backend responder e chegar à base de dados (/healthz; o Nest demora uns
# segundos a arrancar). Uma versão antiga sem /healthz (um rollback) responde 404 lá:
# aí basta o /.
wait_backend() {
  local base="http://127.0.0.1:${BACKEND_PORT}" code
  for _ in $(seq 1 60); do
    code="$(curl -sS -o /dev/null -w '%{http_code}' "$base/healthz" 2>/dev/null || true)"
    if [ "$code" = 200 ]; then return 0; fi
    if [ "$code" = 404 ] && curl -fsS "$base/" >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  warn "The backend did not answer within 60 s. Logs: journalctl -u $SERVICE -n 100"
  return 1
}

# The systemd unit and the nginx site are (re)written by install.sh and by
# myhomelab-update, so changes to them in the repo reach installed containers.
configure_service() {
msg "Configuring the $SERVICE service…"
cat > "/etc/systemd/system/${SERVICE}.service" <<EOF
[Unit]
Description=MyHomeLab (backend)
After=network-online.target postgresql.service
Wants=network-online.target postgresql.service
Requires=postgresql.service

[Service]
Type=simple
User=${APP_USER}
Group=${APP_USER}
WorkingDirectory=${APP_DIR}/apps/backend
EnvironmentFile=${ENV_FILE}
Environment=APP_DIR=${APP_DIR}
Environment=SYSTEM_UPDATES_DIR=${UPDATES_DIR}
Environment=MYHOMELAB_ENV_FILE=${ENV_FILE}
Environment=HOME=${APP_HOME}
# O postgresql.service do Debian só embrulha os clusters (postgresql@…) e dá-se por
# arrancado antes de eles aceitarem ligações: espera até 60 s que a base responda (depois
# de reiniciar a máquina, o arranque do Nest falhava a meio).
ExecStartPre=-/usr/bin/timeout 60 /bin/sh -c 'until pg_isready -q -h 127.0.0.1; do sleep 1; done'
ExecStart=/usr/local/bin/node dist/src/main.js
Restart=on-failure
RestartSec=5
# Uma paragem (restart, atualização) não fica 90 s à espera das ligações SSE abertas
# antes do SIGKILL.
TimeoutStopSec=30
# O primeiro a sair quando falta memória (volta em 5 s); o PostgreSQL fica (configure_postgres).
# Os processos do Claude Code sobem para 1000 (claudeCode.runner) e saem antes do backend;
# OOMPolicy=continue evita que um deles morto pare o serviço inteiro.
OOMScoreAdjust=500
OOMPolicy=continue
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable "$SERVICE" >/dev/null
}

# A versão do Claude Code fixada no repositório (deploy/proxmox/claude-code.version):
# uma versão nova só entra quando é revista e mudada lá, não a cada atualização.
claude_code_version_wanted() {
  local version
  version="$(as_app head -c 32 "$APP_DIR/deploy/proxmox/claude-code.version" 2>/dev/null | tr -dc '0-9A-Za-z.+-' || true)"
  printf '%s' "$version"
}

# O Claude Code (a IA dos agentes, com a subscrição): o binário oficial pelo npm, em
# /usr/local/bin. A sessão fica em $APP_HOME/.claude (claude auth login como o
# utilizador da app) ou num token guardado em Definições → IA. Não falha a instalação.
install_claude_code() {
  local version current
  version="$(claude_code_version_wanted)"
  if [ -z "$version" ]; then
    warn "deploy/proxmox/claude-code.version is missing: Claude Code left as it is."
    return 0
  fi
  current="$(cd / && timeout -k 5 20 claude --version </dev/null 2>/dev/null | awk 'NR==1{print $1}' || true)"
  if [ "$current" = "$version" ]; then
    msg "Claude Code ${version} (already installed)"
    return 0
  fi
  msg "Installing Claude Code ${version}…"
  # Em / e não no repo: o npm, como root, leria o .npmrc da pasta onde está, e o repo é
  # do utilizador da app. Com limite de tempo: um npm pendurado (rede, registo) não pode
  # prender a instalação nem a atualização (que só reinicia o backend depois deste passo).
  if ( cd / && timeout -k 15 300 npm install -g --no-fund --no-audit "@anthropic-ai/claude-code@${version}" </dev/null >/dev/null 2>&1 ); then
    msg "Claude Code $(cd / && timeout -k 5 20 claude --version </dev/null 2>/dev/null | head -1)"
  else
    warn "Claude Code could not be installed now (the agents need it). Try: npm install -g @anthropic-ai/claude-code@${version}"
  fi
}

# --- Node ---------------------------------------------------------------------------

# A versão principal do Node que a versão do código pede (o .nvmrc, o mesmo do CI).
node_major_wanted() {
  local major
  major="$(as_app head -c 16 "$APP_DIR/.nvmrc" 2>/dev/null | tr -dc '0-9.' | cut -d. -f1 || true)"
  printf '%s' "${major:-${NODE_MAJOR:-22}}"
}

# latest_node_tarball MAJOR — o nome do tarball mais recente dessa versão principal.
latest_node_tarball() {
  local arch
  case "$(uname -m)" in
    x86_64) arch="x64" ;;
    aarch64) arch="arm64" ;;
    *) warn "Unsupported architecture: $(uname -m)"; return 1 ;;
  esac
  curl -fsSL "https://nodejs.org/dist/latest-v$1.x/SHASUMS256.txt" \
    | awk -v a="linux-${arch}.tar.xz" '$2 ~ a {print $2; exit}'
}

# install_node MAJOR — instala (ou atualiza) o Node mais recente dessa versão principal em
# /usr/local, com o checksum verificado. Extrai à parte e copia com --remove-destination:
# um `node` a correr não impede a troca do binário.
install_node() {
  local major="$1" base tarball tmp
  base="https://nodejs.org/dist/latest-v${major}.x"
  tarball="$(latest_node_tarball "$major")"
  [ -n "$tarball" ] || { warn "Node ${major} not found."; return 1; }
  msg "Installing ${tarball%.tar.xz}…"
  tmp="$(mktemp -d)"
  if ! curl -fsSL "$base/$tarball" -o "$tmp/$tarball" \
      || ! ( cd "$tmp" && curl -fsSL "$base/SHASUMS256.txt" | grep " $tarball\$" | sha256sum -c - >/dev/null ); then
    rm -rf "$tmp"
    warn "Could not download Node (or the checksum does not match)."
    return 1
  fi
  mkdir -p "$tmp/node"
  tar -xJf "$tmp/$tarball" -C "$tmp/node" --strip-components=1 \
    --exclude='*/CHANGELOG.md' --exclude='*/LICENSE' --exclude='*/README.md'
  cp -a --remove-destination "$tmp/node/." /usr/local/
  rm -rf "$tmp"
}

# ensure_node — o Node na versão principal do .nvmrc e na última correção dela (as de
# segurança incluídas). Sem rede fica o que está, se for da versão principal certa.
ensure_node() {
  local major current latest
  major="$(node_major_wanted)"
  current="$(node -v 2>/dev/null || true)"
  latest="$(latest_node_tarball "$major" 2>/dev/null || true)"
  if [ -n "$latest" ] && [[ "$latest" == "node-${current}-"* ]]; then
    msg "Node $current (latest ${major}.x)."
    return 0
  fi
  if [ -z "$latest" ] && [[ "$current" == "v${major}."* ]]; then
    warn "Could not check for a newer Node ${major}.x — keeping $current."
    return 0
  fi
  install_node "$major" || return 1
  msg "Node $(node -v), npm $(npm -v)"
}

configure_nginx() {
msg "Configuring nginx…"
# A location with its own add_header does not inherit the server's, so the security
# headers live in a snippet included in the server and in each of those locations.
mkdir -p /etc/nginx/snippets
cat > /etc/nginx/snippets/myhomelab-headers.conf <<'EOF'
# Written by MyHomeLab (deploy/proxmox/lib.sh) — myhomelab-update overwrites it.
add_header X-Content-Type-Options "nosniff" always;
add_header X-Frame-Options "SAMEORIGIN" always;
add_header Content-Security-Policy "frame-ancestors 'self'" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
EOF
cat > /etc/nginx/sites-available/myhomelab <<EOF
# The protocol the browser really used: Nginx Proxy Manager terminates https and
# sends X-Forwarded-Proto; opened by IP there is no header and it is this nginx's.
# The backend uses it to decide whether the session cookie is "secure".
map \$http_x_forwarded_proto \$myhomelab_proto {
    default \$http_x_forwarded_proto;
    ""      \$scheme;
}

server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name _;

    root ${WEB_ROOT};
    index index.html;

    server_tokens off;
    include /etc/nginx/snippets/myhomelab-headers.conf;

    location /api/ {
        # Uploads grandes (exports de dados, um backup para repor) passam pelo backend:
        # o mesmo limite que a app (5 GB, instance-backup.controller), e sem os guardar
        # primeiro num ficheiro temporário do nginx.
        client_max_body_size 5g;
        proxy_request_buffering off;
        proxy_pass http://127.0.0.1:${BACKEND_PORT}/;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$myhomelab_proto;
        proxy_set_header Connection "";
        # nosniff already comes from the snippet (some routes set it too: no duplicate).
        proxy_hide_header X-Content-Type-Options;
        proxy_hide_header X-Powered-By;

        # O estado ao vivo dos agentes é SSE: sem buffering e com ligação longa,
        # senão a página fica em "Tempo real: em baixo".
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 1h;
    }

    # Ficheiros com hash no nome: podem ficar em cache para sempre.
    location /assets/ {
        expires 1y;
        include /etc/nginx/snippets/myhomelab-headers.conf;
        add_header Cache-Control "public, immutable";
        try_files \$uri =404;
    }

    location = /env-config.js {
        include /etc/nginx/snippets/myhomelab-headers.conf;
        add_header Cache-Control "no-store";
    }
    location = /index.html {
        include /etc/nginx/snippets/myhomelab-headers.conf;
        add_header Cache-Control "no-cache";
    }

    # SPA: qualquer rota volta ao index.html.
    location / {
        try_files \$uri \$uri/ /index.html;
    }
}
EOF
ln -sf /etc/nginx/sites-available/myhomelab /etc/nginx/sites-enabled/myhomelab
rm -f /etc/nginx/sites-enabled/default
# return and not die: in myhomelab-update this runs inside a step, and the failure has
# to reach the rollback.
nginx -t >/dev/null 2>&1 || { nginx -t; warn "Invalid nginx configuration."; return 1; }
systemctl enable --now nginx >/dev/null
systemctl reload nginx
}

# In-app updates. The backend runs unprivileged and only writes
# $REQUESTS_DIR/request with the version to install; this .path unit (root) sees the
# file appear and runs update.sh — the root copy in $ROOT_LIB — which writes its
# progress to $STATE_DIR/status.json and its output to $STATE_DIR/update.log.
configure_updater() {
  msg "Configuring in-app updates…"
  ensure_update_dirs

  # O script apaga sempre o pedido; se mesmo assim a unit disparar em ciclo e o systemd a
  # travar (trigger-limit-hit), o cron de vigia (configure_backup_cron) volta a ligá-la.
  cat > /etc/systemd/system/myhomelab-updater.path <<EOF
[Unit]
Description=MyHomeLab — watch for update requests from the app

[Path]
PathExists=${REQUESTS_DIR}/request
Unit=myhomelab-updater.service

[Install]
WantedBy=multi-user.target
EOF

  cat > /etc/systemd/system/myhomelab-updater.service <<EOF
[Unit]
Description=MyHomeLab — update requested from the app
StartLimitIntervalSec=0

[Service]
Type=oneshot
Environment=LANG=C.UTF-8 LC_ALL=C.UTF-8
# Sem memória, o OOM killer deve escolher outro processo; e se matar um passo
# (ex: o npm ci), o script continua e faz rollback em vez de ser parado a meio.
OOMScoreAdjust=-900
OOMPolicy=continue
ExecStart=/usr/bin/bash ${ROOT_LIB}/update.sh --from-request
EOF

  # A reposição de um backup pedida pela app (Admin → Backup): o mesmo mecanismo.
  cat > /etc/systemd/system/myhomelab-restore.path <<EOF
[Unit]
Description=MyHomeLab — watch for backup restore requests from the app

[Path]
PathExists=${REQUESTS_DIR}/restore-request
Unit=myhomelab-restore.service

[Install]
WantedBy=multi-user.target
EOF

  cat > /etc/systemd/system/myhomelab-restore.service <<EOF
[Unit]
Description=MyHomeLab — backup restore requested from the app
StartLimitIntervalSec=0

[Service]
Type=oneshot
Environment=LANG=C.UTF-8 LC_ALL=C.UTF-8
OOMScoreAdjust=-900
OOMPolicy=continue
ExecStart=/usr/bin/bash ${ROOT_LIB}/restore.sh --from-request
EOF

  systemctl daemon-reload
  systemctl enable myhomelab-updater.path >/dev/null 2>&1
  systemctl enable myhomelab-restore.path >/dev/null 2>&1
  # restart and not just --now: an existing unit has to start watching the new path.
  systemctl reset-failed myhomelab-updater.path myhomelab-restore.path >/dev/null 2>&1 || true
  systemctl restart myhomelab-updater.path myhomelab-restore.path >/dev/null 2>&1
}

# Dump diário da base de dados às 03:30 (guarda 14 dias), pela cópia do root do backup.sh;
# ao domingo o dump é também reposto numa base à parte para confirmar que serve. E, de
# 10 em 10 minutos, as units que vigiam os pedidos da app voltam a ser ligadas se o
# systemd as tiver travado.
configure_backup_cron() {
  mkdir -p "$BACKUP_DIR"
  chmod 700 "$BACKUP_DIR"
  cat > /etc/cron.d/myhomelab-backup <<EOF
# Dump diário da base de dados às 03:30 (guarda 14 dias). Um snapshot do container
# com o Postgres a correr nem sempre é consistente; o dump é.
30 3 * * * root ${ROOT_LIB}/backup.sh >/var/log/myhomelab-backup.log 2>&1
# Os pedidos de atualização e de reposição da app: a vigia não pode ficar desligada.
*/10 * * * * root for u in myhomelab-updater.path myhomelab-restore.path; do systemctl is-active --quiet "\$u" || { systemctl reset-failed "\$u"; systemctl start "\$u"; }; done >/dev/null 2>&1
EOF
}

# myhomelab-update / myhomelab-config / myhomelab-restore, pointing at the root copy.
# In /usr/bin and not /usr/local/bin: the shell opened by `pct enter` / `pct exec` does
# not always have /usr/local/bin in its PATH.
install_commands() {
  ln -sfn "$ROOT_LIB/update.sh" /usr/bin/myhomelab-update
  ln -sfn "$ROOT_LIB/config.sh" /usr/bin/myhomelab-config
  ln -sfn "$ROOT_LIB/restore.sh" /usr/bin/myhomelab-restore
  rm -f /usr/local/bin/myhomelab-update /usr/local/bin/myhomelab-config
}
