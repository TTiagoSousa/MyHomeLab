# Deployment

MyHomeLab installs as **one Proxmox LXC container** — no Docker. A script on the Proxmox
host creates a Debian 13 container and installs everything inside it.

```
┌──────────────────────── CT (Debian 13, unprivileged) ────────────────────────┐
│                                                                              │
│   nginx :80 ──┬── /        → /var/www/myhomelab   (frontend build)           │
│               └── /api/*   → 127.0.0.1:3000       (backend, systemd)         │
│                                    │                                         │
│                              PostgreSQL (localhost only)                     │
└──────────────────────────────────────────────────────────────────────────────┘
```

## What the container contains

| Piece | Location |
|---|---|
| Node.js 22 | official tarball, installed to `/usr/local` |
| Code | `/opt/myhomelab` (git clone, owned by the `myhomelab` user) |
| Configuration | `/etc/myhomelab/myhomelab.env` |
| Backend service | `myhomelab.service` (systemd, `node dist/src/main.js`, listens on `127.0.0.1:3000`) |
| Frontend | `/var/www/myhomelab`, served by nginx |
| Database | local PostgreSQL, database and user `myhomelab` |
| Backups | `/var/backups/myhomelab` — daily at 03:30 and before every update, kept 14 days |
| Generated credentials | `/root/myhomelab-credentials.txt` |
| AI | the Claude CLI (`claude`), used by the agents |

nginx serves the frontend and proxies `/api/` to the backend, stripping the prefix, with
buffering disabled and a long read timeout so the live agent stream (SSE) works.
`index.html` is never cached; hashed assets are cached immutably. Every response carries
`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Content-Security-Policy:
frame-ancestors 'self'` and `Referrer-Policy: strict-origin-when-cross-origin` (snippet
`/etc/nginx/snippets/myhomelab-headers.conf`, included in the server and in every location
with its own `add_header`), and `server_tokens` is off.

## Scripts (`deploy/proxmox/`)

| Script | Runs on | What it does |
|---|---|---|
| `ct-create.sh` | Proxmox host | Asks for the settings, creates the CT, clones the repo and runs `install.sh` inside it |
| `install.sh` | inside the CT | Packages, Node (major version from `.nvmrc`), PostgreSQL, environment file and secrets, build, migrations, systemd units, nginx, backup cron, root's copy of the repository, first admin user. Safe to re-run: existing config, secrets and data are kept (with data, the database is dumped before migrating and put back if the migrations fail; a missing environment file gets a new database password that is also set on the role) |
| `update.sh` (`myhomelab-update`) | inside the CT | Fetch into root's copy of the repository, signature check, checkout, Node, `npm ci` and build (the previous build moved aside), stop, database dump, migrations, rewrite units, nginx, cron and the root copy of the scripts, restart, publish frontend — with rollback |
| `backup.sh` | cron, 03:30 | `pg_dump` to `/var/backups/myhomelab` (14 days), optional copy to `BACKUP_OFFSITE_DIR`, restore test on Sundays (`--verify` any day), result in `state/backup-status.json` |
| `restore.sh` (`myhomelab-restore`) | inside the CT | Restores a full MyHomeLab backup (`.zip`), with rollback; also run by `myhomelab-restore.path` when a restore is requested from the app |
| `config.sh` (`myhomelab-config`) | inside the CT | Menu to edit the settings; `--raw` opens the file in an editor |

The repository in `/opt/myhomelab` belongs to the `myhomelab` user (`npm ci` and the backend
run as it), so root never runs the scripts from there. `install.sh` and every update copy
`lib.sh`, `update.sh`, `restore.sh`, `backup.sh` and `config.sh` to `/usr/local/lib/myhomelab`
(root:root, 755/644); the systemd units, the backup cron and `/usr/bin/myhomelab-*` point at
that copy.

