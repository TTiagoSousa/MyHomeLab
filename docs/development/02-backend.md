# Backend

`apps/backend` — NestJS 11, TypeScript, Prisma 7, PostgreSQL. Entry point `src/main.ts`,
root module `src/app.module.ts`.

## Layout

```
apps/backend/
├── prisma/
│   ├── schema.prisma        source of truth for the data model
│   └── migrations/
├── src/
│   ├── main.ts              bootstrap: logger, cookies, validation, CORS, HOST/PORT
│   ├── app.module.ts        registers every module
│   ├── auth/ user/          login, JWT, guards; users and admin management
│   ├── category/ service/   service catalogue
│   ├── connected-account/   connected apps (Gmail, Google Tasks, Nextcloud, Forgejo, …)
│   ├── email-rule/          Gmail rules engine (+ email-rule-proposal/)
│   ├── agent/               agent team, tool catalogue, prompts, permissions, app access
│   ├── assistant/           chat API, agent executor, toolsets
│   ├── claude-code/         runner for the Claude CLI and the local MCP bridge
│   ├── agent-schedule/      triggers (agent jobs) and the daily summary
│   ├── board/               projects board
│   ├── todo/ todo-sync/     personal tasks and Google Tasks / Nextcloud sync
│   ├── calendar/ calendar-sync/  calendar, recurrence, reminders and Google Calendar / Nextcloud sync
│   ├── mail/               the Email page: Gmail threads, labels, attachments and sending (MIME built here)
│   ├── workflow/            workflows: node graph, durable engine, 5 s runner, node runners
│   ├── docs/                documents, proposals, conflict checker
│   ├── app-update/          app / host updates: records, attempts, runner
│   ├── server-connection/   Proxmox servers, SSH commands
│   ├── service-monitor/     HTTP/TCP monitors
│   ├── disk-health/         SMART and ZFS readings
│   ├── health/              health data
│   ├── notification/        notifications
│   ├── ai-credential/       AI provider settings and usage
│   ├── system/              version, releases, self-update, status
│   ├── proxmox/ nextcloud/  plain-function API clients
│   └── utils/               crypto, concurrency, dates
└── .env.example
```

## Anatomy of a module

```
<domain>/
├── <domain>.module.ts
├── <domain>.controller.ts     routes + guards + DTOs
├── <domain>.service.ts        thin shell: delegates to helpers
├── <domain>.scheduler.ts      (optional) cron work
├── dto/                       class-validator DTOs; Update = PartialType(Create)
├── helpers/                   one exported function per file
└── repositories/
    ├── <x>-repository.ts      interface + helper types
    └── prisma/prisma-<x>-repository.ts
```

### The four layers

**Controller** — applies guards, reads `req.user.id`, calls the service. Nothing else.

```ts
@Controller('category')
@UseGuards(JwtAuthGuard)
export class CategoryController {
  constructor(private readonly categoryService: CategoryService) {}

  @Post()
  create(@Body() dto: CreateCategoryDto, @Req() req: Request & { user: JwtPayload }) {
    return this.categoryService.create(dto, req.user.id);
  }
}
```

**Service** — no logic; receives repositories by injection and passes them to the helper.

```ts
async create(dto: CreateCategoryDto, userId: string) {
  return createCategory(dto, userId, this.categoryRepository);
}
```

