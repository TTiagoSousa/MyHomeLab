# Architecture

MyHomeLab is a single NestJS process with a PostgreSQL database, a React single-page app
served by nginx, and an Android app that talks to the same API. Everything runs inside one
Proxmox LXC container in production.

```
   Browser (React SPA)          Android app (React Native)
            │                              │
            │  httpOnly session cookie     │  same cookie, same API
            ▼                              ▼
   ┌───────────────────────────────────────────────────┐
   │ nginx :80   /      → static frontend build        │
   │             /api/* → backend (prefix stripped,    │
   │                      no buffering, for SSE)       │
   └───────────────────────────┬───────────────────────┘
                               │ REST + Server-Sent Events
                               ▼
   ┌───────────────────────────────────────────────────┐
   │ NestJS (one process, 127.0.0.1)                   │
   │                                                   │
   │  controllers → services → helpers → repositories  │
   │                                        │          │
   │  schedulers (cron)    agent team ──────┤          │
   │                       (Claude)         ▼          │
   │                                   PostgreSQL      │
   └───────────────────────────┬───────────────────────┘
                               │ outbound only
     ┌──────────┬──────────┬───┴──────┬───────────┬────────────────────┐
     ▼          ▼          ▼          ▼           ▼                    ▼
   Gmail /   Nextcloud   Proxmox   Anthropic   Forgejo, Home       openGym,
   Google    (WebDAV,    API, SSH  (Claude)    Assistant,          TREK, …
   Tasks     CalDAV)                           AdGuard Home
```

All integrations are outbound: the backend calls the external APIs, nothing calls in (the
Google OAuth callback is the one exception).

## Monorepo layout

npm workspaces, a single `package-lock.json` at the root.

```
apps/backend     NestJS 11 + Prisma 7 + PostgreSQL     (@myhomelab/backend)
apps/frontend    React 19 + Vite + SCSS                 (@myhomelab/frontend)
packages/shared  types and constants used by both sides (@myhomelab/shared)
apps/mobile      Android app (React Native + Expo, TS)  — not an npm workspace
deploy/proxmox   LXC installer (creates the CT, installs, updates, backs up)
releases/        release notes per version, in en / pt-PT / es
scripts/         release and Android build scripts
```

- `packages/shared` must be built before the backend or frontend imports it. The root
  `dev*` and `build` scripts do this for you.
- `apps/mobile` has its own `package-lock.json` and is installed from inside its folder. It
  stays out of the workspaces so the server's `npm ci` never downloads React Native.

## Backend: four layers

Every domain module has the same shape and the same four layers:

| Layer | Responsibility | Never does |
|---|---|---|
| **Controller** | Routes, guards, reading `req.user.id`, DTO validation | Business logic |
| **Service** | Thin shell: injects repositories and calls the right helper | Touch Prisma |
| **Helper** | One business operation — one exported function per file, all inputs as arguments | Be a class or hold state |
| **Repository** | Prisma access; encrypts/decrypts stored credentials | Business rules |

Helpers being plain functions is what lets the same operation be called by a controller, a
scheduler or an agent tool. Some newer modules (board, todos, app updates, notifications…)
talk to `PrismaService` directly from the service and skip the repository layer.

Other cross-cutting decisions:

- **Sessions** are a JWT in an httpOnly, `sameSite: strict` cookie (`secure` behind HTTPS),
  with `aud: "session"` and the user's `tokenVersion`. Each request re-reads the user (and
  role) from the database; logging out bumps `tokenVersion`. Admin routes add a roles guard.
- **API responses never carry secrets**: connected accounts go out through `toAccountView`
  (no tokens, passwords or client secrets), on list, create and update alike.
- **Ownership**: every helper checks the `userId` before reading or writing; another user's
  resource is a 404.
- **Credentials at rest** (OAuth tokens, app passwords, server secrets) are encrypted with
  AES-256-GCM using `TOKEN_ENCRYPTION_KEY`, inside the repository boundary.
- **Live state over SSE**: what each agent is doing is kept in memory and streamed to the
  browser (`GET /agent/stream`). SSE was chosen over WebSockets because the traffic is
  one-way and it reuses the session cookie.
- **Single instance**: in-memory activity, the Claude Code queue, the per-conversation chat lock
  (`assistant/chatTurns.ts`), schedulers without a distributed lock and
  short-lived proposals assume one backend process. Scaling out would need that state moved
  to the database or Redis.