The app user could also change its repository's `remote.origin.url`, create a local `v99.0.0`
tag or swap a script between the checkout and the copy. So updates fetch (HTTPS only) into a
bare repository that only root writes, `/var/lib/myhomelab-updates/repo.git`, pick the version
and commit there, check the tag's signature, hand that commit to the app's repository and copy
root's scripts **from that bare repository** (`git show <commit>:deploy/proxmox/…`). On older
installs it is created on the first update from the origin of the time (or from
`MYHOMELAB_REPO_URL`).

**Signed releases.** With `/etc/myhomelab/allowed_signers` (the `ssh-keygen` allowed-signers
format: one `email namespaces="git" ssh-ed25519 AAAA…` line per key), only tags signed by one of
those keys are installed; without the file the update only warns. `npm run release -- --push`
signs the tag (`git tag -s`) when git has a `user.signingkey`.

The environment file is never sourced: `load_env` reads `/etc/myhomelab/myhomelab.env` line by
line (like systemd's `EnvironmentFile`), so a value with `$(…)` stays text, and
`myhomelab-config` refuses `"`, `$`, `` ` `` and `\`.

## 1. Create and install

On the **Proxmox host shell** (Datacenter → node → Shell):

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/TTiagoSousa/MyHomeLab/main/deploy/proxmox/ct-create.sh)"
```

A menu offers:

- **Default settings** — next free CT id, first active storage, 16 GB disk, 2 CPUs, 2 GB
  RAM, DHCP, host DNS, app address `http://<CT IP>`, branch `main`.
- **Advanced settings** — CT id and hostname, storages, disk/CPU/RAM/swap, bridge, DHCP
  or static IP (with gateway and optional VLAN), DNS, start on boot, the app address (CT IP
  or your own domain), the admin username/password, and the branch (and a token, only for a
  private repository: it is used for the clone and not kept in the CT).

A review screen lets you create, edit or cancel before anything is created.

Unattended install: set `NONINTERACTIVE=1` plus any of the variables listed at the top of
`ct-create.sh`, for example:

```bash
NONINTERACTIVE=1 NET_MODE=static IP=192.168.1.50/24 GATEWAY=192.168.1.1 \
  APP_URL=https://myhomelab.example.com \
  bash -c "$(curl -fsSL https://raw.githubusercontent.com/TTiagoSousa/MyHomeLab/main/deploy/proxmox/ct-create.sh)"
```

**The initial user is `admin` with a random password**, shown once at the end (a copy stays
in `/root/myhomelab-credentials.txt` inside the CT, root only), unless you chose one. A chosen
password goes into the CT through a temporary file (mode 600, deleted right away), never on
a command line. After the first user, public registration is closed; new
accounts are created in the Admin panel.

## 2. Domain, TLS and reverse proxy

Point your reverse proxy (Nginx Proxy Manager, Caddy, Traefik…) at the container:
`myhomelab.example.com` → `http://<CT IP>:80`, with TLS. Enable **WebSocket / long-lived
connection support**: the live agent view keeps a streaming connection open, and buffering
must be off. Raise the proxy read timeout too (Nginx Proxy Manager: Advanced →
`proxy_read_timeout 15m; proxy_send_timeout 15m;`): a request where Jarvis delegates work can take
several minutes. With a shorter timeout nothing is lost — the question is saved at once and the page
picks the reply up from the history when it is ready — but the answer only shows up later.

`APP_URL` must be the address users open. It is the Google OAuth return address and decides
whether the session cookie is `secure` (HTTPS only). If you change it later, update
`FRONTEND_URL` and `GOOGLE_OAUTH_REDIRECT_URI` with `myhomelab-config`.

**Real client IP.** Requests reach the backend through the CT's own nginx, which is always
trusted. Your reverse proxy is not, so by default every request looks like it comes from the
proxy's IP — and with the login throttle (5 failures per IP and username in 15 minutes)
anyone could lock a username out for everyone. Set `TRUSTED_PROXIES` to the proxy's address (comma-separated IPs or
CIDRs, e.g. `TRUSTED_PROXIES=192.168.1.20`) with `myhomelab-config --raw`, then
`systemctl restart myhomelab`. Only list proxies: anyone on a trusted address can claim any
client IP through `X-Forwarded-For`.

