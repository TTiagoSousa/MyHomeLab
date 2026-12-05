# App updates

MyHomeLab tracks new versions of the connected apps (Forgejo, Nextcloud and its apps,
Home Assistant and its components, AdGuard Home, TREK, openGym, GamesTracker Vault, Immich, Paperless-ngx, solidtime, PostgreSQL…) and of the Proxmox VE
hosts (including pending Debian packages), and handles each one as a task worked on by the
agents. The code lives in `apps/backend/src/app-update/` and the agent tools in
`apps/backend/src/assistant/toolsets/updates-tools.ts`.

> This is about updating *other* apps. Updating MyHomeLab itself is covered in
> [Deployment](../deployment.md#4-updating).

## Principles

- **The agent decides; the user decides what matters.** When every point is validated, nothing
  breaks for us and it can be rolled back, the study moves the update to *Ready to update*
  (`next: install`) and it installs right away; the agent reports afterwards. The code never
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
key, so they can be renamed freely.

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
   updates cron job (`updates.app`, plus `updates.ha_components` / `updates.nextcloud_apps`)
   puts it on the board in code: with "Put in a project" on, each available update goes to
   the chosen updates project, always in Waiting for study (the "Study …" trigger then appears on its own); one whose app or component
   already has an open update waits for the next run. The user turns the cron job on in the
   app's Cron jobs page, or asks the assistant in chat (`update_cron_list` / `update_cron_set`).
   Otherwise an agent (guided by the general updates rules document) or the user opens it with
   `update_list_new` + `update_start`. From Waiting for study, the study runs through the
   normal study queue.
2. **Study.** A scheduler (`UpdateStudyScheduler.queueStudies`, every minute) creates a
   one-off "Study <app> <version>" trigger in the project's triggers (Projects → Triggers) for
   the agent that has `update_save_study`. The agent reads `update_release_notes` and
   `update_known_issues`, works through the study points and the "before updating" points with
   `update_check` (fixing the safe ones itself), and saves a
   study (summary, risk, recommendation, reasons, sources, manual steps). A failed study is
   retried once after a delay; a second failure notifies the user. When the app's "Where it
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
the old study is refused and `update_run` refuses an attempt for another version. A study run
that fails before starting (no agent, no AI) counts as a failed attempt and waits 3 hours. On
restart: an install requested but not started goes to *Waiting for reply*, a verification is
resumed only once, and attempts still validating are stopped.

### Proxmox VE hosts

Host updates follow the same flow with differences: the commands run on the host itself,
there is **no snapshot and no automatic rollback** (a failure ends in `FAILED`), and a
reboot is always a separate step that needs the user's yes. Pending Debian packages
without a new Proxmox VE version become their own "system packages" update.

### Updates driven by a workflow

The **Atualizar o Proxmox** and **Atualizar uma app** workflow templates walk an update through
its phases with the `update` node, while the study, the question and the install stay the ones
above. Every 10 minutes *Take the next one* (`update.next`) claims one update of the server
project (`workflowId`, `workflowRunId`; one another open run holds is skipped) and follows the
phase it is in: *Wait for the study* → (the user's decision) → *Checks* → *Install and verify*.

- An update held by an **enabled** workflow is never installed by the scheduler until the
  workflow's checks pass (`workflowCleared`); with the workflow off it goes back to the usual
  path.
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
| `update_cron_list`, `update_cron_set` | Read or set each app's updates cron job (interval, "Put in a project", project); `update_cron_set` works only in chat, when the user asks |
| `update_release_notes`, `update_known_issues` | Research for the study. Release notes are never cut: a long release comes in parts (`version` + `part`) and the agent reads to the end |
| `update_save_study` | Save the study and choose the next state |
| `update_set_status`, `update_add_note` | Respond to the user, add notes |
| `update_check`, `update_attempt_close` | Mark attempt points; close a stuck attempt |
| `update_prepare`, `update_run`, `update_verify` | Prepare, install, verify |

## Developing

- Tests for the flow live next to the code (`app-update/*.spec.ts`); run `npm test`.
- When you add support for a new app, provide: version detection, release notes source,
  the install steps for the runner, and a starter rules document for the app.
  Everything starts from `VERSION_SOURCES` (`connected-account/helpers/checkAppVersion.ts`):
  `installed(account)`, `latest(installed)` and, for the notes and issues, a GitHub/Codeberg
  `repository`. Apps without releases in a repository can provide `releaseHistory(from, to)`
  and `issuesNote` instead. The install steps and the starter rules are in
  `docs/helpers/starterDocs.ts` (`APP_RULES`, with an optional `install` block).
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
