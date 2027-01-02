# HTTP API

The backend has **no global prefix**: routes live at the root (`/auth/login`). In
development the base URL is `http://localhost:3100`; in production nginx serves the API
under `/api/…` and strips the prefix before proxying.

## Authentication and conventions

- **Session**: `POST /auth/login` sets an httpOnly `access_token` cookie (JWT,
  `sameSite: strict`, `secure` when served over HTTPS). Clients send it with
  `credentials: 'include'` / `withCredentials: true`.
  The JWT carries `aud: "session"` and the user's `tokenVersion` (`ver`); every request
  re-reads the user from the database (role included) and rejects the token if the user is
  gone or the version changed. Logging out bumps `tokenVersion`, ending that user's sessions
  on every device. Other JWTs signed with the same secret (the Google OAuth `state`, with
  `aud: "google-oauth-state"`) are rejected as sessions.
  The session ends after 3 days without requests; while in use, a request renews the cookie
  once the token is over an hour old, up to 30 days after the login (then sign in again).
  Passwords: 12 to 72 characters.
- **Personal API tokens**: instead of the cookie, a client can send
  `Authorization: Bearer mhl_…` with a token created in Settings → API access. Only its
  SHA-256 hash is stored; the token is shown once. A `READ` token only passes `GET`/`HEAD`;
  a `FULL` token does what the user does on the site, except `/api-tokens` and
  `/system/update` (always refused, whatever the case or encoding of the path) and writes
  under `/auth`, `/user` and `/instance`. Tokens may expire (1–365 days) and are
  revoked from the same card. Routes marked **JWT** accept either.
- **Login throttle**: 5 failed logins per client IP and username in 15 minutes, or 30 per
  username from any IP in 5 minutes, return **429**. Behind a reverse proxy set
  `TRUSTED_PROXIES` so the client IP is the real one (see [deployment](deployment.md)).
- **Request rate limit**: every client IP gets 1200 requests per minute, and 20 per minute on
  `/auth/login` and `/auth/register`; above that the API answers **429** with `Retry-After`.
  `/internal/*` (the local Claude Code bridge) is not counted.
- **Guards**: unless noted, every route requires a valid session (**JWT**). Routes marked
  **ADMIN** also require the admin role. Routes marked **public** need no session.
- **Ownership**: resources belong to a user; another user's resource returns **404**.
- **Validation**: request bodies are validated by DTOs; unknown fields are stripped.
- **Errors**: 400 invalid input · 401 no/expired session · 403 wrong role · 404 not found or
  not yours · 409 conflict · 412 AI not configured (`AI_KEY_MISSING` / `AI_KEY_INVALID`) ·
  429 AI subscription limit (`AI_RATE_LIMITED`) · 502 an external system failed ·
  503 AI unavailable or updates disabled. Many errors include a machine-readable `code`.
- **Streams**: routes marked **SSE** are Server-Sent Events.
- Route order matters in Nest: literal routes (`reorder`) are declared before `:id`.

The frontend mirrors these paths in `apps/frontend/src/Service/endPoints.ts`; add new routes
there too.

---

