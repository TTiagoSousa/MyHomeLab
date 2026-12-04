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
│   ├── workflow/            workflows: node graph, durable engine, 5 s runner, node runners
│   ├── docs/                documents, proposals, conflict checker
│   ├── app-update/          app / host updates: records, attempts, runner
│   ├── server-connection/   Proxmox servers, SSH commands
│   ├── service-monitor/     HTTP/TCP monitors
│   ├── disk-health/         SMART and ZFS readings
│   ├── backup/              backup destinations and jobs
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
  react, include a `code` (e.g. `AI_KEY_MISSING`, `SERVER_UNREACHABLE`).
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

The `finally` matters: a failing account must not retry in a tight loop. Filter by provider
before the loop. Schedulers assume a single backend instance (no distributed lock).

Exception: the Gmail rules run as the `gmail.rules_run` cron job (the cron job runner never runs
the same job twice at once), and `runEmailRules` only records `lastRunAt` after a successful run
(so the page never says "ran 5 min ago" when it failed). A Google account whose access was revoked (`invalid_grant`) is set inactive
with a "reconnect" notification, so it leaves the loop instead of failing forever. Every
request to Google has a 30 s timeout.

**Workflows** are a separate mechanism (the cron jobs above are untouched). `WorkflowRunner`
(`workflow/engine/workflow.runner.ts`) is an `@Interval('Workflows', 5000)` that launches due
schedule, interval and Gmail triggers (skipping interval and Gmail ones inside the workflow's
quiet hours, `helpers/inQuietHours.ts`; the Gmail poll runs outside the tick so a slow account
does not hold the others), wakes runs whose **Wait** has ended, promotes queued runs up to each
workflow's `maxParallel` (runs in a Wait do not take a slot) and hands running ones to
`WorkflowEngine`. Once an hour it deletes finished runs older than `settings.retentionDays`
(default 30). A run carries a snapshot
of the graph and its pending node queue; the engine runs node by node and saves every step
(`WorkflowRunStep`), so a restart resumes where it stopped (`recoverInterrupted` on boot: a
read-only node runs again, a node that writes is marked interrupted and the run fails, so an
email is never sent twice). A node can retry (`config.retries` / `retryMinutes`), has a time
limit (`config.timeoutMinutes`, default 15 min for agents and 5 for the rest) and an `erro`
port whose output keeps the error; an unhandled failure fails the run and sends a
`workflow-failed:<id>` notification. A node with several parents waits until no pending branch
can still reach it (`helpers/nextRunnable.ts`); graphs with cycles are refused
(`helpers/parseGraph.ts`). Step outputs are capped at 200 000 characters
(`helpers/capOutput.ts`). Cancelling is final: the engine only writes to runs still running.
Node types (`workflow.types.ts`): `trigger`, `gmail`, `ai`, `agent`, `if`, `wait`, `notify`,
`chat`, `todo`, `board`, `forEach`, `filter`, `switch`, `stop`. Text fields take
`{{node.field}}` tokens (`helpers/renderTemplate.ts`).

- `trigger`: mode `manual`, `interval` (every `everyMinutes`, 5–1440; `workflowNextRun` adds it to the last time), `schedule` or `gmail` ("New email", `engine/pollGmailTrigger.ts`:
  checks the search every `pollMinutes` through `nextRunAt`; the first look only marks the
  existing emails, then at most 10 new ones per round, one run per email with
  `triggerData.email`, or one run with all of them when `batch` is on, up to 50). It skips the
  account's own emails unless `skipOwn` is `false`. The seen ids live in `Workflow.triggerState`,
  saved after the runs are created and cleared when the trigger config changes or the workflow
  is turned on again. A failed poll opens a `workflow-trigger:<id>` notification.
- `gmail`: one node with `config.operation`, as in n8n (`GMAIL_OPERATIONS`: read many / one,
  send, reply, add / remove label, mark read / unread, star, archive, trash, create draft, list /
  create labels, run the rules) — `nodes/runGmail.ts`. `nodes/gmailAccess.ts` resolves the
  accounts (only the user's own Gmail accounts), caches tokens and parses the target emails
  (`{{x.email}}`, `{{x.emails}}` or ids). Sends, replies and drafts count towards
  `settings.maxSendsPerDay` (default 30 in 24 h).
- `ai`: a quick model call without tools (`AssistantService.runWorkflowText`) — `text`,
  `classify` (one port per category plus `outro`; each category keeps a fixed `port`, so
  renaming it keeps its edges — `entriesOf`) or
  `extract` (JSON fields).
- `agent`: always a team agent with its tools (`runWorkflowAgent`).
- `board`: optional `assignee` (agent key or `user`). `chat`: `conversation` `new` or `same`
  (reuses the conversation named after the workflow and node).
- `forEach` (`nodes/runFlow.ts`): for each item of a list (max 100) starts a child run
  (`parentRunId`, `seed` with the outputs so far plus `{item, index}`) that runs the nodes on
  the `item` port; `out` goes on at once.
- `filter`: keeps the list items whose field matches (ports `out` / `vazio`). `switch`: the first
  case that matches (`cases` with fixed ports, plus `outro`). `stop`: ends the run, done or
  failed, with a message.

Each workflow has `settings` (`maxSendsPerDay`, `quietFrom` / `quietTo` in Lisbon time,
`retentionDays`). A run keeps a snapshot of the workflow's prompt, default agent and documents.
**Retry** starts a new run from the failed node with the earlier outputs as `seed`; **rerun**
starts again from the trigger with the same trigger data. **Duplicate** copies a workflow,
turned off.

**Test step** (`workflow-test.controller.ts`): `WorkflowEngine.samples` returns each node's
latest output and `testNode` runs one node against the editor's graph, saving nothing. With
`dryRun` (the default) a node that writes does not run: it returns its config with the tokens
filled in (`helpers/dryRunResult.ts`).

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