**Helper** — one business operation, all inputs as arguments, no state. Business
validation and Nest HTTP exceptions live here. Helpers compose: `deleteX` calls `findX`
first, and `findX` is the ownership guard (404 if missing **or not the user's**).

```ts
export async function createCategory(dto, userId, categoryRepository) {
  const exists = await categoryRepository.findByUserAndName(userId, dto.name);
  if (exists) throw new ConflictException('…');
  const order = await categoryRepository.countByUser(userId);
  return categoryRepository.create({ name: dto.name, userId, order });
}
```

**Repository** — interface first, Prisma implementation second. Only repositories touch
`PrismaService`, and they encrypt/decrypt stored credentials, so the rest of the app never
sees ciphertext.

Some newer modules (board, todos, app updates, notifications, monitors…) skip the
repository layer and use `PrismaService` from the service directly.

External API clients (`proxmox/`, `nextcloud/`, the Google clients) are plain function
modules, not injectable providers, so agents and schedulers can reuse them.

## Conventions

- **Never trust a `userId` from the body** — it always comes from `req.user.id`.
- **Route order**: literal routes before parameterised ones (`@Patch('reorder')` before
  `@Patch(':id')`).
- **Validation**: a global `ValidationPipe` with `transform` and `whitelist`; undeclared
  fields are silently dropped.
- **Ordering**: sortable entities have an integer `order`. Create appends at the end;
  delete closes the gap; reorder checks that the submitted ids are exactly the user's ids
  and applies them in a transaction.
- **Errors**: Nest exceptions with a message that says what to do. Where the frontend must
  react, include a `code` (e.g. `AI_KEY_MISSING`, `SERVER_UNREACHABLE`). Prisma errors that
  escape a service go through the global `PrismaExceptionFilter` (`src/prisma`): a duplicate
  (`P2002`) and a still-referenced row (`P2003`) become 409, a missing row (`P2025`) 404.
- **Naming**: files `kebab-case.type.ts`, helpers `camelCase.ts` named after their
  function, classes `PascalCase`, module constants `SCREAMING_SNAKE`.
- **Comments** explain *why*, not *what* (backend comments are in European Portuguese).

## Schedulers

Each `@Cron` has a `name`, which is what **Admin → Status** shows. The usual pattern:

```ts
for (const account of dueAccounts) {
  try { await work(account); }
  catch (error) { this.logger.error(message, error instanceof Error ? error.stack : undefined); }
  finally { await repo.update(account.id, { lastRunAt: new Date() }); }
}
```

Board timers: `BoardTimerScheduler` ("Timers das tarefas", every minute) calls
`BoardService.runTimers`, which moves each task whose timer is due (`timerAt`) and each task due
(`dueDate`) in a column whose rule says "on the due date". A column rule (`BoardState.timerStateId`
+ `timerDays`) gives every task that enters it a timer (N days, or the due date). The workflow
board step has a "Set timer" operation (`task.timer`) and the agent sets one through
`board_update` (`timer_state`, `timer_at`, `timer_off`).

The `finally` matters: a failing account must not retry in a tight loop. Filter by provider
before the loop. Schedulers assume a single backend instance (no distributed lock).

Exception: the Gmail rules run from a workflow (a Gmail `rules.run` step) or "Run now", and
`runEmailRules` only records `lastRunAt` after a successful run
(so the page never says "ran 5 min ago" when it failed). A Google account whose access was revoked (`invalid_grant`) is set inactive
with a "reconnect" notification, so it leaves the loop instead of failing forever. Every
request to Google has a 30 s timeout.

**Cron jobs** (`cron-job/`): every minute `CronJobScheduler.tick` calls `runDue`, which only
claims and launches. For each due job (enabled, interval > 0, account active or a server) it
moves `nextRunAt` forward *before* running, with a conditional `updateMany where { id, nextRunAt }`
(a restart mid-run never repeats it). The next time is anchored on the previous `nextRunAt`
(`anchoredNextRun`, skipping missed slots), not on when it started. Each job then runs in the
background with a per-job in-flight guard and a timeout (10 min; 30 min for AI jobs); AI jobs
(`gmail.summary`, `gmail.rule_proposals`, flagged `ai` in the registry) run in their own lane, one
at a time, so they never delay the 1-minute disk alert, and they can't run more often than every
6 hours. Each run leaves a `CronJobRun` (the last 10 are kept). Failures count in `failCount`:
from the 3rd in a row the next run backs off exponentially (`cronBackoffNextRun`, 2, 4, 8…
intervals, capped at a day or one interval), and at 10 the job pauses itself (`enabled: false`,
`pausedReason: 'failures'`). The first failure opens a notification (`cron:<id>`), the auto-pause
updates it, and the next success resolves it. Jobs of a disconnected or inactive account get
`pausedReason: 'account'` and one notification per account (`cron-account:<accountId>`). "Run now"
also runs in the background and returns at once. `EmailCronService.rulesRun` has a per-account
in-process lock: two workflow steps for the same account at once join the same run.

**Triggers** (`agent-schedule/`): `claim` is conditional too (`updateMany where { id, nextRunAt }`).
On boot, `failInterrupted` fails what was running, notifies, and puts one-off triggers back in the
queue once (`interruptRequeues`), except update studies and disk alerts. A one-off trigger that
fires more than 6 hours late says so in its request and run result. Updates no longer get
triggers: `reconcileUpdates` removes any pending "Study …" / "Recheck …" left from before; the
study, the recheck and the install are steps of the update workflows. Every night at 04:40 (`pruneOnce`)
one-off triggers that already ran and have not changed for 30 days are deleted, so the list does
not grow forever (one-off triggers disabled by hand before running stay).

**AI budget**: with a monthly budget and "Stop at 100%" on (the default, `AiCredential.budgetHardStop`),
automatic work is refused once the month's cost reaches it: `assertAutomaticBudget` (in
`ai-credential/helpers`) throws `AutomaticBudgetError` and notifies once a month. Triggers (not a
user's board comment), AI cron jobs, update studies and the workflow AI and agent steps call it;
chat does not.

**Disk alert**: the notification is opened when the alert opens and only updated again when the
percentage climbs into a new 5% step (`DiskAlert.notifiedPercent`); one that was resolved stays
resolved until the alert closes.

**Workflows** are a separate mechanism (the cron jobs above are untouched). `WorkflowRunner`
(`workflow/engine/workflow.runner.ts`) is an `@Interval('Workflows', 5000)` that launches due
schedule, interval and Gmail triggers (skipping interval and Gmail ones inside the workflow's
quiet hours, `helpers/inQuietHours.ts`, and an interval round while the previous interval run
is still open — rounds never pile up; the Gmail poll runs outside the tick so a slow account
does not hold the others), wakes runs whose **Wait** has ended and parents whose child runs
have all finished (`WorkflowEngine.wakeFinishedParents`), promotes queued runs and hands running
ones to `WorkflowEngine` — at most 20 advancing at once. Top-level runs (also retries, reruns and
runs called by another workflow) are promoted up to the workflow's `maxParallel` (runs in a Wait
do not take a slot, unless `settings.serial` — "one at a time, even while waiting" — is on: then
waiting runs count too and only one is open at a time); the rounds of a **For each** (trigger `forEach`) up to the node's
`concurrency`, counted per parent. Once an hour it deletes finished runs older than
`settings.retentionDays` (default 30). A schedule trigger whose time passed more than
`config.maxLateMinutes` ago (default 30; 0 = always run; "once" never skips) — the backend was
down — skips that time instead of running at an odd hour (`helpers/missedSchedule.ts`). A
transient database error (`helpers/transientDbError.ts`: connection lost, transaction timeout)
does not fail the run: the engine's transactions retry (15 s timeout) and the runner leaves the run
running and fails it only on the third error in a row.

A run carries a snapshot of the graph and its pending node queue; the engine runs node by node
and saves every step (`WorkflowRunStep`) together with the new queue in one transaction, so a
restart never skips the rest (and a node already done whose queue was not saved continues on its
saved port). `recoverInterrupted` on boot (and `advance`, for a step left running by an earlier
round): a read-only node runs again, and so does a write that is safe to repeat
(`helpers/repeatableWrite.ts`: labels, archive, mark read, run the rules, open updates for study);
any other node that writes is marked interrupted and the run fails, so an email is never sent
twice. A node can retry
(`config.retries` / `retryMinutes`; each try waits twice as long as the previous one, at most a
day; a node that failed while resuming a wait — the reply poll of a send-and-wait, an update
phase — waits again instead of redoing its action), has a time limit (`config.timeoutMinutes`,
default 15 min for agents, 30 for the Gmail "Run the rules" step and 5 for the rest; on timeout the
context's `signal` is aborted (the rules stop between rules and emails instead of carrying on behind),
the error says where the step was (`context.progress.at`, e.g. the account and rule) and a
node that writes is not retried, since it may have done its action) and an `erro` port whose output keeps the error (`{{node.error}}`); an
unhandled failure fails the run and, unless `settings.onError.notify` is `false`, sends a
`workflow-failed:<id>` notification. With `config.onFail: "continue"` and no `erro` port, a failed
step keeps its error and the run follows the normal `out` port; the run ends done and the
notification lists the failed steps. With `settings.onError.workflowId` (a workflow of the same
user, not itself) it also starts that workflow with trigger `error` and
`data: { failedRun, workflow, error, node }` and the `callChain` — never from a run that is
itself an error run, nor towards a workflow already in the chain (no error loops through a
called workflow). A failure outside a node (database, broken graph) fails the run the same way
(`WorkflowEngine.failOutside`: notification and error workflow, `node: null`). A
node with several parents waits until no pending branch can still reach it
(`helpers/nextRunnable.ts`); graphs with cycles are refused (`helpers/parseGraph.ts`). Step
outputs are capped at 200 000 characters (`helpers/capOutput.ts`): each field is cut without
changing its shape (lists keep their first items, `cortado` and `listasCortadas` say so), and
the engine keeps that same capped object in memory, so the data is identical after a Wait,
restart or retry. Cancelling is final and cascades to the open child runs: the engine only writes
to runs still running, and the running step is aborted (`engine/runAborts.ts`: agents and AI
calls stop) and stays cancelled. "Restart the workflow" stops when the workflow is disabled,
except for a chain started by hand while it was already disabled (`triggerData.manualDrain`),
which keeps going to empty the column; when it does not restart, the last step says why. Step
tests and simulations go through the monthly AI budget and the daily token cap too.