## 3. Configure

Inside the CT (`pct enter <CT id>`):

```bash
myhomelab-config
```

The menu lists each setting with its current value (secrets masked). The database URL,
`JWT_SECRET` and `TOKEN_ENCRYPTION_KEY` are not shown.

| Variable | Purpose |
|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Gmail, Google Tasks, Google Drive and Google Calendar (enable the Calendar API in the Google Cloud project). Register `<APP_URL>/api/connected-account/google/callback` as the redirect URI |
| `GOOGLE_AGENT_CLIENT_ID`, `GOOGLE_AGENT_CLIENT_SECRET` | Optional. The OAuth client for the agents' Gmail and Google Drive MCP (below) |
| `TRUSTED_PROXIES` | The reverse proxy in front (e.g. Nginx Proxy Manager): IPs or CIDRs, comma-separated. Without it every request seems to come from the proxy and the login limit blocks everyone at once |
| `BACKUP_OFFSITE_DIR` | A folder mounted from another machine (NFS, SMB…) that receives a copy of each daily dump. Without it the backups only live in the CT and the app warns the admins |

`TRUSTED_PROXIES` and `BACKUP_OFFSITE_DIR` can also be passed to the installer as environment
variables.

### Gmail and Google Drive MCP for the agents (optional)

Rules, stats, proposals, sending and the Drive tools use the Google REST APIs with the client
above. The agents can also use Google's official remote Gmail, Drive, Sheets and Docs MCP servers, which need a
second OAuth client:

1. In the same Google Cloud project, Google Auth Platform → Clients → create a new OAuth client
   (Web application) and tick **Use this client for an AI-powered agent**.
2. Add the same redirect URI, `<APP_URL>/api/connected-account/google/callback`.
3. Enable the **Gmail MCP API** (`gmailmcp.googleapis.com`) in the project. For Drive, also
   enable the **Google Drive MCP API** (`drivemcp.googleapis.com`), the **Google Sheets MCP API**
   (`sheetsmcp.googleapis.com`) and the **Google Docs MCP API** (`docsmcp.googleapis.com`), plus the
   Google Drive, Sheets and Docs APIs, and add the `drive.readonly`, `drive.file`, `spreadsheets` and
   `documents` scopes to the consent screen (Data access). One Drive consent connects all three
   servers; a Drive MCP connected before Sheets and Docs were added needs **Connect again** to grant
   them.
4. Set `GOOGLE_AGENT_CLIENT_ID` and `GOOGLE_AGENT_CLIENT_SECRET` in
   `/etc/myhomelab/myhomelab.env` and run `systemctl restart myhomelab`.
5. In the app: Apps → Gmail → the account → Account → Connections → **Connect MCP** (for Drive:
   Apps → Google Drive → Connections under the account card), and sign in with the same Google
   account (e.g. `you@example.org`).

Without these variables the MCP row shows "not configured" and the agents keep the API tools.
Google's policy from 1 February 2027 requires external AI agents to reach Gmail through MCP or the
CLI; agents calling the REST API directly are limited to the Standard tier.

> **Never change `TOKEN_ENCRYPTION_KEY`** once accounts are connected. It encrypts every
> stored token and password; with a different key none of them can be read again.

Everything else (Proxmox servers, connected apps, backup destinations) is configured per
user inside the app. The in-app **Help** page has step-by-step guides for each
integration.

### AI (Claude)

The installer (and every update) installs the Claude CLI at the version pinned in
`deploy/proxmox/claude-code.version`; a new Claude Code version only arrives when that file
changes. Sign it in once, either inside the CT as the service
user:

```bash
runuser -u myhomelab -- env HOME=/var/lib/myhomelab claude auth login
```

or by creating a token on a machine with a browser (`claude setup-token`) and pasting it in
**Settings → AI**. **Verify** there must show "Connected".