## Health check

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/` | public | Returns `"Hello World!"`; used as a health check |

## Auth · `/auth`

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/auth/register` | public | Create the first user (becomes ADMIN); 403 once any user exists |
| POST | `/auth/login` | public (credentials) | Log in; sets the session cookie |
| POST | `/auth/logout` | JWT | End the session: bumps `tokenVersion` (all of the user's sessions) and clears the cookie |
| GET | `/auth/me` | JWT | Current user `{ id, username, role }` |

## API tokens · `/api-tokens`

Session cookie only: a personal token cannot list, create or revoke tokens.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api-tokens` | session | The user's tokens `{ id, name, scope, prefix, lastUsedAt, expiresAt, createdAt }` |
| POST | `/api-tokens` | session | Create `{ name, scope: READ\|FULL, expiresInDays? }`; the response carries `token`, shown only this once |
| DELETE | `/api-tokens/:id` | session | Revoke (204) |

## Houses · `/houses`

The places where the user has equipment, and the rooms inside them. Proxmox servers, TP-Link routers and the SONOFF Dongle (Zigbee) can belong to a house and to one of its rooms; the Servers page groups servers by house and shows the room.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/houses` | JWT | The user's houses by name `{ id, name, address, serverCount, routerCount, rooms: [{ id, name, serverCount, routerCount }] }` |
| POST | `/houses` | JWT | Create `{ name, address? }` (409 if the name exists) |
| PATCH | `/houses/:id` | JWT | Rename or change the address |
| DELETE | `/houses/:id` | JWT | Delete (204); its servers and routers are only unlinked, its rooms are deleted |
| POST | `/houses/:id/rooms` | JWT | Add a room `{ name }` (409 if the house already has it) |
| PATCH | `/houses/:id/rooms/:roomId` | JWT | Rename a room |
| DELETE | `/houses/:id/rooms/:roomId` | JWT | Delete a room (204); what was in it stays in the house |

## Users · `/user`

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/user/me` | JWT | Current user |
| GET | `/user` | ADMIN | List users |
| POST | `/user` | ADMIN | Create a user (public registration is closed after the first) |
| GET | `/user/me/reset` | JWT | What "Reset everything" would delete (counts) |
| POST | `/user/me/reset` | JWT (session only) | "Reset everything": `{ confirm: "APAGAR", password }` deletes all of the caller's data and keeps only the account (same id, password and session); 403 on a wrong password, 429 after 5 wrong passwords in 15 minutes, 409 while one of their updates, schedules, workflows, backups, chat turns or calendar/task syncs is running. External services are not touched |

## Service catalogue · `/category`, `/service`

| Method | Path | Purpose |
|---|---|---|
| POST | `/category` | Create a category (409 if the name exists) |
| GET | `/category` | List categories, ordered |
| GET | `/category/with-services` | Categories with their services |
| GET | `/category/:id` | One category |
| PATCH | `/category/reorder` | Reorder categories (must contain every id) |
| PATCH | `/category/:id` | Rename |
| DELETE | `/category/:id` | Delete an empty category (409 while it still has services) |
| POST | `/service` | Create a service shortcut |
| GET | `/service` | List services |
| GET | `/service/:id` | One service |
| PATCH | `/service/reorder` | Reorder services within a category |
| PATCH | `/service/:id` | Update, or move to another category |
| DELETE | `/service/:id` | Delete |

## Connected apps · `/connected-account`

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/connected-account` | JWT | List connected apps (optional `?provider=`); never returns secrets. Each account carries `appHost` and `appBaseUrl` (the address as saved, without any `user:password@`). The create (`POST /connected-account/<app>`) and `PATCH` routes return the same secret-free view. Creating an account that already exists (same address, and for Forgejo the same user) updates its credentials instead of returning 409, so its history and machine link are kept |
| GET | `/connected-account/google/connect` | JWT | Redirect to Google consent (`?kind=gmail\|tasks\|drive`) |
| GET | `/google-drive/links` | JWT | Drive folders and files linked to projects, all accounts (`?projectId=` for one project); Jarvis only changes these |
| GET | `/google-drive/:accountId/links` | JWT | The same, for one account |
| GET | `/google-drive/:accountId/browse` | JWT | Folder browser: `?folderId=` (`root` = My Drive, the default; `shared` = Shared with me; or a folder id) and `?pageToken=`; returns `{ folderId, breadcrumb, items: [{ id, name, mimeType, isFolder }], nextPageToken }` (100 per page) |
| POST | `/google-drive/:accountId/links` | JWT | Link a Drive folder or file to a project: `{ fileId, projectId }` (or `target`, a pasted link or id) |
| DELETE | `/google-drive/links/:id` | JWT | Remove a link |
| GET | `/connected-account/google/callback` | public | Google OAuth callback; authorised by a signed, short-lived `state` whose nonce must match the httpOnly `google_oauth_nonce` cookie set by the `connect` route (so only the browser that started the consent can finish it) |
| POST | `/connected-account/nextcloud` | JWT | Connect a Nextcloud account |
| GET | `/connected-account/:id/nextcloud-status` | JWT | Nextcloud version, apps and app updates |
| POST | `/connected-account/forgejo` | JWT | Connect a Forgejo instance (token) |
| GET | `/connected-account/:id/forgejo-status` | JWT | Forgejo account, repositories and version |
| POST | `/connected-account/opengym` | JWT | Connect openGym with a pairing code |
| GET | `/connected-account/:id/opengym-status` | JWT | openGym profile, routines, workouts and version |
| POST | `/connected-account/trek` | JWT | Connect a TREK (travel planner) instance |
| GET | `/connected-account/:id/trek-status` | JWT | TREK settings, MCP status and version |
| PUT | `/connected-account/:id/trek-mcp` | JWT | Set or clear the TREK MCP machine client |
| PUT | `/connected-account/:id/opengym-mcp` | JWT | Set or clear the openGym MCP API token (`ogt_…`) |
| POST | `/connected-account/gametracker` | JWT | Connect GamesTracker Vault with a personal API token (`gtv_…`) |
| GET | `/connected-account/:id/gametracker-status` | JWT | GamesTracker user, shelf counts, hours, rating and version |
| POST | `/connected-account/immich` | JWT | Connect Immich with an API key |
| GET | `/connected-account/:id/immich-status` | JWT | Immich user, key permissions, photos, videos, disk, failed jobs, paused queues and version |
| POST | `/connected-account/paperless` | JWT | Connect Paperless-ngx with an API token |
| GET | `/connected-account/:id/paperless-status` | JWT | Paperless user and permissions, documents, inbox, disk, health problems, failed tasks and version |
| POST | `/connected-account/solidtime` | JWT | Connect solidtime with a personal API token (one organisation per connection) |
| GET | `/connected-account/:id/solidtime-status` | JWT | solidtime user, organisation and role, running timer, last 7 days, projects and clients |
| POST | `/connected-account/stirling` | JWT | Connect Stirling-PDF with an API key |
| GET | `/connected-account/:id/stirling-status` | JWT | Stirling-PDF operations (and how many are disabled), admin key, MCP tools (or why not: `mcpReason`, `mcpError`) and version |
| POST | `/connected-account/:id/stirling-mcp` | JWT | Turn on Stirling-PDF's MCP with the API key (admin key) and restart it |
| POST | `/connected-account/custom-app` | JWT | Add a custom app: `{ displayName, baseUrl (http/https), serverConnectionId, guestVmid? }`, or `{ displayName, baseUrl, hostAccountId, hostResourceUuid?, hostResourceName? }` for an app that runs inside one of the user's Coolify accounts: the server and guest are copied from that Coolify (400 when it has no server yet) and it is marked as installed by it. When that Coolify later moves, the custom apps it hosts that were on the same server and guest move with it. No credentials and no version check; the address is kept in `baseUrl`, so the app gets a service monitor (the same address again only renames it) |
| POST | `/connected-account/plane` | JWT | Connect Plane with a personal token and a workspace |
| GET | `/connected-account/:id/plane-status` | JWT | Plane user, workspace, edition, projects and version |
| POST | `/connected-account/gitea-mirror` | JWT | Connect Gitea Mirror with an API key |
| GET | `/connected-account/:id/gitea-mirror-status` | JWT | Gitea Mirror health, repositories by status, failures, MCP tools and version |
| POST | `/connected-account/github` | JWT | Connect GitHub with a personal access token (fine-grained or classic): `{ token, displayName? }`. Checked with `GET /user`; the same login again updates the same connection. No version check |
| GET | `/connected-account/:id/github-status` | JWT | GitHub `login`, `name`, `avatarUrl`, `htmlUrl`, `scopes` (classic tokens only), `tokenExpiresAt` and `rateLimit` (`limit`, `remaining`, `used`, `resetAt`) |
| POST | `/connected-account/jellyfin` | JWT | Connect Jellyfin with an API key |
| GET | `/connected-account/:id/jellyfin-status` | JWT | Jellyfin server, libraries, item counts, users, who is playing, pending restart and version |
| POST | `/connected-account/dispatcharr` | JWT | Connect Dispatcharr with an admin's API key |
| GET | `/connected-account/:id/dispatcharr-status` | JWT | Dispatcharr user, channel and stream counts, M3U accounts, EPG sources, live channels, clients and version |
| POST | `/connected-account/coolify` | JWT | Connect a Coolify instance (`baseUrl`, `apiToken`, optional `displayName` and location) |
| GET | `/connected-account/:id/coolify-status` | JWT | Current Coolify state: team, servers and unreachable ones, projects, resource counts, unhealthy resources, MCP tool count, version |
| POST | `/connected-account/pbs` | JWT | Connect a Proxmox Backup Server (`baseUrl`, `tokenId` as `user@realm!name`, `tokenSecret`, optional `fingerprint` — the SHA-256 of a self-signed certificate, the only certificate trusted —, `displayName` and location) |
| GET | `/connected-account/:id/pbs-status` | JWT | Current PBS state: version, latest version, token id, datastores with space, server uptime/CPU/memory (null when the token cannot read it) |
| POST | `/connected-account/frigate` | JWT | Connect Frigate (`baseUrl`; optional `username` and `password` for the authenticated port 8971 — leave them empty on the internal port 5000 —, `displayName` and location); the same address takes the new login |
| POST | `/connected-account/media-app` | JWT | Connect Radarr, Sonarr, Prowlarr, Bazarr or qBittorrent (`kind`, `baseUrl`; `apiKey` from Settings → General for the first four, `username` and `password` of the WebUI for qBittorrent — leave them empty when the WebUI skips the login on that network —, optional `displayName` and location); the same address takes the new credentials |
| GET | `/connected-account/:id/media-app-status` | JWT | Current state of one of those apps: version, details, items, missing, queue (with the first 20 entries), the app's own health warnings, the qBittorrent transfer speeds and the latest version |
| GET | `/connected-account/:id/frigate-status` | JWT | Current Frigate state: cameras with FPS, detectors with inference speed, uptime, version and latest version |
| GET | `/connected-account/:id/coolify-resources` | JWT | Read-only list of the Coolify's applications, services and databases `[{ uuid, name, kind }]`, for "Where it runs → Installed by" |
| POST | `/connected-account/nginx-proxy-manager` | JWT | Connect a Nginx Proxy Manager (`baseUrl`, `email`, `password`, optional `displayName` and location) |
| GET | `/connected-account/:id/nginx-proxy-manager-status` | JWT | Current state: user, host counts, disabled and nginx-error hosts, certificates and those expiring within 30 days, version |
| POST | `/connected-account/tplink-router` | JWT | Connect a TP-Link router (Archer) with the local management password (`baseUrl`, optional `username` — default `admin` —, `password`, optional `displayName`, location, `houseId` and `roomId`); detects the login scheme and reads the model and firmware |
| GET | `/connected-account/:id/tplink-router-status` | JWT | `{ connection, router, version }` (`connection.kind` and `router.kind`: `router` or `extender`; `router.repeater` is an extender's backhaul to the main router, `null` on a router): `connection.state` is `connected`, `disconnected` (session interrupted or router unreachable — not an error, retried every 5 minutes, `nextRetryAt`) or `failed` (password refused); `router` has firmware, WAN/LAN, CPU and memory, Wi-Fi networks, devices, ports, mesh, DHCP leases and reservations, port forwards and access control (`null` when not connected). `?force=1` tries right away (while the router is down, at most once every 30 seconds) |
| POST | `/connected-account/zigbee-dongle` | JWT | Connect a SONOFF Dongle-M (Zigbee coordinator) by its web panel address: `{ baseUrl, password?, displayName?, houseId?, roomId? }`. With a password it must log in to the panel's WebSocket (`/api/ws`, user `admin`, SHA-256 digest); without one the panel (or, if the panel does not answer, the Zigbee port 6638) must answer. The same address again updates the same connection. Read-only: nothing is ever changed on the dongle |
| GET | `/connected-account/:id/zigbee-dongle-status` | JWT | `{ online, loggedIn, passwordRequired, passwordSaved, reachable, error, checkedAt, version, dongle, raw }`: `dongle` has `name`, `model`, `hostname`, `esp32Version`/`esp32Latest`, `mg24Mode`, `mg24Firmware`/`mg24Latest`, `mg24Sdk`, `baudrate`, `ieee`, `serialConnected`, `haConnected` (someone — Home Assistant or Zigbee2MQTT — on the Zigbee port), `connectedFor` and `uptime` (seconds), `ip`, `mac`, `network` and the last `notifications` (`null` when it could not log in); `raw` holds the panel messages as received. Offline is not an error (`online: false` with `error`). Each read opens the WebSocket, reads for up to ~4 s and closes it (the dongle accepts few connections) |
| POST | `/connected-account/netbird` | JWT | Connect NetBird (WireGuard mesh VPN) with a service user's personal access token: `{ token, baseUrl?, displayName?, houseId?, roomId? }`. `baseUrl` defaults to the cloud (`https://api.netbird.io`); for a self-hosted NetBird use the management address. The token is checked against the management API (`Authorization: Token …`) before it is stored encrypted. |
| GET | `/connected-account/:id/netbird-status` | JWT | Read-only: `{ checkedAt, user, account (domain, dnsDomain, networkRange, login expiration, peer approval), peers [{ id, name, hostname, ip, connected, lastSeen, os, version, groups, sshEnabled, loginExpired, approvalRequired }], peersOnline, groups, policies, routes, networks, nameserverGroups, setupKeys }`. Parts the token cannot read come back empty. |
| POST | `/connected-account/google-cloud` | JWT | Connect Google Cloud with a service account key: `{ serviceAccount (the key JSON), projectId?, displayName?, servers?, scope? (account|project), allowDelete? }`. Checks that Google issues a token for it; the key is stored encrypted, `servers` defaults to gcloud, Resource Manager, Cloud Run, Compute Engine, Logging and Monitoring |
| GET | `/connected-account/:id/google-cloud-status` | JWT | Read-only: `{ serviceAccount, scope, allowDelete, project { projectId, displayName, state, parent, error }, projects [{ projectId, displayName, state }] | null, projectsError, permissions { view, enableApis, manageIam, deleteProject, createProjects, billing } (true/false/null, via testIamPermissions), servers [{ key, name, url, service, enabled, tools, readTools, error }], checkedAt }` |
| PATCH | `/connected-account/:id/google-cloud` | JWT | `{ servers?, projectId?, scope?, allowDelete? }`: turn Google MCP servers on or off, change the project, the scope or whether agents may delete; returns the status |
| POST | `/connected-account/:id/tplink-router-action` | JWT | An action: `wifi`, `block`, `unblock`, `accessControl`, `reservationAdd`, `reservationDelete`, `portForwardAdd`, `portForwardDelete`, `wanRenew`, `reboot` → `{ ok, message, connection }` (`ok: false` = disconnected, not an error) |
| POST | `/connected-account/clickhouse` | JWT | Connect a ClickHouse (`baseUrl`, `username`, `password`, optional `displayName`, `serverConnectionId`, `guestVmid`) |
| GET | `/connected-account/:id/clickhouse-status` | JWT | Current ClickHouse status (user, uptime, databases, tables, rows, bytes, disk, running queries, version) |
| POST | `/connected-account/postgres` | JWT | Connect a PostgreSQL server (`host`, `port`, `database`, `username`, `password`, `ssl` = `off`/`on`/`no-verify`, optional `displayName`, `serverConnectionId`, `guestVmid`) |
| GET | `/connected-account/:id/postgres-status` | JWT | Current PostgreSQL status (user, superuser, database, SSL, uptime, connections/limit, standby, databases with sizes, version) |
| POST | `/connected-account/vaultwarden` | JWT | Connect a Vaultwarden (address + admin token) |
| GET | `/connected-account/:id/vaultwarden-status` | JWT | Users, invited/disabled/without 2FA, organizations, database and version |
| POST | `/connected-account/infisical` | JWT | Connect an Infisical (address + Machine Identity client ID and secret) |
| GET | `/connected-account/:id/infisical-status` | JWT | Projects and environments the identity sees, and whether an update is available |
| GET | `/connected-account/:id/trek-tools` | JWT | Tools exposed by TREK's MCP server |
| POST | `/connected-account/home-assistant` | JWT | Connect Home Assistant (admin token) |
| GET | `/connected-account/:id/home-assistant-status` | JWT | Entities, automations, pending updates and version |
| POST | `/connected-account/adguard` | JWT | Connect AdGuard Home |
| GET | `/connected-account/:id/adguard-status` | JWT | Protection, stats, filters and version |
| PUT | `/connected-account/:id/adguard-settings` | JWT | Set the filter refresh interval |
| POST | `/connected-account/:id/adguard-refresh-filters` | JWT | Refresh blocklists now |
| GET | `/connected-account/:id/cron-jobs` | JWT | The app's cron jobs (fixed tasks in code) with interval, `enabled`, `stopped` (`account` = the account is disconnected, `failures` = paused after 10 failures in a row, or `null`), `failCount`, last and next run, `running` and `runs` (the last 10: `startedAt`, `finishedAt`, `ok`, `count`, `error`, `trigger`) |
| PUT | `/connected-account/:id/cron-jobs/:key` | JWT | `{ intervalMinutes, time?, options? }` (0 = off, 60, 360, 720, 1440, 10080; the AI jobs `gmail.summary` and `gmail.rule_proposals` take 6 hours at least; `gmail.rule_proposals` takes `options: { mode: 'auto' | 'approve' }`; with 1440, `time` is the Lisbon `HH:mm` it runs at every day, `null` = 24 h after the last run). A paused job stays paused. When turning `gmail.summary` on while an enabled workflow does the same, the response carries a `warning` |
| PUT | `/connected-account/:id/cron-jobs/:key/enabled` | JWT | `{ enabled }` — pause or resume without losing the interval (resuming resets the failure count and runs within a minute; may carry the same `warning`) |
| POST | `/connected-account/:id/cron-jobs/:key/run` | JWT | Run a cron job now, in the background: returns at once with `running: true`; poll the list |
| GET | `/servers/:id/cron-jobs` | JWT | A Proxmox server's cron jobs (the disk almost full alert), same shape |
| PUT | `/servers/:id/cron-jobs/:key` | JWT | `{ intervalMinutes, options? }` — the disk alert takes 0, 1, 5, 15, 30, 60 or 1440 minutes and its options |
| PUT | `/servers/:id/cron-jobs/:key/enabled` | JWT | `{ enabled }` — pause or resume |
| POST | `/servers/:id/cron-jobs/:key/run` | JWT | Run a server cron job now, in the background |
| GET | `/connected-account/:id/gmail-stats` | JWT | Inbox counts (threads) |
| GET | `/connected-account/:id/mcp` | JWT | Status of the account's official Google MCP connection (Gmail or Google Drive; own account only, else 404): `{ available, configured, connected, scopes, toolCount, checkedAt, lastError, connectedAt, servers }`, where `servers` is `[{ key, name, state }]` per MCP server of the app (Gmail; or Drive, Sheets and Docs), `state` `on`, `error` (failed the last check) or `missing` (its scope is not in the consent). `configured` is false when the agent OAuth client (`GOOGLE_AGENT_CLIENT_ID` / `_SECRET`) is not set |
| GET | `/connected-account/:id/mcp/connect` | JWT | 302 to Google consent with the agent OAuth client and the app's scopes (Gmail: `gmail.modify`; Drive: `drive.readonly` + `drive.file` + `spreadsheets` + `documents`, one consent for the Drive, Sheets and Docs MCP servers; both with `userinfo.email`, offline); 400 when that client is not configured. Google returns to `/connected-account/google/callback`, which redirects to `<FRONTEND_URL>/MyHomeLab/Apps/Gmail/<id>?mcp=ok|cancelled|failed|wrong-account` (Gmail) or `<FRONTEND_URL>/MyHomeLab/Apps/GoogleDrive/<id>?mcp=…` (Drive) (`wrong-account` = signed in with a different Google account than the connected one) |
| POST | `/connected-account/:id/mcp/check` | JWT | Refresh the token, list the tools (`tools/list`) of every granted MCP server in parallel and return the status with the new `toolCount` (sum of the working servers) and `lastError` (the failed servers' errors) |
| DELETE | `/connected-account/:id/mcp` | JWT | 204. Revoke the MCP token at Google and remove the MCP connection; the API connection (rules, stats, sending) is untouched |
| GET | `/connected-account/:id/updates` | JWT | All tracked new versions of this app |
| PATCH | `/connected-account/:id` | JWT | Where the app runs (server / guest), the house and room (`houseId`, `roomId`, routers; `null` clears them; the room must belong to the house, and changing the house without a room clears it) and "Installed by": `hostAccountId` (one of the user's Coolify accounts, never the account itself; `null` means installed directly and clears the resource) with `hostResourceUuid` / `hostResourceName`; `displayName` and `baseUrl` only for a custom app (400 for any other provider). When the Gmail rules run is the `gmail.rules_run` cron job; how often proposals are analysed, and whether they are applied straight away, is the `gmail.rule_proposals` cron job |
| DELETE | `/connected-account/:id` | JWT | Disconnect (soft delete; reconnecting the same app — same address, user and email — revives the same row, so agent permissions, workflows, backups, shortcuts and Drive links keep working). On a Google account it also revokes the access at Google (API and agent MCP tokens) and removes the MCP connection, unless another connected Google account uses the same email (Google revokes the whole grant) |

## Gmail rules · `/connected-account/:accountId/email-rule`

| Method | Path | Purpose |
|---|---|---|
| POST | `…/email-rule` | Create a rule (conditions + actions). Archiving can wait: `removeFromInboxAfterMinutes` (30, 60, 240 or 360; wins over `removeFromInboxAfterDays`) only archives emails already that old, checked on every run with Gmail `before:<epoch seconds>` |
| GET | `…/email-rule` | List the account's rules |
| POST | `…/email-rule/run` | Run the rules now (`scope` `INBOX` or `ALL`); to run them on a schedule, a workflow with a Gmail **Run the rules** step (`rules.run`; there is a ready-made template) |
| POST | `…/email-rule/preview` | Test conditions without saving (body = a rule): how many emails from the last 90 days match (`count`, `capped` at 100, `matchesEverything`) and three `samples` (`from`, `subject`, `receivedAt`, `inInbox`); changes nothing |
| GET | `…/email-rule/suggestions` | What the rule form suggests: `paths` used by this account's rules (with how many rules), the user's Gmail `labels`, and the most common inbox `senders` of the last 30 days |
| PATCH | `…/email-rule/reorder` | Reorder rules |
| GET | `…/email-rule/:id` | One rule |
| PATCH | `…/email-rule/:id` | Update a rule |
| DELETE | `…/email-rule/:id` | Delete a rule |

## Proposed Gmail rules · `/connected-account/:accountId/email-rule-proposal`

While proposals are pending, a "Needs you" notification (subject `email-rule-proposals:<accountId>`)
lists them in Notifications, where the user accepts or rejects each one; it closes by itself when
none are left.

| Method | Path | Purpose |
|---|---|---|
| GET | `…/email-rule-proposal` | Pending and recently decided proposals |
| POST | `…/email-rule-proposal/analyze` | Analyse unlabelled mail now and propose rules (needs AI) |
| POST | `…/email-rule-proposal/implement-all` | Turn every pending proposal into a rule |
| PATCH | `…/email-rule-proposal/:id` | Edit a proposal |
| POST | `…/email-rule-proposal/:id/implement` | Turn one proposal into a rule |
| POST | `…/email-rule-proposal/:id/dismiss` | Dismiss (won't be proposed again) |
| POST | `…/email-rule-proposal/:id/restore` | Bring a dismissed proposal back |

## Agents · `/agent`

| Method | Path | Purpose |
|---|---|---|
| GET | `/agent` | The user's agent team with live status (created on first call) |
| GET | `/agent/tools` | Tool catalogue: name, group, read/write |
| POST | `/agent` | Create an agent. With `template` (the key of a built-in agent, e.g. `infra`) it keeps the built-in instructions (empty `prompt`, or the same text) and, when free, the template's key, so the starter documents linked to that key find it |
| PATCH | `/agent/:id` | Update an agent (the CEO cannot be deactivated or re-parented) |
| GET | `/agent/:id/references` | What deleting the agent changes, one line per kind: `[{ field, text }]` (`schedules`, `workflows`, `workflowNodes`, `appAccess`, `docLinks`, `projects`) |
| DELETE | `/agent/:id` | Delete an agent (not the CEO); its reports move to its manager, its schedules move to the manager disabled, its per-app access and document links are deleted, workflows lose it as the default agent and it leaves its projects |
| GET | `/agent/access` | Per-agent access level for an app or server (`?type=APP\|SERVER&targetId=`) |
| PUT | `/agent/access` | Set an agent's access level (none / read / write, or reset) |
| GET | `/agent/permissions` | Assistant-wide denied permission areas |
| PUT | `/agent/permissions` | Save denied permission areas |
| GET | `/agent/logs` | Agent activity log (paged); end lines carry `tokensIn`, `tokensOut` and `costEur` when known |
| GET | `/agent/logs/stream` | **SSE** — new log lines |
| GET | `/agent/stream` | **SSE** — live activity of every agent, starting with a snapshot |

## Assistant · `/assistant`

| Method | Path | Purpose |
|---|---|---|
| GET | `/assistant/conversations` | List conversations, most recent first (`?limit=`, default 200, up to 2000; the website and the app ask for 200 more with *Show more*) |
| POST | `/assistant/conversations/task/:taskId` | Get or create the conversation of a board task |
| GET | `/assistant/conversations/:id/messages` | Messages of a conversation |
| PATCH | `/assistant/conversations/:id` | Rename a conversation |
| DELETE | `/assistant/conversations/:id` | Delete a conversation |
| POST | `/assistant/chat` | Send a message to Jarvis (JSON, or multipart with up to 5 `files`: PDF, Word, Excel, CSV, text, images; 20 MB each); returns the reply and the documents used |
| GET | `/assistant/files/:id` | A file sent in the chat (PDF and images open inline, the rest downloads) |
| POST | `/assistant/preview-style` | Re-answer the last question with draft instructions (no tools, nothing saved) |
| GET | `/assistant/memory` | The assistant's memory of the user: `{ enabled, memories, notes, tidiedAt, tidyNote }` — each memory has `source` (`said`, `inferred` or `user`) and `conversationId` (when that conversation still exists); notes = the agents' own documents |
| POST | `/assistant/memory` | Add a memory written by the user (`{ text, kind? }`, `kind` `STYLE` or `ABOUT`) |
| PATCH | `/assistant/memory/:id` | Change a memory's text or kind |
| DELETE | `/assistant/memory/:id` | Forget one memory |
| DELETE | `/assistant/memory` | Forget all memories (`{ deleted }`) |
| PATCH | `/assistant/memory/settings` | Turn the memory on or off (`{ enabled }`) |

`POST /assistant/chat` also returns `memoryNote` (`{ saved, forgotten }`) when the memory changed
with that question; the same note is saved on the reply (`ChatMessage.memoryNote`).

## AI provider and usage · `/ai`

| Method | Path | Purpose |
|---|---|---|
| GET | `/ai/providers` | The two AI providers (`claude-code`, `claude-api`): key hint, models and whether each is in use |
| GET | `/ai/providers/claude-code/status` | Whether the Claude CLI is installed and signed in |
| PUT | `/ai/providers/claude-code` | Save a subscription token (tested first) |
| DELETE | `/ai/providers/claude-code` | Remove the token (admins fall back to the machine login; other users have no AI until they save one) |
| GET | `/ai/providers/claude-code/models` | Models available to the subscription |
| PUT | `/ai/providers/claude-code/models` | Choose the main and agent models |
| PUT | `/ai/providers/claude-api` | Save an Anthropic API key (tested first) |
| DELETE | `/ai/providers/claude-api` | Remove the API key (the mode goes back to Claude Code) |
| GET / PUT | `/ai/providers/claude-api/models` | The API's models |
| GET | `/ai/providers/routing` | The mode (`claude-code`, `claude-api` or `mixed`), whether the API can be chosen, the Claude Code concurrency limit and what is running or waiting now |
| PUT | `/ai/providers/routing` | `{ mode?, maxClaudeCodeRuns? (1–6) }` — the API and Mixed modes need the API key |
| GET | `/ai/usage` | Token usage and estimated cost for a month, by agent, source and day, with `budget` and `hardStop` |
| PUT | `/ai/usage/budget` | `{ monthlyBudget, hardStop? }` — set or clear the monthly budget (alerts at 80% and 100%); `hardStop` (default on) stops automatic work at 100%: triggers, AI cron jobs, workflow AI and agent steps and update studies are refused with a clear error and one notification; chat keeps working |

## Internal (loopback only)

These routes refuse anything that does not come from the machine itself or that came
through nginx (`X-Forwarded-For` present).

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/internal/mcp/:id` | per-run token | MCP (JSON-RPC) bridge through which a running agent calls MyHomeLab tools. A call still running after 20 s switches to an SSE response (a comment every 30 s, then the result as a `message` event) when the client accepts `text/event-stream` |
| GET | `/internal/mcp/:id` | — | Always 405 (no server-sent notifications) |
| POST | `/internal/terminal/session` | local terminal token | Session for the local read-only terminal (`npm run claude`) |

## Servers · `/servers`

| Method | Path | Purpose |
|---|---|---|
| GET | `/servers` | List the user's Proxmox servers (secrets never returned) |
| POST | `/servers` | Add a server (API token); tested before saving; optional `houseId` |
| PATCH | `/servers/:id` | Update a server (re-tested if the connection changes); `houseId` puts it in one of the user's houses, `null` takes it out; `roomId` puts it in a room of that house (changing the house without a room clears it) |
| DELETE | `/servers/:id` | Remove a server (`?force=true` if monitors use it) |
| GET | `/servers/:id/check` | Connection check: version, nodes, guests |
| GET | `/servers/:id/guests` | VMs and containers |
| GET | `/servers/:id/dashboard` | Nodes, storages, guests and history (`?timeframe=`) |
| GET | `/servers/:id/disks` | Disk health (SMART, ZFS pools), read now |
| GET | `/servers/:id/updates` | Pending package and Proxmox VE updates per node |
| GET | `/servers/:id/commands` | History of SSH commands run by agents |
| POST | `/servers/:id/ssh` | Enable SSH: generate a key pair, returns the public key |
| PATCH | `/servers/:id/ssh` | Change SSH user or port |
| DELETE | `/servers/:id/ssh` | Disable SSH and delete the keys |
| GET | `/servers/:id/ssh/test` | Test the SSH connection |
| POST | `/servers/:id/ssh/host-key/reset` | Trust the server's new SSH host key (after a reinstall): forgets the stored fingerprint, the next connection stores the new one; returns the server |

SSH uses trust on first use: the first connection stores the server's host key fingerprint (`sshHostKey`, OpenSSH `SHA256:` format, and `sshHostKeyAt`, both in the server view); later connections with a different key are refused with a message saying so, until the key is trusted again. Changing the server's `host` also forgets the stored key.

## MyHomeLab MCP servers · `/mcp-servers`

| Method | Path | Purpose |
|---|---|---|
| GET | `/mcp-servers` | `{ servers, apps }`: the MyHomeLab MCP servers (built-in ones created on first read) and, read-only, the connected apps' MCPs |
| POST | `/mcp-servers/probe` | Tools of an address, or of a local program (`transport: 'stdio'`, `command`, `args`, `env`; ADMIN only), without saving |
| POST · PATCH · DELETE | `/mcp-servers` · `/mcp-servers/:id` | Add, change, delete (built-in ones cannot be deleted; local programs are ADMIN only, `env` is stored encrypted and only its names come back as `envKeys`) |
| POST | `/mcp-servers/:id/test` | Read and save the tools |

## Service monitors · `/service-monitors`

| Method | Path | Purpose |
|---|---|---|
| GET | `/service-monitors` | List HTTP/TCP monitors (status from the workflows' Ping step or Check now; no scheduler) |
| POST | `/service-monitors` | Create a monitor (tested immediately) |
| PUT | `/service-monitors/:id` | Update a monitor |
| DELETE | `/service-monitors/:id` | Delete a monitor and its notifications |
| POST | `/service-monitors/:id/check` | Check now (saves the status, no notification) |

## Documents · `/docs`

| Method | Path | Purpose |
|---|---|---|
| GET | `/docs` | Document index with filters and search |
| GET | `/docs/targets` | Things a document can be linked to |
| GET | `/docs/linked` | Documents linked to a target (`?type=&targetId=`) |
| GET | `/docs/proposals` | Pending agent proposals, each with `changes` (title, folder, links and tags it would change); `?conversationId=` keeps only those made in that chat conversation |
| POST | `/docs/proposals/:id/approve` | Approve a proposal (optionally edited); 409 while another approval of it is being applied |
| POST | `/docs/proposals/:id/reject` | Reject a proposal |
| GET | `/chat-approvals?conversationId=` | Pending chat cards of a conversation: an email to send, a team change or an update to install, waiting for the user's yes |
| POST | `/chat-approvals/:id/approve` | Approve a card: sends the email, applies the team change or puts the update in Ready to update (`status` FAILED with `result` when it fails) |
| POST | `/chat-approvals/:id/reject` | Reject a card |
| POST | `/docs/starter` | Create any missing starter documents (general rules, process docs, one rules doc per connected app) |
| GET | `/docs/sections` | The user's folders (`{ id, name, parentId, position }`), nested with no depth limit |
| POST | `/docs/sections` | Create a folder (`{ name, parentId? }`) |
| PATCH | `/docs/sections/:id` | Rename or move a folder (no cycles) |
| DELETE | `/docs/sections/:id` | Delete a folder; its documents and subfolders move up one level |
| PATCH | `/docs/order` | Save the order after drag and drop: `{ sections?, docs? }`, each a list of ids in their new order (writes `position`; 204) |
| DELETE | `/docs` | Delete all the user's documents, folders and document proposals, to start over (cannot be undone; `{ docs, sections }` deleted) |
| GET | `/docs/templates` | Template sets (installed and from the repository's `main`) |
| POST | `/docs/templates/:id` | Create the documents of a template set (skips existing titles) |
| POST | `/docs/:id/check-conflicts` | Compare a rules document with the other rules |
| GET | `/docs/:id` | One document with links, versions and conflicts |
| POST | `/docs` | Create a document |
| PATCH | `/docs/:id` | Update (previous version kept); with `baseUpdatedAt`, 409 if the text changed since then |
| DELETE | `/docs/:id` | Delete |
| GET | `/docs/:id/versions/:versionId` | An older version |
| POST | `/docs/:id/versions/:versionId/restore` | Restore an older version |

## App updates · `/app-updates`

| Method | Path | Purpose |
|---|---|---|
| GET | `/app-updates/attempts` | Update attempts (study, preparation, verification) for an app or host |
| GET | `/app-updates/attempts/:id` | One attempt with every checked point and its evidence |
| GET | `/app-updates/finished` | What the clean-up would delete: finished updates (Done, Failed, Cancelled), their tasks and the logs only they use |
| DELETE | `/app-updates/finished` | Delete them, to start over; their notices (failed, installed, question) close too (a version that was not installed shows up as available again) |
| GET | `/app-updates/setting` | Update workflow settings (board modules) |
| PUT | `/app-updates/setting` | Save update workflow settings |

The update lifecycle itself is driven by the board and the agents' tools; see
[App updates](./development/06-app-updates.md).

## Triggers (schedules) · `/schedules`

| Method | Path | Purpose |
|---|---|---|
| GET | `/schedules` | List agent triggers with their last runs |
| GET | `/schedules/summary` | "What the agents did" between two days |
| GET | `/schedules/:id` | One trigger with its runs |
| POST | `/schedules` | Create a trigger (once, daily, weekly, monthly, or when a task enters a board column: `repeat: TASK_ENTERS` with `triggerStateId`) |
| PUT | `/schedules/:id` | Update a trigger |
| DELETE | `/schedules/:id` | Delete a trigger and its history |
| POST | `/schedules/:id/run` | Run now, in the background |

## Workflows · `/workflows`

| Method | Path | Purpose |
|---|---|---|
| GET | `/workflows` | List workflows (`?projectId=`, `none` = without a project) with the last run |
| GET/POST | `/workflows/tags` | List or create workflow tags (`{ name, icon }`, the icon is a Lucide icon name) |
| PATCH/DELETE | `/workflows/tags/:tagId` | Rename or change the icon of a tag; deleting removes it from every workflow |
| GET | `/workflows/agenda` | What is coming: workflow schedule triggers, agent triggers and runs waiting on a Wait |
| GET | `/workflows/runs` | Runs (`?workflowId=`, `projectId`, `status` comma-separated, `q`) |
| GET | `/workflows/runs/:runId` | One run with its graph snapshot and steps; agent steps include the agent's log lines from that step (the live log) |
| POST | `/workflows/runs/:runId/cancel` | Cancel a queued, running or waiting run |
| POST | `/workflows/runs/:runId/resume` | Resume a waiting run now (ends its Wait) |
| GET | `/workflows/:id` | One workflow (nodes, edges, settings) |
| POST | `/workflows` | Create a workflow |
| PATCH | `/workflows/:id` | Update a workflow (name, prompt, agent, project, docs, nodes, edges, `enabled`, `maxParallel`, `settings`) |
| POST | `/workflows/:id/duplicate` | Copy a workflow (turned off) |
| POST | `/workflows/runs/:runId/retry` | New run from the failed step of a failed run, with the earlier outputs |
| POST | `/workflows/runs/:runId/rerun` | New run from the start with the same trigger data |
| DELETE | `/workflows/:id` | Delete a workflow and its runs |
| POST | `/workflows/:id/run` | Queue a manual run; the runner starts it within seconds |
| GET | `/workflows/:id/samples` | The latest output of each node (sample data for the editor) |
| POST | `/workflows/:id/test-node` | Test step: `{ nodeId, nodes, edges, inputs?, dryRun? }` runs that one node (with `dryRun`, the default, a node that writes only returns what it would do) with the unsaved graph and the upstream outputs (`inputs`, else the samples); nothing is saved. A Gmail trigger fetches the latest matching email |

## Board (Projects) · `/board`

| Method | Path | Purpose |
|---|---|---|
| GET | `/board/stream` | Live board changes (SSE): one event `{ at }` each time a task, comment, column or project of the user changes (from the page, an agent, a workflow or a timer); the Projects board and the task page read again |
| GET | `/board/attention` | What on the board is waiting for the user |
| GET | `/board/projects` | Projects with columns, modules and cycles (creates the updates project on first use) |
| POST | `/board/projects` | Create a project |
| PATCH | `/board/projects/:id` | Update a project |
| DELETE | `/board/projects/:id` | Delete a project and its tasks (not the updates project) |
| DELETE | `/board/projects/:id/closed-tasks` | Delete the project's Done and Cancelled tasks with their comments and history (cannot be undone); a task of a finished update is deleted together with the update, its attempts, logs and notices. Returns `{ removed, kept }` |
| POST | `/board/projects/:id/states` | Add a column |
| PATCH | `/board/states/:id` | Update a column |
| DELETE | `/board/states/:id` | Delete an empty, non-system column |
| POST | `/board/projects/:id/modules` | Add a module |
| PATCH | `/board/modules/:id` | Update a module |
| DELETE | `/board/modules/:id` | Delete a module |
| POST | `/board/projects/:id/cycles` | Add a cycle |
| PATCH | `/board/cycles/:id` | Update a cycle |
| DELETE | `/board/cycles/:id` | Delete a cycle (tasks stay) |
| GET | `/board/tasks` | List/filter tasks |
| PATCH | `/board/tasks/bulk` | Apply the same change to many tasks |
| GET | `/board/tasks/:id` | One task with comments, links, activity, docs, triggers and update |
| POST | `/board/tasks` | Create a task |
| PATCH | `/board/tasks/:id` | Update a task (moving an update task changes the update's state). Dragging on the board sends `beforeId` (or `afterId`) instead of `position`: the server places the task among all the tasks of the column, including those hidden by the board filters |
| DELETE | `/board/tasks/:id` | Delete a task |
| POST | `/board/tasks/:id/timer` | Set a timer `{ at, stateId }`: at that time the task moves to that column by itself (as MyHomeLab, so the column's workflows start). Moving the task to another column clears it |
| DELETE | `/board/tasks/:id/timer` | Remove the task's timer |
| POST | `/board/tasks/:id/comments` | Comment (a user comment answers the task's open question) |
| POST | `/board/tasks/:id/links` | Add a link |
| DELETE | `/board/tasks/:id/links/:linkId` | Remove a link |
| POST | `/board/tasks/:id/docs` | Link a document |
| DELETE | `/board/tasks/:id/docs/:docId` | Unlink a document |
| POST | `/board/tasks/:id/relations` | Add a relation (blocks / relates / duplicates) |
| DELETE | `/board/relations/:id` | Remove a relation |
| POST | `/board/tasks/:id/attachments` | Upload an attachment (multipart, up to 10 MB) |
| GET | `/board/attachments/:id` | Download an attachment |
| DELETE | `/board/attachments/:id` | Delete an attachment |

## Tasks (to-dos) · `/todos`, `/todo-sync`

| Method | Path | Purpose |
|---|---|---|
| GET | `/todos/lists` | Lists with open counts |
| POST | `/todos/lists` | Create a list (`parentId` makes it a sub-list) |
| PATCH | `/todos/lists/:id` | Rename, recolour or move a list (`parentId`: under another list, or `null`) |
| DELETE | `/todos/lists/:id` | Delete a list and its tasks (its sub-lists become top-level) |
| GET | `/todos` | List tasks (`?listId=&status=&search=`) |
| POST | `/todos` | Create a task or sub-task |
| PATCH | `/todos/:id` | Update a task |
| DELETE | `/todos/:id` | Delete a task and its sub-tasks |
| GET | `/todo-sync` | Sync settings, accounts and groups |
| PUT | `/todo-sync/setting` | Enable/disable sync and set the interval |
| GET | `/todo-sync/accounts/:id/lists` | Lists of a Google Tasks / Nextcloud account |
| POST | `/todo-sync/groups` | Create a sync group |
| PUT | `/todo-sync/groups/:id` | Update a sync group |
| DELETE | `/todo-sync/groups/:id` | Remove a sync group (no tasks are deleted) |
| POST | `/todo-sync/run` | Sync now |

## Calendar · `/calendar`, `/calendar-sync`

| Method | Path | Purpose |
|---|---|---|
| GET | `/calendar/calendars` | Calendars with event counts (creates "Pessoal" when there is none) |
| POST | `/calendar/calendars` | Create a calendar (`parentId` makes it a sub-calendar) |
| PATCH | `/calendar/calendars/:id` | Rename, recolour or move a calendar (a subscription can also change `sourceUrl`) |
| POST | `/calendar/subscriptions` | Subscribe to a read-only `.ics` calendar (`name`, `url` — http/https/webcal —, `color?`) |
| POST | `/calendar/calendars/:id/refresh` | Fetch a subscription again |
| GET | `/calendar/tags` | Tags used in events, with counts |
| DELETE | `/calendar/calendars/:id` | Delete a calendar and its events (also in linked accounts) |
| GET | `/calendar/events` | Occurrences between `?from=&to=` (ISO, max 400 days; `calendarId`, `search`, `tag`), repeating events expanded, changed occurrences in their place |
| GET | `/calendar/events/:id` | One event (the series) |
| POST | `/calendar/events` | Create an event (`allDay`: days at UTC midnight, end exclusive; `recurrence`: an RRULE; `reminders` (minutes, up to 5), `categories`, `color` (`lavender`…`tomato`), `status`, `busy`, `visibility`, `attendees`, `meetRequested`, `notifyGuests`) |
| PATCH | `/calendar/events/:id` | Update an event; with `?occurrence=<ISO start>` only that occurrence of a series |
| DELETE | `/calendar/events/:id` | Delete an event, or with `?occurrence=` only that occurrence of a series |
| GET | `/calendar-sync` | Sync settings, accounts and groups |
| PUT | `/calendar-sync/setting` | Enable/disable sync and set the interval |
| GET | `/calendar-sync/accounts/:id/lists` | Calendars of a Google / Nextcloud account |
| POST | `/calendar-sync/groups` | Create a sync group |
| PUT | `/calendar-sync/groups/:id` | Update a sync group |
| DELETE | `/calendar-sync/groups/:id` | Remove a sync group (no events are deleted) |
| POST | `/calendar-sync/run` | Sync now |

## Email · `/mail`

The **Email** page reads and changes the Gmail mailbox of the user's connected Gmail accounts (active
ones only; another user's or a disconnected account answers 404). `accountId` is optional on the
reads: without it, every account.

**Local copy.** Every minute the backend copies each active Gmail account into the database
(`MailboxSync`, `MailboxMessage`, `MailboxThread`): first every message, whole (headers, text and HTML,
spam and trash included; attachments are only listed and still come from Gmail when opened), newest first,
20 per Gmail batch request and resuming where it stopped, at the lowest priority of the Gmail quota (below); then only the changes since the last `historyId`
(Gmail's history), every minute and right after each action taken here. Once an account's first copy is
done (`ready`), the list, the conversations, the folder and label numbers, the overview and the search are
read from the database; accounts still copying keep asking Gmail for the list, but conversations already
copied (the newest come first) are taken from the database, so a page costs a single Gmail request. Search runs locally for words, phrases,
`from:`, `to:`, `subject:`, `in:`, `label:`, `is:unread|read|starred|important` and `has:attachment`;
anything else (`OR`, `-`, dates, sizes…) goes to Gmail. Actions always go to Gmail first. If Gmail's
history no longer reaches the saved point (about a week offline), the account is copied again.

**Gmail quota.** Gmail gives each account 15,000 units per minute, every request has a published cost (a
message 5, a conversation 10, sending 100…), Gmail does not say how much is left, and the quota is shared by
everything using the account. So every Gmail request the backend makes (Email, rules, workflows, the
assistant, the copy) first takes its cost from a per-account budget of `GMAIL_QUOTA_PER_MINUTE` (default
7,500, half of Gmail's, leaving the rest to another instance on the same accounts). The budget refills
continuously (at most 10 seconds' worth at once, so there are no bursts) with three priorities: requests
from the Email page come first and never wait more than a few seconds; rules, the minute-by-minute history
and the assistant leave a quarter of the budget to them; the first copy only uses what is left, never more
than 60% of the budget. If Gmail still refuses for quota, the budget empties, background work pauses for
three minutes and normal work for one; the Email page carries on.

| Method | Path | Purpose |
|---|---|---|
| GET | `/mail/sync` | Per account: the local copy's state (`ready`, `copied`, `total`, `syncedAt`, `error`) |
| GET | `/mail/unread` | Unread conversations in the inbox, summed (`{ unread, accounts }`, one request per account — the menu badge) |
| GET | `/mail/labels` | Per account: folders (`INBOX`, `STARRED`, `IMPORTANT`, `SENT`, `DRAFT`, `SPAM`, `TRASH`) with `threadsUnread` / `threadsTotal`, and user labels with colour; a user label's numbers are `null` until counted (cached for a minute; any change made here drops the cache) |
| GET | `/mail/labels/counts?items=<accountId>:<labelId>,…` | `threadsUnread` / `threadsTotal` of up to 150 user labels (the ones shown), 8 at a time, cached for 3 minutes |
| GET | `/mail/overview` | `unread` (inbox), `today` (inbox since midnight in Lisbon), `starred`, and the 5 user labels with the most unread among those already counted |
| GET | `/mail/threads` | A page of conversations: `labelId` (a folder or label id; `ALL` = all mail) or `labelName` (a user label by name, for several accounts), `q` (Gmail search syntax), `cursor`. 20 per page; several accounts are merged by date and the opaque `cursor` remembers where each account is. `errors` lists accounts that failed (the others still come) |
| GET | `/mail/:accountId/threads/:threadId` | The whole conversation: each message with headers, text, HTML and attachments. Opening marks it read (`?markRead=false` does not) |
| GET | `/mail/:accountId/messages/:messageId/attachments/:attachmentId` | An attachment (`?filename=&mimeType=`); images and PDF open inline, anything else downloads (`nosniff`) |
| POST | `/mail/modify` | `{ threads: [{ accountId, threadId }], action, addLabelIds?, removeLabelIds? }` — `archive`, `inbox`, `read`, `unread`, `star`, `unstar`, `trash`, `untrash` (Gmail trash, 30 days, never deleted for good), `spam`, `notSpam`, `labels`. Returns `{ changed, failed }` |
| POST | `/mail/:accountId/send` | Multipart: `to`, `cc?`, `bcc?`, `subject`, `text`, `replyToMessageId?` (same conversation, with `In-Reply-To`/`References`), `forwardMessageId?` + `forwardAttachments?`, and the files in `files` (up to 20, 25 MB in total; a larger request is refused with 413 before the files are read). Sent with Gmail's multipart upload; `From` is always the account |
| POST | `/mail/:accountId/labels` | Create a label (`name`, `color?` from Gmail's palette) |
| PATCH | `/mail/:accountId/labels/:labelId` | Rename or recolour a label |
| DELETE | `/mail/:accountId/labels/:labelId` | Delete a label (the emails stay) |

## Notifications · `/notifications`

| Method | Path | Purpose |
|---|---|---|
| GET | `/notifications` | Active and recently resolved notifications |
| GET | `/notifications/count` | Active count (menu badge) |
| DELETE | `/notifications/resolved` | Clear the resolved history |
| POST | `/notifications/:id/dismiss` | Dismiss any active notice (the X). A problem that continues does not come back on every check: it stays muted until its text changes (times and dates aside, so 17 → 20 sectors counts) or until the problem clears and returns |
| POST | `/notifications/dismiss-all` | Dismiss every active notice except the ones that need a decision; returns `{ dismissed }` |

Each notice has `dismissedAt` and `workflow { id, name }` (the workflow that opened it). Service-down, disk and update-result notices come from workflows: Ping, the "Disk problems" workflow (Proxmox step "Disk health", `disks.check`) and the update "Install" step ("Notify at the end"). The Notify step can also close a notice it opened, by the same key (`action: "close"`). The hourly disk check keeps reading the disks and closes notices that no longer apply, but only the workflow opens them.

## Today · `/today`

| Method | Path | Purpose |
|---|---|---|
| GET | `/today/shortcuts` | The Today shortcuts, in order |
| POST | `/today/shortcuts` | Add one: `{ kind: APP, accountId }`, `{ kind: EMAIL_RULES }`, `{ kind: LINK, label, url }`, `{ kind: HEALTH_FORM, formId }` or `{ kind: INTAKES }` (409 if that app, form, the email rules or the intakes are already there) |
| DELETE | `/today/shortcuts/:id` | Remove a shortcut |
| GET | `/today/weather` | `{ location, forecast }`: now and the next days from Open-Meteo (cached 15 min), or nulls without a city |
| PUT | `/today/weather` | `{ city }`: geocode it with Open-Meteo and save it (404 if not found) |
| DELETE | `/today/weather` | Forget the city |

## Quick shortcuts · `/quick-shortcuts`

The Android app's quick-log shortcuts (the *Shortcuts* tab and the first four on *Today*). A
shortcut only stores what to log; the entry itself goes through the health routes
(`POST /health/intakes`, `/health/water`, `/health/weight`, `PUT /health/mood/:day`), and the
app's *Undo* deletes it with the matching `DELETE` (or puts the previous mood back).

| Method | Path | Purpose |
|---|---|---|
| GET | `/quick-shortcuts?today=YYYY-MM-DD` | `{ day, shortcuts[], mood, lastWeightKg }`: the shortcuts in order, each `{ id, kind, label, icon, config, position, today }` (`today` = doses of that drink, all water in ml, today's weight or today's mood; `null` when nothing yet), plus today's mood and the latest weight. `today` is the phone's local day (Portugal's when missing). A user with none gets the defaults (espresso, water 250 ml and 500 ml, weight, mood) |
| POST | `/quick-shortcuts` | `{ kind, icon, label?, config? }`: `kind` is `INTAKE` (`config { presetId \| itemId, quantity? }`, 0.25–50), `WATER` (`config { ml }`, 1–5000), `WEIGHT` or `MOOD` (no config; the value is asked on tap). `icon` is one of `coffee`, `water`, `drink`, `weight`, `mood`, `bolt`, `star`; no `label` = the app names it by kind. Up to 40 |
| PATCH | `/quick-shortcuts/reorder` | `{ ids }`: all of the user's shortcuts in the new order (400 when the list does not match) |
| PATCH | `/quick-shortcuts/:id` | Change any field; a new `kind` re-checks the config |
| DELETE | `/quick-shortcuts/:id` | Remove it (204); entries already logged stay |

## Health · `/health`

All health routes are per user. AI-assisted routes (lab/exam extraction, meal estimates)
send data to Anthropic using the user's own AI session and return 412 without one.

| Area | Routes | Purpose |
|---|---|---|
| Summary | `GET /health/summary` | Averages shown on the health page (including one entry per body metric in `metrics`) |
| Huawei import | `POST /health/import/huawei`, `…/heart`, `…/skin-temperature`, `…/blood-oxygen`, `…/stress`, `…/exercise`, `…/steps` | Import files from a Huawei Health export |
| Wearable data | `GET /health/sleep`, `/heart`, `/skin-temperature`, `/blood-oxygen`, `/stress`, `/steps` (+ `/:id` for each) | Daily series and per-day detail |
| Exercise | `GET /health/exercise`, `GET /health/exercise/types`, `POST /health/exercise/workouts`, `GET\|PUT\|DELETE /health/exercise/workouts/:id`, `GET …/:id/parts/candidates`, `PUT …/:id/parts`, `DELETE …/:id/parent`, `POST …/:id/sync`, `PUT …/:id/hidden`, `POST /health/exercise/sync` | Workouts (periods count from today; heart rate zones from the profile's max heart rate or age), merging parts (manual and openGym workouts join the overlapping watch workout), hiding a workout from the averages, openGym sync |
| Weight and water | `GET\|POST /health/weight`, `DELETE /health/weight/:id`, `GET\|POST /health/water`, `DELETE /health/water/:id` | Quick logs; the water goal is the one set in Health settings or, without it, about 33 ml per kg of the last weight (2 l without a weight); a weigh-in is one measurement and can carry the body composition from the scale (BMI, body fat % and mass, subcutaneous and visceral fat, muscle % and mass, skeletal muscle % and mass, bone % and mass, fat-free weight, BMR, body water % and mass, protein % and mass) and a device |
| Body metrics | `GET|POST /health/metrics/:metric`, `DELETE /health/metrics/:metric/:id` | One body composition or tape measurement: period averages and the values, newest first; log a single value from its own page (as a new measurement or added to an existing one with `entryId`) or remove it |
| Devices | `GET\|POST /health/devices`, `PATCH\|DELETE /health/devices/:id` | Measuring machines by type (scale, blood pressure monitor, glucometer, thermometer, oximeter, other) with brand and model; one default per type, used by weigh-ins and vital readings |
| Quick forms | `GET\|POST /health/forms`, `PUT\|DELETE /health/forms/:id`, `POST /health/forms/:id/entries` | User-made forms with chosen fields (scale, tape measurements, water), shown as a grid or as an ordered list, filled in one go |
| Labs | `POST /health/labs/extract`, `GET\|POST /health/labs`, `GET /health/labs/table`, `GET /health/labs/parameters`, `GET /health/labs/parameters/:key`, `GET /health/labs/analytes`, `GET\|PUT\|DELETE /health/labs/:id`, `POST\|GET /health/labs/:id/pdf` | Lab reports (PDF read by AI; personal data not stored), linkable to a problem; `table` gives every parameter by group with one column per report and a short AI explanation of each new parameter (no user values sent) |
| Documents | `GET\|POST /health/documents`, `POST /health/documents/read`, `PUT\|DELETE /health/documents/:id`, `POST\|GET /health/documents/:id/file` | Other health documents (reports, prescriptions, certificates, referrals, invoices) with an optional PDF or image and a linked problem; `read` asks the AI what a file is (lab result, imaging or other) and drafts its fields without saving |
| History | `GET /health/history` | The user's health timeline: visits, exams, lab reports, illnesses, vaccines, medication start and end, documents and problems, newest first |
| Profile and records | `GET\|PUT /health/profile`, `GET\|POST /health/conditions`, `PUT\|DELETE /health/conditions/:id`, `GET\|POST /health/medications`, `PUT\|DELETE /health/medications/:id`, `GET\|POST /health/diary`, `PUT\|DELETE /health/diary/:id` | Profile (including the chosen average tabs), allergies/conditions, medication (with its schedule: weekdays, every N days, as needed with a daily maximum, reminders, and stock), diary |
| Today | `GET /health/today` | The Health home page: readiness (last night's sleep, HRV and resting heart rate against the 14 days before: good day to train, take it easy or rest), training load (7 days against the 28-day weekly average), goals with today's and this week's values (including WHO intensity minutes from workout heart-rate zones), what is left today (doses, water, mood, low stock), what is coming up, the last workout, streaks and simple correlations over the last 100 days (caffeine or alcohol and sleep, alcohol and resting heart rate, workouts and mood, short sleep and pain), shown only with at least 4 days on each side |
| Day | `GET /health/day/:day`, `GET /health/month/:month` | One day in one place (Portugal time): a timeline of sleep, weigh-ins, doses (taken, missed, due), drinks, water, meals, workouts, diary entries, fasts, readings, appointments, exams and vaccines; the day in numbers (sleep, steps, kcal eaten and burned, water against the goal, doses, workout, caffeine and alcohol); mood, the day note (the diary's `DAY` entry), habits; and, for the month, the kinds logged on each day |
| Doses and agenda | `GET /health/medications/today`, `POST /health/medications/:id/doses`, `DELETE /health/medications/doses/:doseId`, `GET /health/medications/:id/doses`, `POST /health/medications/:id/restock`, `GET /health/agenda`, `GET\|PUT /health/settings` | Today's doses (taken, skipped, missed, due), as-needed doses, stock and 7-day adherence; the reminder agenda the Android app schedules as local notifications (respecting the kinds turned off and quiet hours); Health settings (calendar for appointments and vaccines, one-way; reminder kinds; quiet hours) |
| Nutrition | `GET /health/nutrition`, `POST /health/meals/estimate`, `POST /health/meals`, `PUT\|DELETE /health/meals/:id`, `POST\|GET /health/meals/:id/photo` | Meals, AI estimates, photos |
| Body and vitals | `GET /health/body`, `PUT /health/body/measurements`, `DELETE /health/body/measurements/:id`, `POST /health/body/photos`, `GET\|DELETE /health/body/photos/:id`, `POST /health/vitals`, `DELETE /health/vitals/:id` | Measurements, progress photos, vital readings |
| Intakes | `GET\|POST /health/intakes`, `PUT /health/intakes/settings`, `POST /health/intakes/items`, `PUT\|DELETE /health/intakes/items/:id`, `POST /health/intakes/limits`, `PUT\|DELETE /health/intakes/limits/:id`, `PUT\|DELETE /health/intakes/:id` | Coffee and alcohol. `limits[]` has the two main limits (caffeine per day, alcohol per week) and your own (caffeine, alcohol or one preset/item, per day, week or month) with the current value and how many periods went over in the last 30 days. Saving an entry returns `warnings[]` for the limits it takes over and opens a notification |
| Wellbeing | `GET /health/wellbeing`, `PUT\|DELETE /health/mood/:day`, `POST /health/habits`, `PUT\|DELETE /health/habits/:id`, `PUT /health/habits/:id/checks/:day`, `POST /health/fasts`, `PUT\|DELETE /health/fasts/:id` | Mood, habits, fasting |
| Medical | `GET /health/medical`, `POST\|PUT\|DELETE` on `/health/medical/appointments`, `/vaccines`, `/exams`, `/illnesses`, `/vision`, `/lenses` (`/:id` for update/delete), `POST /health/medical/exams/extract`, `POST\|GET /health/medical/exams/:id/pdf`, `GET /health/medical/appointments/:id/prep` | Appointments (linked to a problem), the vaccination record (one row per dose: taken, planned with a recommended date, or skipped; lot, place, site, reaction), exams (requested, scheduled with a time, or done; body area, who requested it, linked to an appointment, problem or illness), illnesses, prescriptions, contact lenses. `prep` gathers what to take to an appointment: diary complaints since the last visit of the same specialty (or 6 months), grouped with counts and peak intensity, what was said last time, current medication, exams, out-of-range lab results and illnesses in the period |
| Health files and problems | `GET\|POST /health/files/:owner/:ownerId` (owner: `exam`, `vaccine`, `illness`, `condition`), `GET /health/files/:id` (`?thumb=1` for the thumbnail), `PUT\|DELETE /health/files/:id`, `GET /health/problems/:id` | Images and PDFs (JPEG, PNG, WEBP, HEIC, PDF, up to 25 MB; the browser sends a small thumbnail) kept on disk in `HEALTH_FILES_DIR` (default `~/.myhomelab/health-files`), not in the database, so database dumps don't include them; a problem (condition, allergy or injury) with everything linked to it: diary entries and their intensity over time, exams with images, appointments, illnesses, medication and files |
| RENPHO | `GET /health/renpho`, `POST /health/renpho`, `PUT /health/renpho`, `POST /health/renpho/sync`, `DELETE /health/renpho` | RENPHO scale connection (unofficial API of the RENPHO Health app; email, password and token stored encrypted): each measurement becomes a weigh-in with all its values, linked to the scale it came from; `DELETE ?removeEntries=true` also deletes the synced weigh-ins |
| openGym | `GET /health/opengym`, `GET /health/opengym/status`, `POST /health/opengym`, `POST /health/opengym/app`, `PUT /health/opengym`, `GET /health/opengym/sync/preview`, `POST /health/opengym/sync`, `DELETE /health/opengym` | openGym connection and workout sync (the preview lists the workouts a sync would delete; an empty answer from openGym never deletes stored workouts) |

## Activities · `/activities`

Personal activities grouped by category (Music → Piano), logged as sessions from X to Y or at X for a duration, or with a timer. Commitments say how much to do (minutes or times) per day (optionally only on some weekdays), week (Monday to Sunday) or month; days are Portugal's and a session counts on the day it started. At 19:00 on the last day of a period, a notification lists the commitments still missing.

| What | Routes | Notes |
|---|---|---|
| Overview | `GET /activities` | Categories with their activities (this week's sessions and time, last session), commitments with the current period, what is left, the history (14 days, 8 weeks or 6 months; periods before the commitment existed do not count), the success rate and the streak, running timers and the latest sessions with the average and peak heart rate from the watch |
| Categories | `POST /activities/categories`, `PUT\|DELETE /activities/categories/:id` | Deleting a category deletes its activities, sessions and commitments |
| Activities | `POST /activities`, `PUT\|DELETE /activities/:id` | `mode`: `RANGE` or `DURATION` |
| Commitments | `POST /activities/goals`, `PUT\|DELETE /activities/goals/:id` | `period` `DAY`/`WEEK`/`MONTH`, `unit` `MINUTES`/`TIMES`, `target`, `weekdays` (0 = Monday), `remind` |
| Sessions | `POST /activities/sessions`, `POST /activities/sessions/start`, `POST /activities/sessions/:id/stop`, `GET\|PUT\|DELETE /activities/sessions/:id` | `endAt` or `durationMin`. Stopping a timer under 30 seconds deletes it. `GET` returns the watch heart rate, stress, HRV and oxygen from 15 minutes before to 15 minutes after, with the averages |

## System · `/system` (ADMIN)

| Method | Path | Purpose |
|---|---|---|
| GET | `/system/status` | Uptime, memory, database check, scheduled jobs, recent warnings/errors |
| GET | `/system/version` | Installed version, latest release, whether an update is available |
| GET | `/system/releases` | Releases (tags) with their notes (`?refresh=1` fetches first) |
| POST | `/system/update` | Request an update to a newer `vX.Y.Z` (202; 409 if one is running; 503 in development) |
| GET | `/system/update/status` | Progress of the running/last update, with the log tail |

There is no route to downgrade: database migrations are not reversible.

## Instance mode · `/instance`

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/instance` | JWT | `{ standby }` — whether this instance is on standby (the banner at the bottom of the site) |
| PATCH | `/instance` | ADMIN (session only) | `{ standby: boolean, confirm?: boolean }` — put on standby, or turn on (`confirm: true` required, 400 without it) |

On standby nothing runs on its own: every scheduler (workflows and their Gmail triggers, agent
schedules, update installs and checks, calendar/.ics/task syncs, reminders, summaries, service/disk
monitoring, memory jobs, …) skips its turn, and the start-up recovery of
interrupted workflows, schedules and updates waits until the instance is turned on. Use it on a
copy of the CT restored next to the original (see [deployment](./deployment.md)).

## Android app · `/app`

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/app/android` | JWT | `{ version, downloadUrl }` of the APK matching the installed server version |
| GET | `/app/android/download` | public | 302 redirect to that APK (404 if there is none) |
