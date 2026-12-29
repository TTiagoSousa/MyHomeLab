# App updates

MyHomeLab tracks new versions of the connected apps (Forgejo, Nextcloud and its apps,
Home Assistant and its components, AdGuard Home, TREK, openGym, GamesTracker Vault, Immich, Paperless-ngx, solidtime, PostgreSQL…) and of the Proxmox VE
hosts (including pending Debian packages), and handles each one as a task worked on by the
agents. The code lives in `apps/backend/src/app-update/` and the agent tools in
`apps/backend/src/assistant/toolsets/updates-tools.ts`.

> This is about updating *other* apps. Updating MyHomeLab itself is covered in
> [Deployment](../deployment.md#4-updating).

## Principles

- **Workflows drive it.** Nothing is studied, rechecked or installed on its own: a detection
  workflow (e.g. *Atualizações das apps*, *Atualizações do Proxmox*) opens new versions in
  *Waiting for study*; an update workflow (*Atualizar o Proxmox*, *Atualizar o Home Assistant*,
  …) asks the agent for the study in its *Wait for the study* step, takes *Recheck later*
  updates again when their date comes, and releases the install in *Install and verify*
  (`workflowCleared`). There are no "Study …" or "Recheck …" triggers any more; the user's own
  triggers and the task comment triggers are unchanged.

- **The columns belong to the user.** The update project's columns are plain board columns:
  the user adds, renames, reorders and deletes them. Each column can have a *link* to updates
  (`BoardState.key`, chosen in the project settings, one column per link): new updates are
  created in the column linked to *Waiting for study*, and dragging a task into a linked column
  does that action (approve install, cancel, recheck later…). MyHomeLab never moves an update
  task on its own when the update's state changes; workflows move tasks with the board step
  *Move task to column* (`task.move`, as MyHomeLab, so the link action does not run), and the
  user and agents drag them. Missing linked columns are not recreated, except when a workflow is
  created from a template: the columns its steps (and its `columns` list) use come back with their
  original name and colour, at the end of their phase (`ensureTemplateColumns`). The install templates
  (Proxmox, apps, Home Assistant) have a *Move task to column* step between every phase
  (study, decision, install, done, failed), each with its own column.
- **The study.** The *Estudar as atualizações* workflow (`updates-study`) starts when a task
  enters *Waiting for study* (trigger `column`). On the first pass of a run (`{{quando.trigger}}`
  is not `restart`) and only if the column has at least one update (a cheap *Is there any in the
  column?* check, `update.hasMore`, so an empty column costs no tokens), an agent step, *Agent: review
  the list*, sees every open update: it cancels
  the ones not worth studying (superseded by a newer version of the same app, duplicated,
  already installed, or not installable from there) and puts the one to go first at the top of
  the column with `update_queue_first`. Then the workflow takes the first update task in that column
  (`update.fromColumn`, board order, one at a time), moves it to the study column, asks for the
  study (`update.study`, which re-queues an update that was already studied); a failed study
  notifies and the task stays in the study column. Then
  `update.hasMore` checks the column again and, while there are more, the run ends with
  *Restart the workflow* (one run per update, up to 50 in a row), so a manual run also empties
  the column; the columns are fields of each
  step (the template fills them from the links). `update_save_study` puts the update where the
  agent's `next` says: `install` (and `recommend`) → *Ready to update*, `waiting` → *Waiting for
  reply* with the question (only for something extremely urgent), `later` → *Check again
  later* on the date; cautions (major jump, high risk, manual steps, the host) are written down
  for whoever installs. A major jump (`isMajorJump`) is a new first number, or before 1.0 a new
  second number (0.17 → 0.18; 0.18.3 → 0.18.4 is not); an unknown version counts as major. A release younger than 7 days goes to *Study later* before the study.
- **The install.** A daily **trigger** (Disparo) in the project, *Instalar as atualizações* at
  02:00 with **Can install updates** on, takes the updates in *Ready to update* one at a time and
  follows its linked doc: order (security first), already live → verify only, a PBS backup under
  2 days old (backups are automatic every two days) or skip it, install, verify, and ask only
  when something is extremely urgent; it never reboots a Proxmox node.
- **The nightly install without questions.** The template *Instalar o que está em Ready to
  update (03:00)* (`ready-install-nightly`) runs every day at 03:00: it takes the updates in
  *Ready to update* one at a time (`update.fromColumn`), runs the checks (window 03:00–06:00 with
  `outsideWindow: 'stop'`, no other install running, free space; no extra approvals for major,
  kernel or a new PVE), installs and verifies, and restarts itself until the column is empty.
  Both steps use **If the update fails: Failed** (`onProblem: 'fail'`): a failed check, or a question
  during the install (snapshot failed, install did not move, the check found a problem), puts the
  update in *Failed* with the reason and the usual failure notice instead of *Waiting for reply*
  (`failOnProblem` on the update, applied in `record.save` by `helpers/failInstead.ts`). To retry,
  move it back to *Ready to update*.
- **Catch-up.** A column trigger only fires when a task enters the column, so on startup and
  when such a workflow is switched on (or its trigger changes) `catchUpColumnRuns` queues one run
  for each enabled column workflow with no open run and a task that changed after its last run.

- **The agent decides; the user decides what matters.** When every point is validated, nothing
  breaks for us and it can be rolled back, the study proposes installing
  (`next: install`, written down in Study done) and the update workflow validates and installs it; the agent reports afterwards. The code never
  lets an agent install a major jump, a high-risk update, one with manual steps or a host
  update that is not low risk: those (they fall back to the recommendation), and anything the
  agent judges important, end in *Waiting for reply* (`next: recommend` or `waiting`) for the
  user.
- **The rules are documents.** What to check before and after, and how to install a given
  app, are rules in the user's documents (for example "<app> – rules", with
  `## Before updating`, `## After updating` and `## Never` sections). The code measures,
  runs and records.