The machine login is the server owner's subscription, so only admins use it. Every other user
saves their own token (`claude setup-token`) in **Settings → AI**; without one, their chat,
workflows and jobs do not run.

## 4. Updating

### From the app (admin)

**Admin → Version** shows the installed version and the latest release; **Versions** lists
every release with its notes. You can update to any **newer** version (skipping versions is
safe; all migrations run). Going back is not allowed. A dialog shows progress and reloads
the page at the end.

How it works:

1. The backend runs unprivileged. It only writes the requested version to
   `/var/lib/myhomelab-updates/requests/request`.
2. A root systemd **`.path` unit** (`myhomelab-updater.path`) notices the file and starts
   `myhomelab-updater.service`, which runs `/usr/local/lib/myhomelab/update.sh --from-request`.
3. The script reads the request as the `myhomelab` user (and only if it is a regular file,
   not a symlink), writes progress to `state/status.json` and output to `state/update.log`,
   and runs one update at a time. Steps: fetch (root's copy of the repository, signature
   check, checkout of that commit), space (1.5 GB free for the app, 300 MB for the backups),
   node (the `.nvmrc` major version, latest patch), build (the running build — `node_modules`,
   `dist`, the Prisma client — is moved aside to `/opt/myhomelab/.previous-build` first; the
   backend keeps running meanwhile), stop, dump, migrate, configure, restart, publish. The
   backend only stops after the build, so the dump is taken with nothing writing and the old
   code never runs on the new schema. The new frontend goes live after the restart, and the
   previous version's `/assets` files stay until the next update, so pages already open keep
   working. Stage 1 copies the new version's scripts from root's copy of the repository to a
   root-only temporary folder and stage 2 runs from there; the configure step installs that copy
   in `/usr/local/lib/myhomelab`.
4. **Rollback**: if any step fails, it restores the database from the pre-update dump (if
   migrations had started) — loaded into a separate database and swapped in by name only at the
   end, so a dump that does not load leaves the current database untouched and the backend is
   started again instead of left stopped —, checks out the previous commit and moves the
   previous build back (**no download, no compile**; it only rebuilds when the build on disk
   was of an unknown commit), puts back the units, the nginx site, the cron and
   `/usr/local/lib/myhomelab` as they were, restarts and republishes the previous frontend — the
   app keeps running on the version it had.
5. **Installed version**: only an update that finishes (or a rollback that works) writes
   `state/installed-commit`, and the app shows that commit's version instead of git's `HEAD`.
   An update cut off half-way (power loss) leaves `HEAD` on the new tag with the old build:
   the next run starts from the recorded commit and builds again instead of saying "Already up
   to date". A `running` status older than 1 hour is shown as interrupted, and a new update
   can be requested. A failure before stage 2 puts the old checkout back.

The app refuses to update or restore MyHomeLab while an app update is installing or
verifying, an agent run is in progress, or (for an update) a restore is requested or running
— the message lists what is running. If the updater or the restorer still finds the lock
taken, it removes the request (and, for a restore, the zip and the password) and writes a
`failed` status, so the request does not stay queued. The request is always removed, even
when the running job is an update of its own (otherwise the `.path` unit re-triggers until
systemd stops watching it); a cron entry every 10 minutes restarts the `.path` units if systemd
did stop them, and a request still waiting after 15 minutes is shown as such in the app.

`/var/lib/myhomelab-updates` belongs to root. `requests/` (myhomelab, 750) only holds the
requests; `state/` (root:myhomelab, 750) holds the status, logs and lock, written with
`mktemp` in that folder and `mv`, so root never writes where the app user could plant a
symlink. Older installs move to this layout on their first update: the old `update.sh`
(from the repository) runs the new one after the checkout, which creates the folders, copies
itself to a root folder and carries on from there; during that update the status is also
written to the old folder (as `myhomelab`) for the old backend, and the old
`/var/lib/myhomelab/updates` is removed at the end.