Node types (`workflow.types.ts`): `trigger`, `gmail`, `ai`, `agent`, `if`, `wait`, `notify`,
`chat`, `todo`, `board`, `forEach`, `filter`, `switch`, `stop`, `set`, `merge`, `subworkflow`.
Text fields take `{{node.field}}` tokens with optional filters (`helpers/renderTemplate.ts`,
`helpers/templateFilter.ts`): `{{x.emails | count}}`, `| join:", "`, `| default:"…"`, `| json`,
`| date:"dd/MM HH:mm"` (Lisbon; also reads `dd/MM/yyyy` dates, `helpers/parseLooseDate.ts`),
`| first`, `| upper`, `| lower`. Field names may have accents, hyphens and spaces
(`{{extract.Data de fim}}`); a field is found by its exact name or by the name without accents
and spaces, so `{{set.Ação}}` reads the `Acao` that **Set values** writes.

- `trigger`: mode `manual`, `interval` (every `everyMinutes`, 5–1440; `workflowNextRun` adds it
  to the last scheduled time, so it never drifts), `schedule` (a weekly one without a weekday
  runs on Monday, as the editor shows), `called` (only runs when another workflow calls it, or by hand),
  `column` ("When a task enters a column", `stateId`: `BoardService.onTaskEntered` fires when a
  task is created in that column or moved there, and `WorkflowService.startColumnRuns` queues a
  run of each enabled workflow watching it with `taskId`, `projectId` and `stateId` in `data`;
  never the workflow that moved the task, nor one already in `triggerData.columnChain` — the
  column workflows that led to this move, at most 5 — so two column workflows cannot bounce a
  task forever; not when one of its runs is already queued; entries are handled one at a time,
  so two tasks at once never queue two runs)
  or `gmail` ("New email", `engine/pollGmailTrigger.ts`: checks the search every `pollMinutes`
  through `nextRunAt`; the first look only marks the existing emails, then at most 10 new ones
  per round, one run per email with `triggerData.email`, or one run with all of them when
  `batch` is on, up to 50). It skips the account's own emails unless `skipOwn` is `false`. The
  seen ids live in `Workflow.triggerState`: each run is created in the same transaction as the
  state up to that email (`WorkflowService.startGmailRun`), so an email starts one run, once.
  `Workflow.triggerVersion` goes up when the trigger config changes or the workflow is turned on
  again (the state is cleared); a poll still in flight then writes nothing. A failed poll opens a
  `workflow-trigger:<id>` notification. The `github` trigger ("New GitHub issue",
  `engine/pollGithubTrigger.ts`) works the same way: `accountId`, `repo` (`owner/name`), optional
  `labels` (comma separated) and `pollMinutes` (1–60, default 5); the seen issue ids are kept per
  account and repository (600 at most), the first look only marks the existing issues, then at most
  10 new ones per round, one run per issue with `number`, `title`, `body`, `url`, `labels`, `author`,
  `repo` and `createdAt`. "Test step" uses the latest issue. Runs started with input data (`POST /workflows/:id/run`
  with `{ data }`, `workflow_run`, a `subworkflow` node, the error workflow) get it in the
  trigger's `data` and top-level fields.
- `gmail`: one node with `config.operation`, as in n8n (`GMAIL_OPERATIONS`: read many / one,
  send, reply, add / remove label, mark read / unread, star, archive, trash, create draft, list /
  create labels, run the rules, write the rules to their document) — `nodes/runGmail.ts`. `nodes/gmailAccess.ts` resolves the
  accounts (only the user's own Gmail accounts), caches tokens and parses the target emails
  (`{{x.email}}`, `{{x.emails}}` or ids; loose text that is not ids is refused). Sends, replies
  and drafts reserve a slot in `WorkflowSendCount` (one row per workflow per Lisbon day,
  `helpers/reserveSend.ts`: an `INSERT … ON CONFLICT DO UPDATE … WHERE sends < limit`, so two
  steps at once never pass `settings.maxSendsPerDay`, default 30; a failed send gives it back).
  `nodes/runGmailMore.ts` has the thread operations (read many / one, reply to the last message,
  add / remove label, trash / untrash), the draft ones (list, read, delete), label info and
  delete, and **send and wait for a reply**: it sends, then the step waits (`waitUntil`, checked
  every 2 minutes); on each wake the engine calls `resumeNode` (`nodes/nodeRunners.ts`), which
  looks in the thread for a message after the sent one without `SENT` or `DRAFT`, and goes on
  through `respondeu` with it or, after `waitHours` (default 24, up to 720), through
  `semResposta`. A Gmail error while waiting only tries again next time. Deleting emails or
  threads for good is not offered (use trash).
- `proxmox` (`nodes/runProxmox.ts`, no AI): `disks.list` reads the disk of the running CTs and
  VMs (reusing `measureGuestDisks`) with the virtual disk, its storage and the storage's free
  space (`disks`, `maxUsage`) and `grownHoursAgo` (hours since a workflow last grew that disk,
  from the step history, `helpers/lastDiskGrowths.ts`); `serverIds`, a `serverId` token and
  `vmids` narrow it.
  `disk.grow` grows the disk of one item (`target`, e.g. `{{cada.item}}`) by `growGb`; the code
  caps it at 50 GB, refuses when the storage would keep less than 5 GB and never grows the same
  disk twice within an hour. In a VM the partition
  still has to be grown inside (the agent does it).
  `updates.list` reads what the Proxmox host itself has to update (not the apps) through
  `AppUpdateService.checkHostNow` (the same check as the 6-hourly one, which creates the
  available host updates); `kinds` picks `version` (a new Proxmox VE) and/or `packages` (the
  system packages without Proxmox VE itself: kernel and Debian), empty = both; it gives `count`,
  `pending` (updates not opened yet) and `servers` with the package list. `updates.open`
  (`openHostForStudy`) opens the available ones of those kinds in the server project, in
  Waiting for study, each in its own task; it installs nothing.
  The other operations (`nodes/runProxmoxMore.ts`, `workflow/proxmoxOperations.ts`) work on one
  server (`serverId`, or the only one): `nodes.list`, `version.get`, `tasks.list`,
  `storage.list`, `physicalDisks.list` (SMART health), `zfs.list`, `guests.list` (`search`,
  `status`; templates left out) and, for one CT or VM (`target`: the number or the name),
  `guest.status`, `guest.config`, `guest.manualStop` (outputs `sim` / `nao`: `sim` when the CT/VM
  is stopped and its last start/stop task was a shutdown/stop requested by a person, not an API
  token; `nao` otherwise, also with no `target` or when Proxmox cannot be read),
  `guest.start` / `shutdown` / `reboot` / `stop`,
  `snapshots.list`, `snapshot.create` / `snapshot.delete` (`snapshot`, a name Proxmox accepts)
  and `guest.backup` (vzdump, snapshot mode). The ones that change something do not run in a
  simulated test.
- `doc` (`nodes/runDoc.ts`): writes a LOG document into a Documents folder path (`folder`,
  created as needed, e.g. `Servidores/<server>/Logs e registos/Disco cheio`); `mode: append` adds a timed
  entry to the log with the same title in that folder. LOG documents with a folder show in it in
  the Documents library.
- `agent` steps can narrow the agent's tools (`config.tools`, never add; with tools picked the
  agent does not delegate) and pick the model (`config.model`, `OPUS` / `SONNET`).