## The AI agent team

Each user has a **team of agents**, stored in the database (`Agent` table) and edited on
the **Team** page: name, description, who it reports to, model, effort, instructions
and tools.

```
              Assistant page · Android app   (POST /assistant/chat)
                              │
                              ▼
                     Jarvis — CEO (root agent)
                 talks to the user, delegates work
               ┌──────────────┼───────────────┬──────────────┐
          ask_admin       ask_infra        ask_doctor      ask_<key>
               ▼              ▼                ▼              ▼
        Administrative   Infrastructure     Personal      any agent the
        assistant        engineer           doctor        user creates
        (email, rules,   (servers,             │
         tasks)           backups, updates)    ├── health data scientist
                              │                └── personal trainer
                              └── Proxmox operator
```

- **Jarvis (CEO)** is the root agent (`reportsToId = null`) and the only one that talks to
  the user. A fresh install creates only Jarvis; the rest of the team is built on the
  Team page (or by asking Jarvis) from the bundled templates.
- **One generic executor** (`runTeamAgent`) runs any agent from its configuration: it
  composes the instructions, picks the model and effort, builds the toolbox, and adds one
  `ask_<key>` tool per active subordinate. A delegation is just a tool call; the
  subordinate returns a short report to its manager (capped at 12,000 characters). Maximum
  depth is 5.
- **Tools** live in toolsets under `apps/backend/src/assistant/toolsets/` (email, servers,
  server control/shell, health, docs, updates, schedules, board, todos, Forgejo, Home
  Assistant, AdGuard, Nextcloud, team management…). The catalogue in
  `agent/tool-catalog.ts` lists every tool with its group and whether it reads or writes.
- **Three permission layers** — an agent can only do what all three allow:
  1. the tools assigned to the agent (Team page);
  2. per-area permissions for the whole assistant (Assistant → Settings → Permissions);
  3. per-app / per-server access for each agent: none, read or write.
- **AI provider**: Anthropic's Claude through **Claude Code** only — the Claude CLI (`claude`)
  installed on the server, signed in with the user's Claude subscription (or a token pasted in
  Settings → AI). Each agent only gets the MyHomeLab tools, exposed through a local MCP bridge,
  plus the MCP servers of the apps that have one (TREK, openGym, …); nothing from the machine
  (shell, files, web) is available to it. Settings → AI also sets how many Claude Code jobs run
  at the same time per user. Token usage is recorded per agent and source, with an optional
  monthly budget alert.