The updater is protected against the OOM killer so that, under memory pressure, the kernel
kills the backend (restarted by the rollback) rather than the update itself.

PostgreSQL is protected too: a systemd drop-in (`postgresql@.service.d/myhomelab.conf`)
sets `OOMScoreAdjust=-900` and `Restart=on-failure`, and the backend unit has
`OOMScoreAdjust=500` and `OOMPolicy=continue`. Each Claude Code process the backend starts
raises its own score to 1000, so under memory pressure the kernel kills one agent run (that
request fails with an error) instead of the whole backend. An update study interrupted by a
restart counts as a failed attempt and is asked for again once by the workflow, so a study that
exhausts memory cannot put the backend in a restart loop. With several agents at once, 2 GB
is tight: 4 GB of RAM is recommended. The pre-update dump and the daily backup start a stopped cluster
before dumping instead of failing.

Logs: `journalctl -u myhomelab-updater`.

### From the console (inside the CT)

```bash
myhomelab-update             # latest release (tag vX.Y.Z)
myhomelab-update v1.4.0      # a specific release
myhomelab-update develop     # a branch (testing)
FORCE=1 myhomelab-update     # rebuild even if nothing changed
```

Before migrations, the database is dumped to
`/var/backups/myhomelab/myhomelab-<date>-before-update.sql.gz`.

> **Note on v2.0.0:** updating to v2.0.0 (or across it) runs a one-time `fresh_start`
> migration that empties every table except users, AI credentials and the exercise
> catalogue. Keep a copy of the pre-update dump if you need the old data.

## 5. Maintenance

```bash
journalctl -u myhomelab -f                       # backend logs
systemctl status myhomelab nginx postgresql
/usr/local/lib/myhomelab/backup.sh               # back up now
/usr/local/lib/myhomelab/backup.sh --verify      # back up now and test restoring it
gunzip -c /var/backups/myhomelab/<file>.sql.gz | runuser -u postgres -- psql -d myhomelab   # restore
```

A Proxmox `vzdump` of the container is useful too, but a snapshot taken while PostgreSQL is
running is not always consistent — the daily dump is what guarantees the database.

The daily dump waits for a running update or restore (same lock), leaves no `.tmp` behind on a
full disk and, with `BACKUP_OFFSITE_DIR` (must be a mount point), copies the dump there. **On
Sundays it is restored into a separate database** (`myhomelab_verify`), checked for users and
dropped. The result goes to `/var/lib/myhomelab-updates/state/backup-status.json`; every 30
minutes the backend reads it and notifies the admins when the last backup failed, is older
than 36 hours or has no copy outside the CT.

**Health.** `GET /api/system/health` (admins) checks the database, that every migration is
applied, the last backup, the free disk space and that Claude Code starts. `GET /api/healthz`
(public) only says whether the backend and the database answer (503 if not), for an external
monitor.

After a full-backup restore, the `Database:` and `TOKEN_ENCRYPTION_KEY:` lines of
`/root/myhomelab-credentials.txt` are updated to the restored values.

### Full MyHomeLab backups (Admin → Backup)

A full backup is a password-protected `.zip` (AES-256), `myhomelab-<date>.zip`, that opens
as a folder with one subfolder per area: `agentes/`, `documentos/`, `projetos/`, `tarefas/`,
`apps-ligadas/`, `ia/`, `servidores/`, `servicos/`, `email/`, `saude/`, `disparos/`,
`notificacoes/`, `backups/`, `utilizadores/`, … Every database table goes whole into a
`.jsonl` file (one JSON record per line) in its area's folder — a table with no folder yet goes
to `outros/`, so nothing is left out. Documents (`documentos/leitura/`, by folder) and agent
prompts (`agentes/*.md`) are also written as Markdown, to read. `manifest.json` lists the
tables, rows and columns; `LEIA-ME.txt` explains the folders. A backup made on the server is a
**mirror**: `_restauro/chaves.env` holds the whole environment file (read from
`MYHOMELAB_ENV_FILE`, which the systemd unit sets) except this machine's wiring
(`DATABASE_URL`, `HOST`, `PORT`) and variables that change how the shell or Node run, and
`_restauro/claude/` holds the Claude Code session (`.claude/` and `.claude.json` of the
`myhomelab` user; symlinks are skipped). Conversations, the assistant's memory, logs and the
connected apps' tokens are already in the tables. Outside the server only the keys that make the
stored logins readable go (`TOKEN_ENCRYPTION_KEY`, `JWT_SECRET`, `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET`). The export runs in one read-only snapshot
transaction and needs no `pg_dump`. Open it with 7-Zip, WinRAR or macOS using the **backup
password** set in Admin → Backup (Windows Explorer alone does not open AES zips). Without that
password a backup cannot be restored.