- Templates can bring documents (`docs`, created once and linked by `@<ref>` in `docIds`,
  `helpers/ensureTemplateDocs.ts` / `withTemplateDocs.ts`). **Disco cheio** (`disk-full`): every
  10 minutes read disks → filter ≥ 80% → for each: grown in the last 24 h? (then only notify) →
  storage has 25 GB? → grow +20 GB → agent checks
  with the "Discos — cuidados ao aumentar" guide → measure again → below 80%? → log, else notify.
- `homeassistant` (`nodes/runHomeAssistant.ts`, operations in `homeAssistantOperations.ts`, no AI):
  one operation per Home Assistant API route the app knows, on the chosen HA (`accountId`; empty
  when only one is connected). States and history (`states.list`, `state.get`, `history.get`,
  `logbook.get`, `statistics.get`, `template.render`, `calendar.events`, `camera.snapshot`),
  actions (`services.list`, `service.call`, `event.fire`), automations/scripts/scenes
  (`config.get|save|delete`, `config.check`), registries and dashboards (`registries.list`,
  `entity.update`, `device.update`, `dashboard.get`), updates (`updates.list` by group,
  `updates.open` opens the new ones for study, `system` also takes Core), system (`info.get`,
  `user.current`, `systemLog.list`, `errorLog.get` — the Supervisor core log, `/api/error_log` on
  older HA), Supervisor (`addons.list`, `addon.info`, `addon.logs` through `/api/hassio`,
  `host.info`) and backups (`backups.list`, `backupAgents.list`, `backup.generate` with the
  automatic settings, `backup.delete`, `backup.restore`). Fields take `{{…}}`; JSON fields must be
  an object; long lists and texts are capped. Write operations only run for real outside a
  simulated test. The **Atualizar o Home Assistant** and **Atualizar as apps do Home Assistant**
  templates start with *Check updates* → any new? → *Open for study*, like the Proxmox one.
  **Atualizações das apps** (`apps-updates`) only detects, in five steps: every 6 hours one *Update →
  Open the new ones* step (`update.open`, every part: the app, the HA system, add-ons, HACS, firmware
  and other integrations, the Nextcloud apps) checks every connected app and opens the new versions in
  *Waiting for study*, one task per update. An app that fails (disconnected, token refused, no answer)
  does not stop the others: its error goes to the step summary. Then the Proxmox steps check and open the
  Proxmox VE version and the system packages, each on its own. Apps connected later are covered without
  changing the design. Nothing is installed.
- `opengym` (`nodes/runOpenGym.ts`, operations in `openGymOperations.ts`, no AI): the paired openGym
  profile (`accountId`; empty when only one is connected). Server and profile (`health.get`,
  `profile.get`), routines and the weekly plan (`routines.list`, `week.get`, `exercises.search` in the
  catalog of the installed version, `routine.create` with a JSON list of exercises, `routine.delete`,
  `week.schedule` with weekdays 0–6), workouts (`workouts.list` for the last `days`) and updates
  (`updates.list` reads the installed and latest version without saving, `updates.open` checks the
  version and opens a new one in *Waiting for study*). Writes reuse the assistant's openGym tools
  and fail the step when they report an error.
- `trek` (`nodes/runTrek.ts`, operations in `trekOperations.ts`, no AI): the connected TREK
  (`accountId`; empty when only one is connected). `health.get` (the public app config: version,
  open sign-up, time zone, MCP connected), `trips.list` (`list_trips` of the TREK MCP),
  `tool.read` (any read-only TREK MCP tool with JSON arguments; tools that change things are
  refused), `backups.list` and `backup.create` (the admin login) and updates (`updates.list`,
  `updates.open`, as in openGym).
- `adguard` (`nodes/runAdguard.ts`, operations in `adguardOperations.ts`, no AI): the connected
  AdGuard Home (`accountId`; empty when only one is connected). `status.get` (version, running,
  protection), `filters.list` (blocklists and allowlists with rules and last update), the writes
  `blocklists.refresh` and `allowlists.refresh` (download the enabled lists now; `updated`) and
  updates (`updates.list`, `updates.open`, as in openGym). App updates opens its new versions (generic step), and the
  `adguard-blocklists` / `adguard-allowlists` templates run the refreshes every day (4:00 and 4:30).
- `nextcloud` (`nodes/runNextcloud.ts`, operations in `nextcloudOperations.ts`, no AI): the connected
  Nextcloud (`accountId`; empty when only one is connected), with the stored app password.
  `status.get` (`status.php` version, maintenance, pending `occ upgrade`, the account and whether
  it is an admin), `apps.list` (the enabled apps through the OCS provisioning API with the installed
  version and the latest one in the App Store for this server version; admin only) and updates:
  `updates.list` (`groups`: `server` and/or `apps`; Nextcloud itself against the latest
  `nextcloud/server` release, the same source as the version check, and each app against the App
  Store, one item each, built by `helpers/nextcloudUpdateItems.ts`; without an admin account the apps
  are skipped with a `note`) and `updates.open` (runs the `app` and/or `components` check and
  opens them in *Waiting for study* with parts `app` / `apps`, one task per item). It has two
  App updates opens both (the server and the apps), and the **Atualizar o Nextcloud**
  (`nextcloud-install`, every 6 hours, 02:00–06:00 window) and **Atualizar as apps do Nextcloud**
  (`nextcloud-apps-install`, every hour) templates take them through study, decision, checks and the
  usual install: the agent runs `occ upgrade` / `occ app:update <id>` on the Nextcloud machine
  ("Where it runs": the CT or VM of a server connection) with `update_prepare` / `update_run`, with a
  snapshot before and a rollback to it when the run fails.