- **Cron jobs**: fixed tasks written in code (`cron-job/cron-job.registry.ts`) that MyHomeLab runs
  on its own, without AI, at the interval each user picks on the app's Cron jobs page (off, hourly,
  every 6 or 12 hours, daily, weekly; daily can also take a Lisbon time to run at). A scheduler checks every minute and runs the due ones one at
  a time, recording the result. Refreshing the AdGuard lists is no longer a cron job: the
  **Update the blocklists** and **Update the allowlists** workflows do it every day with the AdGuard step.
  Each Gmail account has two (Gmail account page → Cron jobs). Running the rules and writing
  them to a document are not cron jobs: a workflow decides when (Gmail steps **Run the rules**
  and **Write the rules to a document**; the rules page says which workflow runs them. Runs of
  one account never overlap (the button, the workflow step and the trigger wait for each other); a
  rule that fails is logged and the next ones still run; a rule must have at least one action; an
  email that already looks the way the rule wants is not touched or counted as modified; "stop
  here" also keeps the later rules' clean-up (archive, star and important expiry) away from those
  emails; archiving can wait 30 minutes, 1, 4 or 6 hours, or N days (each run archives the matching
  inbox emails already that old, so it happens on the first run after the delay); per-email filters (exact, regex, mail kind) look at up to 500 candidates so non-matching
  emails cannot hide the matching ones; and
  migrations `20261215141500_rules_cron_to_workflow` and `20261215141600_rules_doc_cron_to_workflow`
  turned each enabled `gmail.rules_run` / `gmail.rules_doc` cron job into such a workflow, the
  second one daily at midnight). Writing the rules (`rules.doc`: writes each account's rules, alphabetically and each with its
  run position, into regular documents (not logs) laid out as the step's `docLayout` says: `perAccount` (default,
  "Regras do Gmail" in <folder>/<email>), `single` (one "Regras do Gmail" with a section per account, in <folder>) or
  `perRule` (one document per rule, named after it, in <folder>/<email>; a deleted rule's document moves to
  <folder>/<email>/Regras apagadas). The folder is `docSectionId` (default Apps/Gmail). Documents move when the
  chosen folder changes and otherwise stay wherever the user put them; changing the layout never deletes the old
  documents. `Doc.rulesKey` (`all` or `rule:<id>`) and `Doc.placedSectionId` track them. Only rewritten when the
  rules change, keeping the previous version), **Email summary** (`gmail.summary`, an AI
  summary of today's emails left
  in Notifications, one notice per account and day that updates) and **Rule proposals**
  (`gmail.rule_proposals`, analyses unlabelled emails and proposes rules; when turned on the user
  picks the mode: "Apply on its own" turns the new proposals into rules right away and leaves a
  notice with what was created, "Wait for me to accept" opens a "Needs you" notification where
  each proposal is accepted or rejected; it closes when none are pending).
  Every self-hosted app with version detection has an **updates** cron job (Home Assistant and
  Nextcloud have a second one for their add-ons/HACS/firmware or their Nextcloud apps): it checks
  for a new version and, with "Put in a project", puts each available update on the board straight
  away in Waiting for study (the study starts when an update workflow asks for it), one per app or component at a time. The assistant can also turn it on from the chat
  when asked (`update_cron_list` / `update_cron_set`). This is how new versions reach the board on their own; otherwise
  an agent or the user opens them with `update_start`.
  Proxmox servers have the **disk almost full alert**: it reads each running CT's root disk and,
  through the QEMU guest agent, each VM's filesystems (VMs without the agent are listed as
  unknown). Everything is the user's choice: limit, interval (down to every minute), which
  machines, Notifications, and whether an agent handles it. Each alert is a task on the server's
  board, and the path is code (`disk-alert/`): Todo → Study (the agent investigates and saves a
  plan with `disk_alert_save_study`) → In progress when the plan fits the user's limits (safe
  cleanup, or growing a CT disk up to a maximum, a step at a time, never leaving the storage below
  a minimum free) or Waiting for reply otherwise (always for VMs) → Verifying (MyHomeLab measures
  again) → Done. A "yes" on the task or moving it to In progress approves; an alert closes by itself
  when the disk drops 2 points below the limit (so a disk hovering at the limit does not open and
  close alerts on every measurement). If the agent stops without `disk_alert_done` (restart, or it
  ended without calling it), the next measurement closes the alert (below the limit) or moves it to
  Waiting for reply; an alert of a machine removed from the server closes. Only one agent run per
  alert at a time.
- **Claude Code turns**: every Claude Code run starts `claude` processes (hundreds of MB each),
  so each user runs at most N jobs at once in Claude Code (Settings → AI, 1–6, default 2) and
  the rest wait their turn. Only the top of a chain takes a turn (or the first Claude Code run
  under an API lead); its subagents run inside it, so a lead waiting for a subagent never
  blocks the queue. Chat goes ahead of queued background work and, with 2 or more slots, one
  is kept for it; a chat message that cannot get a slot within 90 s answers that the assistant
  is busy (and with what). Subagents are capped per turn (12 delegations, 3 at a time per lead)
  and are killed when their lead ends or the user presses Stop in the chat.

See [Agents and tools](./development/05-agents-and-tools.md) for the details.

## Docs as rules

Users keep Markdown **documents** in the app, of two kinds: **Document** (`RULES`: the user's
rules, notes and guides — agents follow them and propose changes) and **Log** (`LOG`: what was
done, and the notes agents keep for themselves — written by the agents and shown in the History
tab). There are no generated server or app maps: agents see servers and apps live through their
tools. The Documents tab is a plain tree of the user's **folders** (folders inside folders, any
depth) plus the documents at the root; any document can have **sub-documents** under it.
Documents and folders are moved and reordered by drag and drop, and ⋯ → Delete all documents
starts over (typed confirmation). Documents can be linked to a server, a machine, an app, a service monitor,
an agent, a project or a task; the labels of those links follow the server and app names (an
hourly job renames them). Starter documents and template sets (from
`templates/docs/` in the repository) give a new user something to start from.

Agents read these documents instead of having rules hard-coded:

- the agent's instructions carry only the index of the documents (one line each, no
  content); the documents linked to the trigger that is running (or the one it came from),
  to the agent or its projects, and those the request mentions, are listed at the end of the request as documents to read before acting;