- **Download:** Admin → Backup → *Create and download*.
- **Scheduled:** add a backup job in the same section, to a Nextcloud destination or to
  *This server* (a `LOCAL` destination: a folder on the CT, `BACKUP_LOCAL_DIR`, by default
  `/var/lib/myhomelab/myhomelab-backups`; two such destinations cannot share a folder). With
  frequency and retention; a failed run is retried after an hour instead of waiting for the
  next full period, and a failed clean-up of old backups does not mark the backup as failed.
- **Restore from the app:** Admin → Backup → *Restore a backup* (file, password, type
  `REPOR`). The backend opens the zip with the password and checks it (a backup from a newer
  version than the installed one is refused), leaves it and the password in
  `$SYSTEM_UPDATES_DIR/requests/restore/` and writes `requests/restore-request`;
  `myhomelab-restore.path` runs `restore.sh --from-request` as root, which reads them as the
  `myhomelab` user.
- **Restore from the console** (also how you move to a new CT: install, then restore):

```bash
myhomelab-restore /root/myhomelab-2026-11-17_030000.zip            # asks for the password
myhomelab-restore /root/myhomelab-2026-11-17_030000.zip --active   # same, without standby
```

**A restored instance starts on standby.** `restore.sh` writes
`INSTANCE_STANDBY_SINCE=<now>` into the environment file (the backup's own value, if any, is
ignored, and backups never carry it): until an admin turns it on in Admin → Instance, no
scheduler runs — workflows, agent schedules, email rules, syncs, update installs, backups —, so a
mirror started while the original is still running does not do everything twice. A banner at the
bottom of the site says so. The choice made in Admin is stored in the `InstanceMode` table; a
restore newer than that choice wins. `--active` (console only) skips the standby.

`restore.sh` checks the zip, dumps the current database (`…-before-restore.sql.gz`) and copies
the environment file, stops the backend, and loads the data with
`node apps/backend/dist/src/cli/backup-tool.js import` (run as the `myhomelab` user, like the
`check` before it): in one transaction, with the foreign
keys made deferrable while loading, it empties every table and inserts the `.jsonl` rows
(`json_populate_recordset`; columns that no longer exist are skipped, new ones get their
default), then resets the sequences. It then merges the backup's environment into
`/etc/myhomelab/myhomelab.env` itself — every key except the machine's wiring and the unsafe
ones, and only values without characters the shell would expand
(an invalid value in one of the four login keys fails the restore; in any other key, this
server's value is kept) —, swaps in the Claude Code session (the previous one is kept until the
end, for the rollback), runs the migrations and starts the backend, then checks
`claude auth status` and reports it. If a step fails, it puts the previous database,
environment file and Claude Code session back. Everyone signs in again afterwards. Do not run
the original and the mirror at the same time: the Claude Code and Google sessions renew and the
other copy stops working.

## Network notes

- Service monitors and integrations are called **from the container**, not from the
  browser: the CT must reach the addresses you register (LAN, VLANs, firewall).
- There is no ICMP ping (the CT is unprivileged); monitors use HTTP(S) or a TCP port.
- The installer sets the container's time zone to `Europe/Lisbon`; several schedules (the
  daily summary, health reminders, "today" in email searches) currently use Lisbon time.