- `forgejo` (`nodes/runForgejo.ts`, operations in `forgejoOperations.ts`, no AI): the connected
  Forgejo (`accountId`; empty when only one is connected), with the stored token. `status.get` (the
  version and the token's account, and whether it is an admin) and updates: `updates.list` reads the
  installed and latest versions through the Forgejo entry of `VERSION_SOURCES` (the Forgejo API and
  the stable releases of `forgejo/forgejo` on Codeberg), the same source as the version check, so
  the step and the app's "See updates" agree; `updates.open` runs the `app` check and opens the new
  version in *Waiting for study*, in its own task. App updates opens its new versions (generic step), and the
  **Atualizar o Forgejo** template (`forgejo-install`, every 6 hours, 02:00–06:00 window: Forgejo
  restarts and migrates its database) takes it through study, decision, checks and the usual
  install on the Forgejo machine ("Where it runs") with `update_prepare` / `update_run`, a snapshot
  before and a rollback to it when the run fails, following the Forgejo rules.
- `dispatcharr` (`nodes/runDispatcharr.ts`, operations in `dispatcharrOperations.ts`, no AI): the
  connected Dispatcharr (`accountId`; empty when only one is connected), with the stored API key.
  `status.get` (the version from `/api/core/version/`, the key's user, whether it is an admin —
  user level 10 — and the channel count) and updates: `updates.list` reads the installed and latest
  versions through the Dispatcharr entry of `VERSION_SOURCES` (`/api/core/version/` and the GitHub
  releases of `Dispatcharr/Dispatcharr`), the same source as the version check; `updates.open` runs
  the `app` check and opens the new version in *Waiting for study*, in its own task. It has a branch
  in App updates, and the **Atualizar o Dispatcharr** template (`dispatcharr-install`, every 6 hours,
  02:00–06:00 window: the container restarts and cuts the streams of anyone watching) takes it
  through study, decision, checks and the usual install on the Dispatcharr machine ("Where it
  runs"; `docker compose pull` and `up -d`) with `update_prepare` / `update_run`, a snapshot before
  and a rollback to it when the run fails, following the Dispatcharr rules.
- `frigate` (`nodes/runFrigate.ts`, operations in `frigateOperations.ts`, no AI): the connected
  Frigate (`accountId`; empty when only one is connected). With a user it logs in on every call
  (`POST /api/login`, the JWT from the `frigate_token` cookie; the self-signed certificate of port
  8971 is accepted); without one it is the internal port 5000. `status.get` (the version from
  `/api/version`, the cameras from `/api/stats` and the ones without image in `stopped`, the
  detectors and the uptime) and updates: `updates.list` / `updates.open` through the Frigate entry
  of `VERSION_SOURCES` (`/api/version` without the commit, and the GitHub releases of
  `blakeblackshear/frigate`). App updates opens its new versions (generic step), and the
  **Atualizar o Frigate** template (`frigate-install`, every 6 hours, 02:00–06:00 window: the
  container restarts and the cameras stop recording for a few minutes), installing with
  `docker compose pull` and `up -d` on the Frigate machine with a snapshot, following the Frigate
  rules (a copy of `config.yml` before; afterwards every camera shows an image again).
- `mediaapp` ("Movies and series", `nodes/runMediaApp.ts`, operations in `mediaAppOperations.ts`,
  no AI): Radarr, Sonarr, Prowlarr, Bazarr or qBittorrent (`app` = `RADARR` | `SONARR` |
  `PROWLARR` | `BAZARR` | `QBITTORRENT`; `accountId`, empty when only one of that app is
  connected). The client is `media-stack/media-stack.client.ts`: the Servarr API (`/api/v3`, `/api/v1`
  in Prowlarr) with `X-Api-Key`, Bazarr's `/api` with `X-API-KEY`, and the qBittorrent WebUI API v2
  with a session cookie from `/api/v2/auth/login` (with a `Referer`). `status.get` (version,
  `loggedIn`, items, missing, queue, issue counts, qBittorrent transfer), `health.list` (the app's own
  health warnings; in qBittorrent the connection and torrents in error), `queue.list` and updates:
  `updates.list` / `updates.open` through the `VERSION_SOURCES` entry (GitHub releases; qBittorrent
  only has `release-x.y.z` tags). Templates `radarr-install`, `sonarr-install`, `prowlarr-install`,
  `bazarr-install` and `qbittorrent-install` (every 6 hours, 02:00–06:00 window). Permission area:
  `updates`.
- `jellyfin` (`nodes/runJellyfin.ts`, operations in `jellyfinOperations.ts`, no AI): the connected
  Jellyfin (`accountId`; empty when only one is connected), with the API key from Connected apps.
  `status.get` (the version and server name from `/System/Info`, how many sessions are playing from
  `/Sessions`, and `pendingRestart`) and updates: `updates.list` / `updates.open` through the
  Jellyfin entry of `VERSION_SOURCES` (the public info and the GitHub releases of `jellyfin/jellyfin`).
  App updates opens its new versions (generic step), and the **Atualizar o Jellyfin** template (`jellyfin-install`,
  every 6 hours, 02:00–06:00 window: the server restarts and playback stops), installing the way it
  is installed on the Jellyfin machine with a snapshot (a copy of the data folder before, nobody
  watching; afterwards the version, libraries and plugins match).
- `giteamirror` (`nodes/runGiteaMirror.ts`, operations in `giteaMirrorOperations.ts`, no AI): the
  connected Gitea Mirror (`accountId`; empty when only one is connected). `status.get` (the version,
  status and database from `/api/health`, which needs no key, and, with the API key, how many
  repositories there are and how many failed) and updates: `updates.list` / `updates.open` through
  the Gitea Mirror entry of `VERSION_SOURCES` (`/api/health` and the GitHub releases of
  `RayLabsHQ/gitea-mirror`). App updates opens its new versions (generic step), and the **Atualizar o Gitea Mirror**
  template (`gitea-mirror-install`, every 6 hours, 02:00–06:00 window), installing the way it is
  installed on its machine with a snapshot.
- `github` (`nodes/runGithub.ts`, operations in `githubOperations.ts`, no AI): the connected GitHub
  account (`accountId`; empty when only one is connected) and a `repo` (`owner/name`, `{{…}}`
  allowed). `issues.list` (pull requests left out), `issue.get` (with comments), `issue.create`,
  `issue.comment`, `issue.close`, `issue.reopen`, `pulls.list` and `runs.list` (Actions runs).
  Closing an issue counts as risky when Jarvis builds the workflow. Two templates use it with the
  "New GitHub issue" trigger: `github-issue-to-task` (each new issue becomes a task on a project
  board) and `github-issue-study` (the task, then an agent step that studies the issue with the
  GitHub read tools, then an `issue.comment` step that posts its findings on the issue — agent
  steps cannot write to GitHub unattended).
- `zigbeedongle` (`nodes/runZigbeeDongle.ts`, operations in `zigbeeDongleOperations.ts`, no AI,
  read-only, permission area `homeAssistant`): the connected SONOFF Dongle (`accountId`; empty when
  only one is connected), read through `refreshZigbeeDongleAccount` (it also refreshes the stored
  version). `status.get` gives `online`, `loggedIn`, `haConnected`, `haDown` (it answers but nothing —
  Home Assistant or Zigbee2MQTT — is connected to its Zigbee port), `connectedFor`, `mode`, the
  ESP32/MG24 versions and latest ones with `esp32UpdateAvailable` / `mg24UpdateAvailable` /
  `updateAvailable`, `ieee`, `ip`, `mac`, `uptime`, `lastNotifications` and `lastNotification`; an
  offline dongle does not fail the step (`online` false). `updates.list` lists the firmware versions
  against the latest the dongle knows (needs the panel password). Nothing is installed or changed.
  The **Ping do dongle Zigbee** template (`zigbee-dongle-ping`) pings every dongle every 10 minutes
  (Ping in `apps` mode, `providers: ['ZIGBEE_DONGLE']`; notification when down, closed when back),
  then reads its status and notifies when Home Assistant is not connected (`haDown`).
- `netbird` (`nodes/runNetbird.ts`, operations in `netbirdOperations.ts`, no AI, read-only,
  permission area `netbird`): the connected NetBird (`accountId`; empty when only one is
  connected), read through `refreshNetbirdAccount`. `status.get` gives peer counts (online,
  offline, `offlinePeers`), groups, policies, routes, networks and the peers with an expired login
  or awaiting approval; `peers.list` lists peers (`filter`: all, online or offline; `groups`: comma
  separated group names, empty = all); `peers.check` opens one `SERVICE_DOWN` notification per
  offline peer (subject `netbird-peer:<account>:<peer>`, never repeated) and resolves those of peers
  that are back. Nothing changes in NetBird from a workflow: changes are Jarvis's, with approval.
  The **Peer em baixo no NetBird** template (`netbird-peer-down`) runs `peers.check` every 10 minutes.
- `gametracker` (`nodes/runGameTracker.ts`, operations in `gametrackerOperations.ts`, no AI): the
  connected GamesTracker (`accountId`; empty when only one is connected), with the stored token.
  `status.get` (the version from `/api/health`, the token's user, whether it is an admin and the
  number of games on the shelf) and updates: `updates.list` reads the installed and latest versions
  through the GamesTracker entry of `VERSION_SOURCES` (`/api/health` and the GitHub releases), the
  same source as the version check; `updates.open` runs the `app` check and opens the new version in
  *Waiting for study*, in its own task. App updates opens its new versions (generic step), and the **Atualizar o
  GamesTracker** template (`gametracker-install`, every 6 hours, 02:00–06:00 window: the app
  restarts) takes it through study, decision, checks and the usual install on the GamesTracker
  machine ("Where it runs") with `update_prepare` / `update_run`, a snapshot before and a rollback
  to it when the run fails.
- `immich` (`nodes/runImmich.ts`, operations in `immichOperations.ts`, no AI): the connected Immich
  (`accountId`; empty when only one is connected), with the stored API key. `status.get` (the version
  from `/api/server/version`, the key's user, whether it is an admin and the number of photos and
  videos) and updates: `updates.list` reads the installed and latest versions through the Immich
  entry of `VERSION_SOURCES` (`/api/server/version` and the GitHub releases); `updates.open` runs the
  `app` check and opens the new version in *Waiting for study*, in its own task. It has a branch in
  App updates, and the **Atualizar o Immich** template (`immich-install`, every 6 hours, 02:00–06:00
  window: the containers restart and the database migrates) takes it through study, decision,
  checks and the usual install on the Immich machine with `docker compose`, a snapshot before and a
  rollback to it when the run fails, following the Immich rules.
- `stirling` (`nodes/runStirling.ts`, operations in `stirlingOperations.ts`, no AI): the connected
  Stirling-PDF (`accountId`; empty when only one is connected), with the stored API key.
  `status.get` (the version and status from `/api/v1/info/status`) and updates: `updates.list` reads
  the installed and latest versions through the Stirling-PDF entry of `VERSION_SOURCES` (the same
  source as the app's "See updates"); `updates.open` runs the app's `app` cron job and opens the new
  version in Waiting for study. A branch of **Atualizações das apps** (`verStirling` /
  `novasStirling` / `abrirStirling`). PDF work stays with the assistant (`stirling_*`).
- `clickhouse` (`nodes/runClickhouse.ts`, operations in `clickhouseOperations.ts`, no AI): the
  connected ClickHouse (`accountId`; empty when only one is connected), with the stored user and
  password. `status.get` (version, user, number of databases), `databases.list` (the databases you
  created, without the system ones, with tables, rows and bytes) and `databases.ping` (`databases`:
  the chosen ones, or every database that exists on each run when empty; the server has to answer
  and each database has to exist, the name always quoted; `down` and `downCount` feed the usual
  If → For each → Notify / Tasks steps, like the Ping step; each database's result is saved in
  `PingResult` under the key `db:<app id>:<database>`, with no app id so it never paints the app's
  own box, and with the app's server and guest; when the server does not answer, the known
  databases are marked down; what comes back is closed like the Ping step does, through
  `helpers/closeBack.ts` — the workflow's open notice, task and board card for the server, key
  `<app id>:*`, and for each database that answers again — with `backCount` in the output and
  `closeBack: false` to turn it off). Updates: `updates.list` reads the
  latest fix of the installed line through the ClickHouse entry of `VERSION_SOURCES` (moving to a
  new line is left to the study); `updates.open` opens it in *Waiting for study*. It has a branch
  in App updates and the **Atualizar o ClickHouse** template (`clickhouse-install`, every 6 hours,
  02:00–06:00 window).
- `nginx` (`nodes/runNginx.ts`, operations in `nginxOperations.ts`, no AI): the connected Nginx
  Proxy Manager (`accountId`, empty when there is only one). `status.get` gives the version, the
  account, the proxy host and certificate counts and the certificates that expire within 14 days
  (`expiring`); `updates.list` and `updates.open` work like Immich's, through the Nginx Proxy Manager
  entry of `VERSION_SOURCES`. App updates opens its new versions (generic step), and the **Atualizar o Nginx Proxy
  Manager** template (`nginx-install`, every 6 hours, 02:00–06:00 window).
- `coolify` (`nodes/runCoolify.ts`, operations in `coolifyOperations.ts`, no AI): the connected
  Coolify (`accountId`, empty when there is only one). `status.get` gives the version, the server
  and resource counts and the resources that are down; `resources.list` lists the applications,
  services and databases with their state (`running` and not `unhealthy` counts as up), with
  `down`, `downCount`, `ok`, `items` and `text` for If → For each → Notify / Tasks; `updates.list`
  and `updates.open` work like the other apps, through the Coolify entry of `VERSION_SOURCES`. App
  updates opens its new versions (generic step), and the **Atualizar o Coolify** template (`coolify-install`, every 6
  hours, 02:00–06:00 window).
- `pbs` (`nodes/runPbs.ts`, operations in `pbsOperations.ts`, no AI): the connected Proxmox Backup
  Server (`accountId`, empty when there is only one; API token, certificate pinned by fingerprint in
  `pbs/pbs.client.ts`). `status.get` gives the version, uptime and the datastores that are almost
  full; `datastores.list` lists the datastores with their space, with `full` (at or above
  `fullPercent`, default 85, or failing), `fullCount`, `ok`, `items` and `text` for If → For each →
  Notify / Tasks; `updates.list` and `updates.open` go through the PBS entry of `VERSION_SOURCES`,
  whose latest version is read from the public Proxmox apt repository (`pbs-no-subscription`) of the
  same major. `backups.check` (ports `passou`/`aguardaBackup`/`falhou`) checks that a CT/VM has a
  backup newer than `maxAgeHours` (default 48): on the PBS, in every datastore and namespace
  (`pbs/helpers/latestPbsBackups.ts`), and on Proxmox, through the scheduled backup jobs that cover
  the machine (`/cluster/backup`, by VMID, "all" minus `exclude`, or pool) and the backups in those
  jobs' storages (`proxmox/helpers/guestBackupJobs.ts`). The machine is the update's (`updateId`,
  e.g. `{{pegar.updateId}}` → the update's or its connected app's `guestVmid`) or a written `vmid`.
  A recent backup passes; no recent backup but a scheduled job covers the machine → `aguardaBackup`
  (the update stays put, with a note); otherwise it fails, and with an update it goes to *Waiting
  for reply* with the reason, like the Checks step (also a Proxmox host update or an app without a
  CT/VM). A PBS token that sees no datastore is called out in the text. `update.fromColumn` skips
  updates already taken by the same run or the runs it restarted from, so one left in its column
  is not taken again until the next run. Whether the PBS is up comes from the `ping` step (server mode). It has a branch in App
  updates and the **Atualizar o PBS** template (`pbs-install`, every 6 hours, 02:00–06:00 window).
- `ping` (`nodes/runPing.ts`, `helpers/pingTargets.ts`, `helpers/pingTitle.ts`, no AI): tests one
  address, a list of addresses (one per line, `https://…` or `host:port`, templates allowed) or the
  connected apps running on a server (`server` mode: all, or the chosen `accountIds`), or the chosen
  connected apps wherever they run (`apps` mode: `accountIds`, or, when empty, every active app of the
  `providers` — e.g. `['ZIGBEE_DONGLE']` —, including house devices without a server; each target
  carries the app id so its service monitor follows it) (over HTTP at the address the
  service monitor uses, or over TCP at the host and port of apps that do not speak HTTP, such as a
  database connected as `postgres://host:port/db`, `helpers/tcpTarget.ts`), with `attempts` (2) and `retrySeconds` (10) before calling one down. For
  each one that is down it can open a `SERVICE_DOWN` notification (`notify`) and a task in Tasks
  (`todo`), in the `todoList` ("Servidores") and in the `todoParent` sub-list ("Serviços em baixo"), both created
  when missing (`TodoService.ensureList` / `ensureSubList`). The title takes
  `{serviço}`, `{servidor}`, `{url}`, `{erro}` and `{vmid}` (default "{serviço} em baixo · {servidor}").
  Every target's last result (with its host) is kept in `PingResult` (`savePingResults`; targets
  that left the step are removed).
  The notification and the task share the subject `ping:<workflow>:<node>:<app or address>`. A
  service counts as already down while it has an open notification or task: from this workflow
  (any step: `ping:<workflow>:…` or `workflow:<workflow>:<node>:<key>` from Notify / Tasks, matched
  by key, name or address) or another workflow's `SERVICE_DOWN` for the same app. Only when no
  step creates them does the previous run count. With `onlyNew` (default) it creates only what is
  missing; each item says `notificationOpen` and `taskOpen`. Each tested app's result is also saved
  on its service monitor (`status`, `lastCheckedAt`, latency, error), which has no scheduler of its own
  and never notifies: outage notifications and tasks come only from workflows. With *Close when it is
  back* (`closeBack`, on by default, `helpers/closeBack.ts`), a service that answers again gets its
  open outage notifications resolved (this workflow's, by key, and `SERVICE_DOWN` ones for the same
  app), this workflow's Tasks items marked done with the time it came back, and the board tasks this
  workflow's Board steps created with the outage title moved to the project's done column, only while
  they are still in the column they were put in. Outputs `total`, `downCount`, `newCount`, `backCount`, `down`,
  `newDown`, `back` (up again), `ok` and `text`; each item carries `key`, `name`, `url`, `server`,
  `vmid`, `accountId`, `error` and `title`. For a more modular flow, turn `notify` and `todo` off
  and chain If (`{{ping.newCount}}` > 0) → For each (`{{ping.newDown}}`) → Notify and Tasks.
- `update` (`nodes/runUpdate.ts`, `app-update/update-workflow.service.ts`): the phases of an
  update (`update.next` → ports estudar · decidir · validar · nada; `update.fromColumn` → the first
  update task of a chosen column, ports encontrou · nada; `update.hasMore` → whether
  `update.fromColumn` would still take one, ports sim · nao, read only; `update.study` → feito · cancelada · falhou · maisTarde, the
  study puts the task in Ready to update, Waiting for reply or Check again later itself;
  `update.study`, `update.ask` and `update.install` wait, polling every minute, and follow the outcome;
  `update.checks` runs the fixed checks and waits for the install window, or with `outsideWindow: 'stop'` leaves at once through an extra `foraDaJanela` port, leaving the update untouched; `update.checks` and `update.install` take `onProblem: 'fail'` (*If the update fails: Failed*), which puts the update in Failed with the reason instead of asking). Templates
  **Atualizar o Proxmox** (`proxmox-install`: every 6 hours check the host updates → open the
  new ones for study → take the next one through study, decision, checks and install; brings the
  "Proxmox – atualizar pelo workflow" rules linked to the servers), **Atualizar uma app** (`app-install`), **Atualizar o Home Assistant** (`ha-install`: Core,
  Supervisor and OS), **Atualizar as apps do Home Assistant** (`ha-apps-install`: add-ons),
  **Atualizar o Nextcloud** (`nextcloud-install`) and **Atualizar as apps do Nextcloud**
  (`nextcloud-apps-install`) **Atualizar o Forgejo** (`forgejo-install`) and **Atualizar o Dispatcharr** (`dispatcharr-install`) and **Atualizar o GamesTracker** (`gametracker-install`) and **Atualizar o Immich** (`immich-install`) and **Atualizar o ClickHouse** (`clickhouse-install`) **Atualizar o Nginx Proxy Manager** (`nginx-install`) **Atualizar o Coolify** (`coolify-install`) **Atualizar o PBS** (`pbs-install`); the HA, Nextcloud, Forgejo, Dispatcharr, GamesTracker, Immich and ClickHouse ones start with their app step checking and
  opening the new versions. See
  [App updates](06-app-updates.md#updates-driven-by-a-workflow).
- `notify` takes an optional `dedupeKey` (e.g. `{{cada.item.serverId}}-{{cada.item.vmid}}`):
  the same key updates the same notification instead of opening one per run. `kind` is `notice`
  (default, `AGENT_NOTICE`) or `serviceDown` (`SERVICE_DOWN`).
- `todo` picks a list (`listId`) or names one (`listMode: name`, `listName`, created when
  missing), with an optional `parent` sub-list (a real sub-list of that list, created when missing) and an
  optional `dedupeKey`: the same key updates the same task (`TodoService.openSubject`, subject
  `workflow:<workflow>:<node>:<key>`) and reopens it if it was done.
- `notify`, `todo` and `board` (create) take `skipIfExists`: when an open notification, an open
  task or an open board task of the project (not in a done or cancelled column) already has the same
  title (case-insensitive), the step creates nothing and outputs `skipped: true` with the existing id.
- `ai`: a quick model call without tools (`AssistantService.runWorkflowText`) — `text`,
  `classify` (one port per category plus `outro`; each category keeps a fixed `port`, so
  renaming it keeps its edges — `entriesOf`) or `extract` (JSON fields).
- `agent`: always a team agent with its tools (`runWorkflowAgent`). The AI and agent steps check
  the automatic budget first and send earlier step outputs and filled-in tokens inside the
  external-data marker (`agent/helpers/externalData.ts`).
- `board`: optional `assignee` (agent key or `user`). `chat`: `conversation` `new` or `same`
  (reuses the conversation named after the workflow and node).
- `forEach` (`nodes/runFlow.ts`): for each item of a list (max 100) creates a queued child run
  (trigger `forEach`, `parentRunId`, `seed` with the outputs so far without the list plus
  `{item, index, count}`) that runs the nodes on the `item` port, `concurrency` (1–10, default 2)
  at a time. The parent waits (status `WAITING` with no `waitUntil`, the step `WAITING`) and,
  when every round has finished, the `out` port continues with
  `{ results: [last output of each round], failed, count }`. A node cannot be reachable from both
  `item` and `out`, and a For each inside another is refused (`parseGraph`). Rounds are hidden
  from run lists and `lastRun` / `openRuns`; the parent's run detail lists them (`children`).
- `subworkflow` (`nodes/runSubworkflow.ts`): runs another workflow of the user with
  `{ workflowId, input, wait }` (trigger `subworkflow`, `triggerData.callChain`); never itself or
  one already in the chain, at most 3 levels. With `wait` (default) the step waits and outputs
  what the other run's last step gave (`result` and the fields); a failed call fails the step.
- `set`: `{ fields: [{ name, value }] }`, each value rendered (a value that is a single token
  keeps its raw value — `helpers/renderValue.ts`). `merge`: mode `all` (waits for every branch
  that can still arrive) or `first`; outputs the parents' fields merged plus `inputs` by id.
- `filter`: keeps the list items whose field matches (ports `out` / `vazio`). `switch`: the first
  case that matches (`cases` with fixed ports, plus `outro`). `stop`: ends the run, done or
  failed, with a message; `restart` ("Restart the workflow") ends it done and queues an identical
  run from the start (trigger `restart`, `triggerData.restarts` counts them; at `maxRestarts`,
  default 50, it just stops; skipped when one of its runs is already queued or the workflow has
  been turned off; not inside a For each or a called workflow). With `update.hasMore` it repeats a workflow until a column is empty
  without cycles in the graph. `if` `empty` means empty text, `[]` or `{}` (`0` is a value).
  `if` / `filter` compare numbers written either way (`1.234,56`, `1,234.56`; a single comma is
  decimal, `helpers/parseLooseNumber.ts`) and dates (ISO, `dd/MM/yyyy [HH:mm]` in Lisbon time,
  email dates) by value; `contains` an empty text is false.

Each workflow has `settings` (`maxSendsPerDay`, `maxTokensPerDay` — a daily AI token cap: once
the workflow's runs have spent it today, Lisbon day, AI and agent steps fail without retrying,
`helpers/tokensToday.ts` —, `quietFrom` / `quietTo` in Lisbon time, `retentionDays`, `onError`); a save merges the settings sent with the current ones (`null`
clears a field, `helpers/cleanSettings.ts`). A run keeps a snapshot of the workflow's prompt,
default agent and documents. **Retry** starts a new run from the failed node with the earlier
outputs (also the error-handled ones) as `seed` and the other branches that were still pending;
a run stopped by a failed `stop` has no failed step and says so (`helpers/retryPlan.ts`). The
same plan is used when a **Run workflow** node retries after the called run failed: the retry
continues that run from its failed step (waiting `retryMinutes`), so the steps it already did
are not repeated. **Rerun** starts again from the
trigger with the same trigger data. Neither runs on a For each round. **Duplicate** copies a
workflow, turned off. Every save that changes the nodes, edges, settings, prompt, default agent
or documents keeps a `WorkflowVersion` (the last 30; the prompt, agent and documents go in the
version's `settings.definition` and come back on restore, minus documents that no longer exist; `GET /workflows/:id/versions`,
`POST /workflows/:id/versions/:versionId/restore`). `POST /workflows/import` validates an
exported JSON with `parseGraph` and creates it turned off (no project, documents or error
workflow); `GET /workflows/templates` and `POST /workflows/templates/:key` create a workflow,
turned off, from one of the starter templates (`workflow.templates.ts`). `graphWarnings` lists a
For each with no `item` edge and `{{node.field}}` tokens of nodes that are not upstream, and
`WorkflowService.warnings` adds a scheduled, interval or Gmail trigger that is on but has no
next run (shown to Jarvis after create / update). In the editor a step that points to an
account, server, list, project, column, document or workflow that no longer exists shows a
"lost link" warning. The Agenda (`GET /workflows/agenda`) also lists the upcoming cron
jobs (`CronJobService.upcoming`).

**Test step** (`workflow-test.controller.ts`): `WorkflowEngine.samples` returns each node's
latest output (top-level runs, plus the latest For each round for the nodes inside it) and
`testNode` runs one node against the editor's graph, saving nothing. With `dryRun` (the default) a
node that writes does not run: it returns its config with the tokens filled in
(`helpers/dryRunResult.ts`). Run for real, a Gmail send counts toward the workflow's daily
limit and a **Run workflow** node really starts the called workflow (trigger `subworkflow`,
without waiting; its `runId` comes back). A For each test returns `item: items[0], index: 0`; a
stop returns port `stop`. **Simulate all** (`POST /workflows/:id/simulate`, Jarvis `workflow_test`) runs the
whole graph the same way, saving nothing: write nodes (including agents and `subworkflow`) dry-run,
AI nodes really run, a Wait does not wait and a For each runs its round only with the first item.

## External app clients

Shared helpers for the `fetch`-based app clients live in `src/integrations/app-fetch.ts`:
`describeFetchError` turns undici's bare "fetch failed" into the real cause (self-signed
certificate, closed port, unknown host, timeout), `parseAppJson`/`looksLikeHtml` reject a 2xx
HTML page (an SSO login or proxy in front) instead of treating it as data, and
`isVersionString` keeps anything that is not a version out of the update checks. The
`fetch` clients do not accept self-signed certificates: use the LAN `http://` address, a valid
certificate, or add your CA with `NODE_EXTRA_CA_CERTS` in the backend's service environment.
Release lookups are cached for an hour and failures for 15 minutes; an optional
`GITHUB_TOKEN` raises GitHub's limit from 60 to 5000 requests per hour.

## Bootstrap notes

- No global route prefix; nginx owns `/api` in production.
- `requestRateLimit()` (`utils/rateLimit`) runs first, before the body is read: fixed
  one-minute windows per client IP, in memory (1200 requests, 20 on login and register,
  `/internal/` skipped), 429 with `Retry-After` above that.
- CORS uses `FRONTEND_URL` with `credentials: true` — without it the session cookie and SSE
  fail.
- `enableShutdownHooks()` so systemd's SIGTERM closes database connections cleanly.
- The compiled entry point is `dist/src/main.js` (not `dist/main.js`), because
  `prisma.config.ts` at the package root shifts the TypeScript output root.

## Adding a module

1. Create `src/<domain>/` with the layout above.
2. Repository interface, then its Prisma implementation.
3. One helper per operation, taking repositories as arguments.
4. A service that only delegates and a controller that only routes.
5. Register the module in `app.module.ts`; export the repository if another module needs it.
6. Add the routes to `apps/frontend/src/Service/endPoints.ts` and to [the API docs](../api.md).