- agents search and read documents with `docs_search` / `docs_read`; tools that change
  things refuse to run until every listed document has been read;
- agents can write their own documents (notes and logs), but for the user's documents they
  can only **propose** a change, which the user approves or rejects — what an agent learns
  reaches the user that way, as a change to a rule (a proposal can also merge several
  documents into one);
- precedence is **user rules > agent instructions**, and the more specific rule wins.

The code measures, executes and records; the brakes (what needs approval, which commands
are destructive) are the rules in the documents that the agents follow. A conflict checker
compares rules documents with each other and flags contradictions.

## App updates

MyHomeLab watches the versions of the connected apps, Home Assistant components and the
Proxmox VE hosts. A new version becomes an **available** update; an agent opens it and it
moves through the update project on the board:

```
available → Waiting for study → Study ─(all validated: agent installs)──────────► Ready to update
                                   ├──► Waiting for reply ──(user approves)──────────►
                                   │                                                │
                                   └── Recheck later                                ▼
                                                              In progress → Verifying → Done
                                                                    └──► Failed (rolled back)
```

1. **Study** — an agent reads the release notes and known issues, checks the rules for that
   app, measures the "before" points (read only) and records a study with a risk and a
   recommendation. Safe fixes (a missing backup, freeing space) happen at the start of the
   install, point by point with `update_check`.
2. **Decision** — when everything is validated and the update is safe (not a major jump, not
   high risk, no manual steps, the host only when low risk), it goes straight to *Ready to
   update* and the update workflow validates and installs it. The rest, and anything the agent judges important, waits
   in *Waiting for reply* with the recommendation or a question until the user moves it to
   *Ready to update* (drag on the board, "Yes, install" on the task, or the chat card).
3. **Install** — the installer picks up ready updates, **one at a time** per user, and asks
   an agent to prepare (validate the "before" points of the rules), snapshot and run it, with
   rollback if it fails.
4. **Verify** — the agent checks the "after" points and closes it as done.

Every study, preparation and verification is an **attempt** with each rule point marked
validated / not validated / not applicable, with the evidence. See
[App updates](./development/06-app-updates.md).

## Board, projects and triggers

- **Projects** is a task board (kanban, list and table views) with projects, columns,
  modules, cycles, tasks with keys like `ATU-12`, comments, links, relations and
  attachments. Agents can read and update it through the `board` toolset.
- The **updates project** is created automatically; each opened update is a task in it.
- Each task can have its own conversation with Jarvis; what the user says there counts as
  the answer to the task's open question. A question an agent asks on a task
  (`board_ask_user`) goes to Notifications as an agent notice and closes when answered.
- Project settings → **Delete Done and Cancelled** deletes the project's closed tasks; a task
  of a finished update goes together with the update (its attempts, logs and notices).
