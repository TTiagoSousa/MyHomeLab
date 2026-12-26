# Database

PostgreSQL, accessed through **Prisma 7**. The schema is the single source of truth:
`apps/backend/prisma/schema.prisma`. The generated client goes to
`apps/backend/src/generated/prisma/` (do not edit).

## Main areas of the schema

| Area | Models (examples) |
|---|---|
| Users and catalogue | `User`, `Category`, `Service` |
| Connected apps and email | `ConnectedAccount`, `AppMcpConnection` (an app's official MCP connection, one per account: encrypted refresh token, scopes, tool count, last check and error, the servers that failed it; Gmail or Google Drive, whose consent also covers Sheets and Docs), `EmailRule`, `EmailRuleProposal` |
| Assistant | `Agent`, `AgentLog` (one line per request, start, action and end; the end lines, `DONE` and `FAILED`, carry `tokensIn`, `tokensOut` and the estimated `costEur` of the run — migration `20261215141000_network_agent_followup`, which also fixes the network agent's data), `Conversation`, `ChatMessage`, `AiCredential`, `AiUsage`, `AssistantPermissionSetting`, `AgentAppAccess` (per-app access by agent key; deleted with the agent) |
| Documents | `Doc` (`kind`: `RULES` or `LOG`; `sectionId` and `parentId` place it in the tree, `position` orders siblings), `DocSection` (the user's folders, nested by `parentId` with no depth limit), `DocLink`, `DocVersion`, `DocProposal` |
| Updates | `AppUpdate`, `UpdateAttempt`, `UpdateAttemptCheck`, `UpdateWorkflowSetting` |
| Board and triggers | `Project`, `BoardState`, `BoardModule`, `BoardCycle`, `BoardTask` (+ comments, links, relations, attachments, activity), `AgentSchedule`, `AgentScheduleRun` |
| Workflows | `Workflow` (nodes and edges as JSON, `enabled`, `maxParallel`, `nextRunAt` of the schedule or Gmail trigger, `triggerState` with the email ids the "New email" trigger has seen, `settings`, optional `projectId`), `WorkflowRun` (graph snapshot, `pending` node queue, `seed` outputs and `parentRunId` for retries and For each runs, `waitUntil`, status `WorkflowRunStatus`), `WorkflowRunStep` (one per node run: port, output, summary, attempt; `WorkflowStepStatus`) — migrations `20261215140600_workflows`, `20261215140700_workflow_tools` , `20261215140800_workflow_trigger_state` and `20261215140900_workflow_settings_seed` |
| Personal tasks | `TodoList`, `Todo`, `TodoSyncSetting`, `TodoSyncGroup`, `TodoSyncLink`, `TodoSyncItem` |
| Infrastructure | `House` (a place; `ServerConnection.houseId` and `ConnectedAccount.houseId`, set to null when it is deleted), `HouseRoom` (a room of a house, deleted with it; `ServerConnection.roomId` and `ConnectedAccount.roomId`, set to null when the room is deleted), `StructureDiagram` (one per house, deleted with it: the structure diagram's `nodes` and `edges` as JSON, `generatedAt`), `PingResult` (the last result of each target of a workflow's Ping step, unique per workflow, node and key, deleted with the workflow; the structure diagram reads its state from here), `ServerConnection`, `ServerCommand`, `ServiceMonitor`, `DiskReading`, `Notification` |
| Health | sleep, heart, steps, workouts, labs, medication, nutrition, body, wellbeing, medical records… |
| App shortcuts | `QuickShortcut` (the Android app's quick-log shortcuts: `kind` `QuickShortcutKind` INTAKE · WATER · WEIGHT · MOOD, optional `label`, `icon`, `config` JSON, `position`) — migration `20261226014045_quick_shortcuts` |

Almost every row has a `userId`: data is per user. Secrets (tokens, passwords) are stored
encrypted with `TOKEN_ENCRYPTION_KEY` and only decrypted inside repositories.

## Changing the schema

1. Edit `apps/backend/prisma/schema.prisma`.
2. Create a migration, from `apps/backend`:

   ```bash
   npx prisma migrate dev --name <short_name>
   ```

3. Regenerate the client (the build also does this):

   ```bash
   npx prisma generate
   ```

4. Commit the schema and the new folder under `prisma/migrations/` together.

### Against a shared development database

`migrate dev` may ask to reset the database when it detects drift. On a database you share
or care about, generate the SQL instead, review it, and apply it with `migrate deploy`. The helper
script does the diff and names the folder for you:

```bash
npm run migration:new -w @myhomelab/backend -- <short_name>
# review prisma/migrations/<prefix>_<short_name>/migration.sql, then
cd apps/backend && npx prisma migrate deploy
```

Prisma applies migrations in folder-name order, and some existing folders carry dates
ahead of the calendar. A new folder must always sort **after the last one**: the script
uses the current time, or one minute after the last migration when that is later. Never
rename a folder that has already been applied anywhere.

By hand:

```bash
cd apps/backend
npx prisma migrate diff \
  --from-config-datasource \
  --to-schema prisma/schema.prisma \
  --script > migration.sql
# review migration.sql, then place it in prisma/migrations/<timestamp>_<name>/migration.sql
npx prisma migrate deploy
```

## In production

`npx prisma migrate deploy` runs on every install and update, before the backend restarts.
The updater dumps the database first and restores it if a later step fails. Migrations are
forward-only: the app never offers to downgrade.

Guidelines for migrations:

- Make data migrations idempotent where possible (they may run on databases in different
  states).
- When removing a feature, drop its tables and enum values in a migration of its own with a
  clear name.
- Seed data the app needs (for example the root agent or the updates project) is created by
  the code on first use, not by migrations.