- **Everything leaves a trail.** Each study, preparation and verification is an
  **attempt** with every point marked validated, not validated, not applicable or skipped,
  with evidence.
- **One at a time.** At most one update per user is installing or verifying at once; the
  others wait in the queue.

## States and board columns

Each opened update is a task in the user's **updates project**. The columns are found by
key, so they can be renamed freely. With a single server the project is linked to it and takes
its name (a project made before the server existed is linked and renamed the next time it is
used, unless it was renamed by hand). Workflows made from the server templates (Disk full,
Proxmox updates, Update Proxmox, Update an app) go into this project when no project is chosen.

| Status | Column |
|---|---|
| `NEW` | Todo |
| `STUDY` | Waiting for study |
| `STUDYING` | Study |
| `READY` | Ready to update |
| `WAITING` | Waiting for reply |
| `LATER` | Recheck later |
| `IN_PROGRESS` · `VERIFYING` · `DONE` · `FAILED` · `CANCELLED` | same names |

Moving a task on the board changes the update's status (and vice versa). The task's
"Yes, install", "Later" and "Cancel" buttons do the same.

## The flow

```
new version detected ──► available (no task yet)
                              │  the app's updates cron job (code, into Waiting for study)
                              │  or an agent / the user: update_start
                              ▼
                       Waiting for study ──► Study ──► update_save_study
                                                          │
          ┌──────────┬────────────────────┬───────────────┴──────────┐
          │ install  ▼                    ▼                          ▼
          │   Waiting for reply     Recheck later               Cancelled
          │   (recommendation)      (back to study on date)
          │          │ user moves it / "Yes, install" / chat card
          ▼          ▼
         Ready to update ──► installer picks it up (one per user)
                                     │ agent: update_prepare → update_check… → update_run
                                     ▼
                                In progress ──► Verifying ──► Done
                                     └──► Failed (snapshot restored)
```

1. **Detection.** Version checks create an *available* update with no task. The app's
   updates cron job (`updates.app`, plus `updates.ha_components` / `updates.nextcloud_apps`; AdGuard, TREK and openGym have no `updates.app`, the App updates workflow does it; Nextcloud keeps both cron jobs and the App updates workflow also opens Nextcloud itself and its apps; Forgejo and Dispatcharr likewise keep `updates.app` and are also covered by the App updates workflow). Home Assistant `update.*` entities that HA cannot install (no install bit in `supported_features`, e.g. `update.frigate_server`) are not counted by the Home Assistant step and never opened; an open one that is not installed yet is cancelled with a note (Frigate has its own app for that)
   puts it on the board in code: with "Put in a project" on, each available update goes to
   the chosen updates project, always in Waiting for study (it waits there until an update workflow asks for the study); one whose app or component
   already has an open update waits for the next run. The user turns the cron job on in the
   app's Cron jobs page, or asks the assistant in chat (`update_cron_list` / `update_cron_set`).
   Otherwise an agent (guided by the general updates rules document) or the user opens it with
   `update_list_new` + `update_start`. From Waiting for study, the study starts when an update
   workflow asks for it.