- **Triggers** (schedules) are agent jobs: run once, daily, weekly or monthly, or every time a task enters a chosen board column (created there or moved there; each task gets its own one-off run linked to it, and a task that comes back while its run is pending does not call the agent again). The reply can go to a notification or to a new Jarvis conversation.
- **Workflows** (menu Workflows, also from a project's Workflows button) are graphs of steps
  drawn on a canvas: a **When** trigger (manual, schedule, "New email" in Gmail or "New GitHub issue"), fixed
  actions without AI (a Gmail node with 15 operations — read, send, reply, label, archive, run
  the rules… —, notify, post to chat, create a to-do or a board task, wait), **If** conditions,
  quick **AI** steps (text, classify into branches, extract fields) and **Agent** steps (a team
  agent with its tools). Each step can be tested on its own from the editor ("Test step"). A
  durable engine runs them node by node and records each step; the Runs view lights the path
  taken and shows each node's output. The Agenda tab merges workflow schedules, triggers and
  runs paused on a Wait. Jarvis can list, create (always disabled, as a draft), change and run
  them.
- **Tasks** (personal to-dos) is a separate, simpler module with lists (and one level of
  sub-lists), due dates and sub-tasks, synced both ways with Google Tasks and Nextcloud (CalDAV);
  those only have flat lists, so a sub-list goes there by its full name ("Servers / Down"). Renaming
  a synced list (here or there, or renaming the parent of a sub-list) renames it on every side instead
  of creating a new one; deleting a synced list also deletes it in the linked accounts (otherwise the
  next sync would bring it back); a task moved to another list there moves here too, and so does a
  sub-task's parent. When both sides changed a task the newest change wins, but a task completed on one
  side stays completed. No code creates
  to-dos on its own: an agent adds one only when there is something the user really has to do
  or must not forget, and closes the ones that no longer apply.
- **Calendar** works like Tasks: calendars with a colour (and one level of sub-calendars) and events,
  timed or all-day, with a location, notes, links, tags, an event colour, up to five reminders
  (notifications), tentative/free, visibility, guests (with their replies) and a video call link
  (a Google Meet can be requested), and repetition (an RRULE: daily, weekly on chosen days,
  monthly, yearly, with an end date or a count; one occurrence can be changed or deleted on its own).
  Read-only subscriptions to public `.ics` calendars (e.g. Portuguese holidays) refresh every 6 hours, writing only the events that changed, in one transaction. The address is stored encrypted and shown masked; loopback and link-local addresses are refused, and home-network ones are allowed only for an admin. Repetitions are expanded when read and keep the Lisbon wall-clock time
  across daylight saving changes. It syncs both ways, by groups, with Google Calendar (its own app in
  Connected apps, asking only for calendar access) and Nextcloud
  (CalDAV VEVENT), carrying all of the above both ways plus the calendar colour; guests are only
  emailed when "notify guests" is ticked (otherwise Google gets `sendUpdates=none` and Nextcloud
  `SCHEDULE-AGENT=CLIENT`). Unknown properties of a Nextcloud event are kept. A
  Nextcloud calendar that also holds tasks is never deleted from here, only its events. Jarvis and
  the admin agent read and change it (`calendar_*`), the Today page shows today's events and the
  **Calendar** workflow step creates (one event per key), reads or deletes events.

## Notifications

A single notification centre with a badge in the menu (a network error keeps the last count):
service down (only after two failed scheduled checks in a row, each one already retried after
10 s and 30 s), machine missing,
app update available, disk problems and warnings, certificate expiry, app problems and agent
notices. Most notifications close by themselves when the condition
clears (a service comes back, a disk recovers); agent notices close with "Seen".
"Needs you" groups what is waiting for a user decision (update approvals, document
proposals, questions on tasks). A daily summary at 21:00 lists what the agents did on
their own in the last 24 hours and what the AI cost that day.

**Custom apps** (Connected apps → Custom app) cover any self-hosted app without its own
integration: only a name, the address and the server (and CT/VM) where it runs. MyHomeLab
stores no credentials and checks no version for them; the app simply gets the same automatic
service monitor as the other connected apps, and the "Services down" workflow pings it like the rest. Documents linked to the app (its page → Documents) are how the agent learns its rules.

Service outages are handled only by workflows. Service monitors have no scheduler of their own: their
status comes from the workflows' Ping step (per app) and from "Check now", and they never notify. Every
Ping step also keeps each target's last result, and the house structure diagram paints itself from it:
green moving links when the target answers, red when it is down, grey when the data is old or something
upstream is down (apps by id, routers and servers by address, anything else linked by hand). The
"Services down" workflow pings the server's apps every 5 minutes. For each one that is down it first asks
Proxmox whether the app's CT/VM was shut down by hand (the Proxmox step "Shut down manually?": stopped, and
the last stop task was requested by a person, not by an API token); if so it does nothing. Otherwise it
notifies and creates a task in the "Services down" column of the project. If that column has a trigger of
type "when a task enters a column", it calls the server agent, which follows the "Serviço em baixo – como se trata" process document and
the app's and machine's documents: it finds out why it fell, brings it back (unattended it may start or
restart a service, a container or a CT/VM; anything else, or that cannot be undone, it asks about), checks
that it answers, writes the cause on the task and moves it to Done. If it does not come back, it asks on
the task (Waiting for reply). MyHomeLab does not move or close these tasks by itself.

## Internationalisation

- The interface is available in **pt-PT** (source language), **en** and **es**, with
  i18next. The choice is stored in the browser (Settings → Language).
- Strings live in `apps/frontend/src/i18n/locales/<language>/<namespace>.json`, one
  namespace per area; the three files of a namespace always have the same keys.
- Visible text is never hard-coded in JSX.
- Release notes are written in all three languages; the app shows the one for the current
  interface language, falling back to English.
- Still in Portuguese, coming from the backend: API error messages, agent names/actions and
  the assistant's replies. Error responses carry a `code` so the frontend can translate the
  common ones.