2. **Study.** The *Study* step of a workflow asks for it
   (`AssistantService.studyUpdate`, the same request and agent as a trigger run, without
   creating a trigger) from the agent that has `update_save_study`. The agent reads `update_release_notes` and
   `update_known_issues`, works through the study points and the "before updating" points with
   `update_check` (fixing the safe ones itself), and saves a
   study (summary, risk, recommendation, reasons, sources, manual steps). A failed study is
   asked for again once by the workflow step; a second failure notifies the user. When the app's "Where it
   runs → Installed by" is a Coolify (`hostAccountId`, with the resource in
   `hostResourceName` / `hostResourceUuid`), the study request says so, and the agent manages
   the app through the `coolify_*` tools instead of commands on the machine.
3. **Decision.** A safe update with everything validated (`next: install`, allowed by the code
   checks above) goes straight to *Ready to update* and the installer picks it up within the
   minute; the task gets a "▶ All validated: installing now" comment. When a check blocks it,
   it lands in *Waiting for reply* with the recommendation and the reason it was not installed
   on its own. A recommendation (`next: recommend`) or a question (`next: waiting`) lands
   in *Waiting for reply* and shows under "Needs you" in Notifications; the user approves by
   moving it to *Ready to update* ("Yes, install"). A question comes with its answers as buttons
   (`options` in `update_save_study` / `update_set_status`: A–D, `install` = "Yes, install",
   `reply` = sent to the agent as the user's comment "A) …", one marked as recommended; a letter the agent puts in the label is dropped,
   and once the user picks one the buttons hide until the next question, so a second click does
   not run the agent twice). In
   Notifications each waiting update is a single card: the question, the rules proposals of the same
   task (approving one only approves the document) and the answer buttons. Lack of disk space is not
   a question when it can be solved within the rules: in a CT the disk grows by up to 10 GB at the
   start of the install (keeping 50 GiB free in the storage) and the "Installed" notice says so; more
   than that, or a VM, waits for the user. `next: later` goes to *Recheck later*.
   Outside the study, agents can only set `READY` through a chat card the user approves
   (`update_set_status install`) or when the user answered in a task comment (for example "A"
   to the agent's question); a board move by an agent is reverted.
4. **Install.** A scheduler picks ready updates (one per user, nothing else in progress) and
   asks the first active agent with `update_run` to install it. The agent calls
   `update_prepare` (opens the attempt with the "before" points and MyHomeLab's own
   measurements — disk and memory headroom and major-version jump), validates each
   point (fixing what the rules allow, e.g. taking a Proxmox backup of the CT/VM), then
   `update_run`: snapshot of the CT/VM, the update steps, a version check, and rollback to
   the snapshot on failure. A point that cannot be validated closes the attempt and puts
   the update back in *Waiting for reply* with a precise question. A Home Assistant component
   (add-on, HACS, firmware) has no steps or snapshot: the agent installs it through Home
   Assistant with `ha_update_install` (`install`, plus `check_config` and `restart` when the
   update asks for it), a narrow tool the infrastructure template has instead of the smart-home
   controls.
5. **Verify.** In `VERIFYING`, the agent checks the "after" points with `update_verify` and
   marks it `DONE`.

Each preparation opens a new attempt: an install that went back to *Waiting for reply* or
*Ready to update* closes its attempt (only an install paused while *In progress* continues the
same one). A newer version released during the study drops what was prepared (commands, spec):
the old study is refused and `update_run` refuses an attempt for another version. `update_run`
only runs an update in *Ready to update*, an install paused while *In progress*, when asked from
the chat (where the tool already went through its approval card or Auto mode), or from an
**Agent** workflow step with **Can install updates** on — then also updates in *Study done*
(`STUDIED`) — or from a trigger with **Can install updates** on (`AgentSchedule.installs`, set
only by the user in the trigger form) — then only updates in *Ready to update*. The user gave
that approval, so the unattended gate also lets that step or trigger prepare, run and verify
updates and install Home Assistant updates (`ha_update_install`) without asking. `pbs_backups` lists the latest
Proxmox Backup Server backup of each CT/VM (all datastores, age in hours) so the agent can
require a recent backup before installing. Given the update, it also checks the backup storages
of that machine's own Proxmox server only; with several servers and no known owner, a backup
found there is marked as not confirmed (the same VMID can exist on another server). A study run
that fails before starting (no agent, no AI) counts as a failed attempt. On
restart: an install requested but not started goes to *Waiting for reply*, a verification is
resumed only once, and attempts still validating are stopped.

### Proxmox VE hosts

Host updates follow the same flow with differences: the commands run on the host itself,
there is **no snapshot and no automatic rollback** (a failure ends in `FAILED`), and a
reboot is always a separate step that needs the user's yes. Each host has two updates, each
with its own task and study: the new **Proxmox VE version** (`pve-manager`, installed with
`apt dist-upgrade`, which also takes the packages) and the **system packages** (`hostPackages`:
the kernel and the rest of Debian, without `pve-manager` and `proxmox-ve`, installed with
`apt-get install --only-upgrade`). Both can be open at the same time (`updateTarget` is
`server:<id>:version` or `server:<id>:packages`); one that is already installed closes on the
next check.

### Updates driven by a workflow

The **Atualizar o Proxmox**, **Atualizar uma app**, **Atualizar o Home Assistant**,
**Atualizar as apps do Home Assistant**, **Atualizar o Nextcloud**, **Atualizar as apps do
Nextcloud**, **Atualizar o Forgejo**, **Atualizar o Dispatcharr**, **Atualizar o GamesTracker**, **Atualizar o Immich**, **Atualizar o ClickHouse**, **Atualizar o Nginx Proxy Manager**, **Atualizar o Coolify**, **Atualizar o PBS**, **Atualizar o Frigate**, **Atualizar o Radarr**, **Atualizar o Sonarr**, **Atualizar o Prowlarr**, **Atualizar o Bazarr** and **Atualizar o qBittorrent** workflow templates walk an update through its phases with
the `update` node, while the study, the question and the install stay the ones above. *Take the
next one* (`update.next`) claims one update of the server project (`workflowId`, `workflowRunId`; one another open run holds is skipped) and follows the
phase it is in: *Wait for the study* → (the user's decision) → *Checks* → *Install and verify*.

- An update held by an **enabled** workflow, or by a workflow run that is still going (a manual
  run of a disabled workflow counts), is never installed by the scheduler until the workflow's
  checks pass (`workflowCleared`); with the workflow off and no live run it goes back to the
  usual path.
- For apps the filter also takes an app type (`providers`, e.g. `HOME_ASSISTANT`, usable before
  the app is connected) and the parts (`parts`, `helpers/updateParts.ts`): `app` is the app itself
  (Home Assistant Core), the others are component groups — `system` (Supervisor, OS), `addons`
  (the HA apps), `hacs`, `firmware`, `other`, and `apps` (Nextcloud apps). No parts means the app
  itself.
- *Check and open new ones* (`update.open`) checks the versions of the matching apps right away
  (the same check as the update cron jobs, without placing) and opens the available ones in
  *Waiting for study*, one per target. The Home Assistant templates start with it: the HA itself
  (Core, Supervisor, OS) every 6 hours with the 02:00–06:00 window, its apps (add-ons) every hour
  at any time. The Nextcloud templates start with the Nextcloud step the same way: Nextcloud itself
  every 6 hours with the 02:00–06:00 window (it is in maintenance mode during `occ upgrade`), its
  apps every hour, each app its own update; both install with `occ` on the Nextcloud machine. The Forgejo template starts with the Forgejo
  step: every 6 hours with the 02:00–06:00 window (Forgejo restarts and migrates its database), and
  installs on the Forgejo machine with a snapshot, following the Forgejo rules. The Dispatcharr
  template does the same with the Dispatcharr step: every 6 hours with the 02:00–06:00 window (the
  container restarts and drops live streams), installing with `docker compose` on the Dispatcharr
  machine with a snapshot, following the Dispatcharr rules. The GamesTracker template does the same
  with the GamesTracker step (every 6 hours, 02:00–06:00 window, installing on the GamesTracker
  machine with a snapshot). The Immich template does the same with the Immich step (every 6 hours,
  02:00–06:00 window, installing with `docker compose` on the Immich machine with a snapshot,
  following the Immich rules). The ClickHouse template does the same with the ClickHouse step
  (every 6 hours, 02:00–06:00 window); it only offers the latest fix of the installed line, and
  moving to a new line stays a recommendation of the study. The Nginx Proxy Manager template does the
  same with the Nginx Proxy Manager step (every 6 hours, 02:00–06:00 window, because the proxy restarts
  and every site behind it drops for a few seconds). The Coolify template does the same with the Coolify
  step (every 6 hours, 02:00–06:00 window: the panel and its proxy restart, and the apps it publishes
  may drop for a few seconds). The PBS template does the same with the PBS step (every 6 hours,
  02:00–06:00 window; the new version comes from the Proxmox apt repository of the same major, and
  a new major is a Debian upgrade that needs the user's approval).
- The checks are fixed steps: nothing else installing, inside the install window (default
  02:00–06:00; outside it the step waits), for a host no vzdump running and enough free space
  on the system disk, and a new kernel, a new Proxmox VE version or a major app jump only with
  the user's approval (`approvedAt`, set when an update goes from *Waiting for reply* to
  *Ready to update*). A failed check sends the update back to *Waiting for reply* with the
  reasons.
- *Ask for your decision* waits while the update is in *Waiting for reply*; the answer can come
  from the notification, the task or the chat, and a question from the user is answered by the
  task's agent while the step keeps waiting.
- *Later* ends the run; on the recheck date the update goes back to *Waiting for study* and a new
  run studies it again.

### Fresh releases wait 7 days

The first thing a study does is check the release date of the new version
(`update_release_notes`). A version released less than `FRESH_RELEASE_DAYS` (7) days ago is not
studied: the agent sets it to "later" with `recheckOn` = release + 7 days, and the "Estudar"
workflow step leaves through its `maisTarde` port, which moves the task to the
"Estudar mais tarde (Menos que 7 dias)" column. That column has a timer rule (back to
"Espera por estudo" on the due date, which is the recheck date), so on that day the task moves
back by itself and the study workflow picks it up. Without a release date (e.g. Proxmox
packages) it is studied right away.

### Studies, conversation and folders in the log

- Going back to the study archives the current study in `pastStudies` (with how it ended), so
  the log keeps **Study 1, Study 2…** instead of overwriting the first one.
- The log includes the **conversation** of the task (the user's and the agents' comments, not
  MyHomeLab's own events), split by study; a new comment refreshes the log.
- Logs live in **Documents → Servidores/<server>/Logs e registos/Atualizações/<app>** (`Proxmox`
  for the host). Logs from before the folders are moved there on startup. The same tree holds
  `Disco cheio`, `Serviços em baixo` (one entry per outage and recovery) and `Comandos` (the
  daily log of commands that changed a server).

## Agent tools (updates toolset)

| Tool | Purpose |
|---|---|
| `updates_list`, `update_list_new`, `update_status` | Read updates and their state |
| `update_start` | Open an available update (creates the task, moves to study) |
| `update_queue_first` | Put an update's task at the top of its column, so it is the next one a workflow takes |
| `update_cron_list`, `update_cron_set` | Read or set each app's updates cron job (interval, "Put in a project", project); `update_cron_set` works only in chat, when the user asks |
| `update_release_notes`, `update_known_issues` | Research for the study. Release notes are never cut: a long release comes in parts (`version` + `part`) and the agent reads to the end |
| `update_save_study` | Save the study and choose the next state |
| `update_set_status`, `update_add_note` | Respond to the user, add notes. "Recheck later" takes days (`recheckInDays`) or an exact date (`recheckOn`) |
| `update_check`, `update_attempt_close` | Mark attempt points; close a stuck attempt |
| `update_prepare`, `update_run`, `update_verify` | Prepare, install, verify |

## Developing

- Tests for the flow live next to the code (`app-update/*.spec.ts`); run `npm test`.
- When you add support for a new app, provide: version detection, release notes source,
  and the install steps for the runner.
  Everything starts from `VERSION_SOURCES` (`connected-account/helpers/checkAppVersion.ts`):
  `installed(account)`, `latest(installed)` and, for the notes and issues, a GitHub/Codeberg
  `repository`. Apps without releases in a repository can provide `releaseHistory(from, to)`
  and `issuesNote` instead. The starter documents (`docs/helpers/starterDocs.ts`) are only the
  general server rules and the process documents; each app's rules document ("<app> – rules")
  is written by the user or proposed by the agent, not created by the code. Before an update,
  a backup of the app's machine younger than 3 days is enough.
- **solidtime** does not expose its version through the API or the web page. MyHomeLab reads it
  inside the CT it runs in (`APP_VERSION` in the container `.env`, or the image
  `org.opencontainers.image.version` label), over the server SSH commands. It only works when the
  account says where it runs (server with SSH commands enabled, and the CT) and solidtime runs in
  Docker; otherwise there is no version and no update.
- **PostgreSQL** has no releases on GitHub. The latest version comes from
  `https://www.postgresql.org/versions.json`, and only the newest **minor of the installed major**
  is offered (17.5 → 17.12). A new major (pg_upgrade or dump/restore) is never offered as an
  update: the release notes only mention it. The notes come from
  `https://www.postgresql.org/docs/release/<version>/`, one per minor in between; the known issues
  point to the pgsql-bugs list.
- **ClickHouse** ships a new line every month (`26.3`, `26.11`…), each with backward incompatible
  changes, and keeps patching older lines. Only the newest **patch of the installed line** is
  offered (26.3.9.8 → 26.3.77.6), like PostgreSQL; moving to another line is left to the study's
  recommendation. When the offered version drops below an open update's (this change, or a line
  that stops being newest), the update follows it and goes back to the study.
