# Agents and tools

Jarvis is not a single prompt: it is a **team of agents per user**, stored in the database
and run by one generic executor. This guide explains how a request flows and how to add
abilities.

## Where things live

| Path | What |
|---|---|
| `apps/backend/src/agent/` | Agent CRUD, templates (`agent-templates.ts`), tool catalogue (`tool-catalog.ts`), prompt composition, permissions and per-app access |
| `apps/backend/src/assistant/assistant.service.ts` | Entry point for a chat turn, triggers, installs and verifications |
| `apps/backend/src/assistant/agents/team-agent.ts` | `runTeamAgent` — the generic executor |
| `apps/backend/src/assistant/agents/agent-context.ts` | `AgentContext` — everything a tool can use for this turn |
| `apps/backend/src/assistant/agents/prompts/` | Built-in instructions for the template agents |
| `apps/backend/src/assistant/toolsets/` | Tool definitions grouped by toolset, and `toolbox.ts` |
| `apps/backend/src/assistant/tools/` | Tool implementations (plain functions) |
| `apps/backend/src/claude-code/` | Claude CLI runner and the local MCP bridge |

## The team

- Each `Agent` row has a key, name, description, `reportsToId`, model (`OPUS` → the main
  model, `SONNET` → the agent model), effort (`LOW` / `MEDIUM` / `HIGH`), instructions
  (`prompt`, `null` = the built-in text), user extras (`extraPrompt`), tools and an active flag.
- The agent with no manager is the **CEO (Jarvis)** — the only one that answers the user.
  It cannot be deleted, deactivated or given a manager.
- A new user gets only Jarvis. Other agents (administrative assistant, infrastructure
  engineer, Proxmox operator, network engineer, smart-home engineer, doctor, health data scientist, personal
  trainer, travel agent…) are templates: ask Jarvis for one and it calls
  `create_agent({ template: 'infra' })` (the list is at the end of `list_available_tools`), or
  send `template` to `POST /agent`. The agent keeps the built-in instructions (`prompt` `null`,
  so it gets later improvements), the template's tools, model and manager and, when free, the
  template's key, which the starter documents link to. The Team page itself only creates
  blank agents for now.
- The **Network Engineer** template (`network`, under the Infrastructure Engineer) owns the
  network: TP-Link routers and extenders, AdGuard (DNS) and Nginx Proxy Manager. The Infrastructure
  Engineer no longer has those tools; it asks the Network Engineer when it is one of its active
  reports (otherwise it says so in its report) and still installs AdGuard and NPM updates.
  Migration `20261215140500_network_agent` adds it to existing teams that have an
  Infrastructure Engineer and moves the tools. The follow-up `20261215141000_network_agent_followup`
  copies the Infrastructure Engineer's per-app access for TP-Link, AdGuard and NPM to it (unless it
  already has some), gives the tools back to the Infrastructure Engineer of a user whose own agent
  already had the key `network`, rewrites older built-in infra descriptions that still mention
  AdGuard, TP-Link, NPM or Plane, moves a Network Engineer whose manager is inactive to the CEO and
  links the "Regras gerais do servidor" and "AdGuard – como se mexe no DNS" documents to it. The
  tool set stays the template's: what the Infrastructure Engineer had before the move cannot be
  known any more, and its template had all of these tools.
- A template's manager must be **active**: `create_agent({ template })` only uses the template's
  manager when that agent is on; otherwise the new agent reports to the CEO. Built-in prompts never
  name their manager — "who you report to" and the `ask_<key>` tools come from the live team.
- **Deleting an agent** (`DELETE /agent/:id`, `delete_agent`) moves its reports to its manager
  and cleans what pointed at its key (`PrismaAgentRepository.delete`): its `AgentAppAccess` rows
  and `DocLink` AGENT links are deleted, its schedules move to its manager **disabled**, workflows
  that used it as the default agent lose it (`agentKey = null`), and it leaves `Project.agentKeys`.
  Agent steps of workflows that pick it are not rewritten; they are listed for the user to fix
  (they fail until another agent is chosen). The approval card and the Team page's delete
  confirmation list all of this first (`GET /agent/:id/references`), and the tool result says
  what changed.

## How a turn runs

```
POST /assistant/chat
  └─ AssistantService.ask(user, message, conversation)
       ├─ load the team, denied permissions, AI client, documents
       └─ runTeamAgent(CEO, messages, context, depth = 0)
            ├─ compose instructions  (built-in/custom prompt + extras + team + documents)
            ├─ build the toolbox     (agent tools, in catalogue order, guarded)
            ├─ add ask_<key> per active subordinate
            └─ run the model; each ask_<key> → runTeamAgent(subordinate, …, depth + 1)
```

- **Delegation is a tool.** `ask_<key>({ request })` runs the subordinate with the full
  request (prefixed with the current date and time) and returns its report. Max depth 5.
  Limits per turn (`assistant/agents/delegationBudget.ts`): at most 12 delegations across the
  whole chain (after that the tool tells the lead to answer with what it has), at most 3
  subagents of the same lead running at once (per lead, so a chain cannot deadlock), shorter
  timeouts deeper down (20, 15, 10, then 6 minutes) and reports capped at 12,000 characters
  (head and tail) before they go back into the lead's context. When the user did not write
  this turn, the delegate is told whether anyone is watching, by source (chat with files only,
  terminal, workflow, or a scheduled run).
- **Cancellation.** Every run gets an `AbortSignal` (`AgentContext.signal` → `runAgent` →
  `runClaudeCode`, which kills the `claude` process). Each `runTeamAgent` derives its own
  signal from its lead's and aborts it when it ends, so subagents still running when the lead
  finishes, fails or times out are killed too. The chat's Stop button calls
  `POST /assistant/conversations/:id/stop`; the reply saved is "⏹️ Parei…" with what the team
  had done. After Stop no tool call starts (the bridge answers "Parado…"), and a
  `server_run_command` already running gets its SSH command killed (`sshExec` takes the signal).
  Deleting a conversation also deletes the Claude Code session transcript
  (`<CLAUDE_CONFIG_DIR or ~/.claude>/projects/<session dir>/<sessionId>.jsonl`). Reloading the
  page mid-turn follows the running turn (live steps, Stop) until it ends.
- **Messages during a turn.** A text message sent while the team works joins the running turn
  (`ChatTurn.inbox`) instead of being refused: it is saved at once and each agent of the turn
  reads it once, appended to its next tool result (`agents/turnMessages.ts`). Jarvis takes it
  into account and answers it in the final reply; a subagent adapts its work. Messages Jarvis
  never got to read get an extra round in the same turn (up to 3), and the reply carries
  `more: true` so the page reloads the conversation. A bare "stop"/"para" presses Stop. The
  page shows "Received" or "Read by …" under each one; files still wait for the turn to end.
  The same text sent again within 2 minutes counts once. Turns live in memory: on startup, a
  recent conversation whose last message is the user's gets a "⏹️ restarted mid-reply" note.
  For Jarvis itself the message goes straight into Claude Code: the top-level run uses
  `--input-format stream-json` with stdin kept open (`claude-code/liveInput.ts`), so Claude Code
  reads it between two steps of the same reply, as in the terminal; its echo marks it read.
- **The chat works like an open Claude Code.** Jarvis's chat runs keep a Claude Code session per
  conversation (`assistant/chatSessions.ts`; the conversation's folder under `CHAT_SESSIONS_DIR` is
  the working directory): the first message starts it with the history as text, later ones use
  `--resume` and send only the new request, so Jarvis remembers what it read and ran. A lost
  session starts again from the history once. After 30 turns (`SESSION_MAX_TURNS`,
  `assistant/helpers/sessionToContinue.ts`; `turns` in `session.json`) the next message starts a
  new session from the bounded history and the old transcript is deleted, so long conversations
  do not get slower and more expensive with every turn. The steps (text, each tool call with its input and
  result) stream live (`--include-partial-messages`, `assistant/liveTranscript.ts`), the page polls
  them every second (`GET …/turn?since=<rev>`) and they are saved with the reply
  (`ChatMessage.steps`); secret-looking values are redacted from the steps
  (`redactSecrets`), and a tool called with `reveal: true` shows the value live but is not saved. In the chat Jarvis also has the infrastructure and network agents' tools
  and rules itself instead of delegating to them; each tool keeps its owner's app access.
- **The engine** follows the user's mode (`AiCredentialService.getClient(userId)`,
  `AiRouting.mode`). On the Claude API, `runAgent` hands the run to `assistant/apiAgent.ts`: the
  same prompt and tools, its own tool loop (streamed, prompt caching, adaptive thinking), with
  the full history instead of the Claude Code session and the MyHomeLab proxy tools instead of
  the direct MCPs. In Mixed mode an agent with direct MCPs also gets `claude_code_handoff`
  (`assistant/agents/mixedHandoff.ts`): calling it ends the API run and the same request runs
  again on Claude Code (`AiClient.handoff`) with the MCPs. The chat shows the engine, the MCP
  and the app API in use (`AgentActivity.engine`, `mcp`, `api`). On Claude Code it is the Claude
  CLI (`claude -p`), run with a clean configuration: no user
  settings, plugins or built-in tools. The agent's tools are exposed through a local MCP
  bridge (`/internal/mcp/:id`, loopback only, per-run token). Tool errors return to the
  model as errors instead of failing the request. Top-level runs wait for a turn in
  `claude-code/claudeCodeQueue.ts` (`inTurn`, per user, `AiRouting.maxClaudeCodeRuns`);
  subagents run inside their lead's turn. Chat has priority: it is queued ahead of waiting
  background work (scheduled runs, studies, installs, workflows), and with a limit of 2 or more
  one slot is kept for chat (background work uses at most `max - 1`). A chat message waits at
  most 90 s and then answers "⏳ Estou ocupado com … — tenta daqui a pouco". The queue position
  and what is running are in `turnState`, and the chat page polls
  `GET /assistant/conversations/:id/turn` to show "queued" or "working: agent → action".
  Memory learning does not take a turn (see below).
- **One-shot calls** (`ai.messages.create`, `ai-credential/ai-client.ts`) take only what
  `claude -p` honours: model, system, messages, effort and `structured` (`{ name, schema }`,
  passed as `--json-schema`). There is no `max_tokens`, `tools` or `tool_choice`. When
  `structured` is asked and nothing structured comes back the call throws
  (`StructuredOutputMissingError`); callers such as the email rule proposals surface that error
  instead of returning an empty list.
- **Tool results** going back through the bridge are capped at 20,000 characters
  (`claude-code/clipToolResult.ts`); the cut note tells the model how to ask for the rest when
  the tool pages (`offset`, `fromRow`, `cursor`, `page`). `chat_file_ask` runs on the agents'
  model (Sonnet), not Opus, and a pure acknowledgement in chat ("ok", "obrigado", 👍) runs the
  lead on the agents' model at low effort.
- **Direct MCP servers** (TREK, openGym, Google, Google Cloud, Stirling, Gitea Mirror, Coolify, NetBird): the tokens and
  tool lists fetched before each run are cached for 5 minutes per user, agent, tool set and
  "the user is speaking" (`assistant/agents/directCache.ts`); failures and "not connected" are
  not cached.
- **Usage** (input, output, cache read/write tokens) is recorded per day, agent, model and
  source (`chat`, `schedule`, `study`, `install`, `verify`, `check`).
- **Docs used**: the documents listed in the request to read before acting, and any read with
  `docs_read`, are saved on the reply and shown under it.

### Prompt caching rule

The system prompt and tool list are a cached prefix. **Never put anything that changes
between turns (dates, ids, counters) into the instructions or the tool list** — it silently
destroys the cache. Variable state goes into the messages. This is also why tools are
always returned in catalogue order and why permissions are enforced in the handler, not by
removing tools.

The document index is not in the system prompt: it changes whenever a document changes, so it
travels as a `system`-role message after the request, like the per-turn notice (memory,
pending proposals, cards, waiting updates), which Claude Code renders as "[Nota do sistema]".
The notes about directly connected MCP servers (TREK, openGym, Stirling-PDF, Gitea Mirror, Coolify, NetBird,
Google, custom MCP servers) follow the same rule: they depend on what is connected right now, so
they go in a `system`-role message after the index instead of the system prompt.

The index (`DocsService.agentContext(userId, agentKey?)`) lists up to 250 documents (no logs):
first the ones linked to the agent, then the most recently updated, and a last line says how many
were left out (to be found with `docs_search`). The documents a request forces the agent to read
before changing anything (`docsFor`) are capped at 8, ranked by how sure the match is: linked to
the running trigger (`SCHEDULE` link; a trigger spawned by a "when a task enters" one uses its
source's documents too), linked to the agent, linked to one of its projects, the request names what the document is linked to (an
app, server or machine), and last a tag match (`docs/helpers/rankDocs.ts`).

### Chat history and concurrency

- **History window**: between 20 and 29 earlier messages, starting at a multiple of 10
  (`windowStart`), so the beginning of the prompt stays the same for several turns.
  `boundHistory` (`assistant/helpers/boundHistory.ts`) drops stored failure replies ("⚠️ Não
  consegui responder…", "⏹️", "⏳"), trims each message to 4,000 characters (head and tail) and
  keeps the newest messages within 40,000 characters, with a note saying how many older ones
  were left out.
- **One turn per conversation** (`assistant/chatTurns.ts`): a second message while one is
  running gets a 409 (`CHAT_BUSY`). Each send carries a `requestId` (UUID from the browser); the
  same id within 10 minutes returns the first reply instead of running again.
- **New conversations** are created first (`POST /assistant/conversations` with the first
  message as the title) and the message is then sent with the id, so the page always knows which
  conversation to poll if the connection drops.
- **Fallback**: a message with no conversation id (the Android app) goes to the latest
  conversation that is not tied to a board task.
- After the question is saved, everything (task context, files, team, permissions, notices, the
  run) is inside one `try`: any failure stores a "⚠️" reply, so a question is never left
  unanswered.
- **Resuming Claude Code sessions** (`claude -p --resume`) was considered and not adopted:
  each run uses a fresh temp directory and a per-run bridge URL and token, the system prompt and
  tool list change with the team and documents, and a resumed transcript would keep tool results
  (personal data) on disk and diverge from the stored history (approvals, files, edits).

### Instructions compose, never replace

`composeAgentPrompt` builds: the agent's instructions → the user's extra instructions
("follow them unless they contradict the rules above") → **YOUR TEAM** (subordinates) →
**WHO YOU REPORT TO** → the user's documents (the index only; the agent reads what it
needs with `docs_read`). An agent can change another agent's extra instructions only
through a two-turn proposal: propose in one turn, apply after the user says yes in the next — enforced in code by comparing turn ids.

## Tools and toolsets

A tool is an object with a name, description, JSON input schema and a handler:

```ts
export function buildTodoTools(context: AgentContext): AgentTool[] {
  return [
    {
      name: 'todo_lists',
      description: 'The user\'s task lists, with how many open tasks each has.',
      inputSchema: { type: 'object', properties: {} },
      handler: () => todoLists(context),
    },
    // …
  ];
}
```

Toolsets: `email`, `server`, `serverControl`, `serverShell`, `health`, `forgejo`,
`homeAssistant`, `adguard`, `nextcloud`, `docs`, `updates`, `schedules`, `board`, `todos`,
`team`, `workflows` (plus `trek`, `opengym`, `gametracker`, `immich`, `paperless`, `solidtime`, `stirling`, `chatFiles` and others). `buildToolbox(names, context)` builds only the
toolsets an agent uses.

**Google Drive** (`drive`, Jarvis and the Archivist): search and read all of Drive, run exact
maths on Google Sheets (`drive_sheet_query`), compare versions to see which cells changed
(`drive_history`), and change cells, append rows, format sheets (`drive_sheet_format`: Sheets
tables with every column named, header, column types, dropdowns, conditional colours, a width per
column — a good one from the name, type and options with `autoResize`, or an exact one — and the
rules carried down to 200 empty rows ready to fill) and create files **only in folders or files linked
to a project** (`DriveLink`, checked in code by walking the parents). New folders can be created
anywhere (`drive_create_folder`, optionally linked to a project on creation), since a new folder
touches nothing that already exists; moving or linking existing files stays with the user, who links
them in the project settings (Projects → project settings → Google Drive, a folder browser per
account). Jarvis
can also create a project on the board (`board_project_create`). What to do with each sheet
(which columns, how to match an existing row, what to update or add) lives in the project
documents, not in code. Downloads and exports are held in memory, so files over 20 MB are refused.

Dates shown by the app tools are in Lisbon time (`lisbonStamp` in `utils/lisbonTime.ts`); an API
timestamp without a zone is read as UTC, and a time the agent writes without a zone (e.g. a
Dispatcharr recording at "2026-08-01 21:00") is Lisbon time (`parseLisbonDate`).

**Chat files** (`chatFiles`, every agent): files sent in the chat are stored with the
conversation (`ChatFile`). In the message itself the PDF goes whole as a `document` block (text
plus page images) and images as `image` blocks; Word becomes Markdown (headings, lists, tables)
and spreadsheets (`.xlsx`, CSV) become tables with a profile of every column and the Excel row
numbers. `chat_file_query` does filters, sums, counts, group-bys and duplicates in code so the
numbers are exact; `chat_file_read` pages through rows or text; `chat_file_ask` sends a file whole
to the model with a question (PDFs and images, files from earlier messages, delegated work).
A screenshot or photo of a scale or of body measurements (from the website or the Android app)
is read by Jarvis, who lists the values and asks before saving; with the yes, the health data
scientist logs it with `health_log` — `kind: weight` takes the weight and the whole body
composition in one weigh-in (fat, muscle, bone, water, protein, visceral fat, BMR, BMI…), and
`kind: body` adds tape measurements (waist, chest, arm, thigh, hips, neck) to that day.

**TREK** reaches the agent through TREK's own MCP server, connected directly (`mcp__trek__*`,
`trekDirect`); when it cannot be attached, the MyHomeLab `trek_*` tools call the same MCP from
the backend.

**MyHomeLab MCP** (Connected apps → MCP tab, with its own search and group filter, `McpServer`, module `mcp-server`): MCP
servers that do not belong to a connected app, reached by address (HTTP) or, for an admin, as a local program
(stdio: `command`, `args` and encrypted `env`, e.g. `npx -y @google-cloud/gcloud-mcp`). A local one runs on the
MyHomeLab server only while an agent uses it: Claude Code starts it from its own config, with the basic system
variables plus its own, never the MyHomeLab `.env`; "Test connection" starts it once to read the tools. On the API
it counts as a direct MCP, so Mixed hands the request to Claude Code. Five come built in, created the first time the list is
opened and given to the agents that have `trek_*` tools: Kiwi.com for flights
(`https://mcp.kiwi.com`, only `search-flight`; `feedback-to-devs` stays off) Trivago for hotels
(`https://mcp.trivago.com/mcp`) and Blue Pillow for any kind of stay with the price on each booking site
(`https://mcp.b2a.bluepillow.com`, the five search tools; `get_anonymous_key` stays off), Direct Hotels for each hotel's own booking site (no prices; `suggest_hotel` stays off) and OKstays for hotels ranked by guest-reported comfort; none needs an account or a key. A built-in
can be self-hosted (`selfHosted`, none today): created turned off, with no address, and given to Jarvis
(`ceo`); its address can be changed, it cannot be turned on without one, and the first time the server answers
only the tools it marks read-only are allowed. Built-ins that were dropped (`REMOVED_BUILTIN_MCPS`: the old
Nextcloud, Forgejo and Jellyfin ones) are deleted from every user the next time the list is opened. The user can add any other
remote MCP by address, with an optional key (sent as Bearer, stored encrypted; changing the address to another host
without typing the key again drops the stored key, so it never reaches the new host). Each server has the
agents that use it, the allowed tools (read from the server with *Test connection*; only those run,
because Claude Code runs with `--permission-mode dontAsk`) and a note for the agents.
`customMcpDirect` attaches them to the chosen agents (`mcp__<key>__<tool>`); in a trigger, without
the user, only the allowed tools that the server marks read-only. The agent prompt lists them with their notes and tells the agent to check, for every question, which
of them fit and use all that do (comparing two that give the same kind of data, even when the request
names only one), and that they only search: give prices, times and links, never book or pay. The same page lists, read-only, the MCP
servers of the connected apps (TREK, openGym, Coolify, NetBird, Gitea Mirror, Stirling-PDF, Gmail, Drive)
and which agents get them.
While an agent calls a directly attached MCP (these and the app MCPs), its live activity carries the
server name (`mcp`, from `directMcpName`), and the chat shows "MCP <name>" in green above the input
until it moves on to something else.

**openGym** works the same way: with an openGym API token (`ogt_…`, set in
Apps → openGym → MCP) the agent gets openGym's own MCP server directly (`mcp__opengym__*`,
`openGymDirect`) and none of the `opengym_*` tools; without the token or with the MCP down, it
uses the MyHomeLab `opengym_*` tools (the openGym REST API with the pairing
token). The pairing token is not accepted by openGym's `/mcp`.

**Gmail** has two connections per account: the REST API (rules, stats, proposals, sending) and
Google's official remote Gmail MCP, connected separately in Apps → Gmail → account → Account →
Connections with a second OAuth client (see [deployment](../deployment.md)). `googleMcpDirect`
(`assistant/agents/googleMcpDirect.ts`) attaches **one MCP server per Google MCP and per account** to
Claude Code, only for the accounts where the user connected the MCP (the others stay API-only), each
with its own name built from the MCP key and the part of the email before the @ (e.g. `gmail_maria`,
`drive_maria`, `sheets_maria`, `docs_maria`; repeated names get `_2`), so the agent never mixes
accounts: `mcp__<server>__<tool>`, an access token as Bearer (cached in memory until 10 minutes before it expires; if it cannot be obtained, the error is recorded on the account so the page shows it, and a revoked grant marks the servers as failed). Gmail servers are attached when the
agent has any of `search_emails`, `read_email`, `draft_email` or `modify_email`, for every active Gmail
account the agent can reach (app access not `NONE`) with an MCP connection, leaving out the servers
that failed the last check; the prompt lists each account with its server.
**MCP always:** `mcpFirstTools` wraps the MyHomeLab tools that duplicate a connected MCP
(`search_emails`, `read_email`, `draft_email`, `modify_email`, `drive_search`, `drive_read`,
`drive_create`, `drive_sheet_update`, `drive_sheet_append`, `drive_sheet_format`, `drive_sheet_add_tab`):
for an account with that MCP connected (or with no `accountEmail` while some account has it) they refuse
and name the MCP tool to use, and only run when called with `mcpError` (the MCP's error, or why the MCP
can't do it); accounts without the MCP are unaffected. MCP calls show up in the chat's actions as
"no Google Sheets (<email>): <tool>" (`googleMcpAction`). The MyHomeLab email tools stay as a fallback: the prompt says to use the
MCP first and, when Google hides results ("data protection policy" — on `v1self` anything that
would need the user's approval, such as mail from outside senders, is left out) or a call fails,
`search_emails`, `read_email`, `draft_email` and `modify_email`. Sending (`send_email_draft`,
with the user's yes), `trash_email`, `read_email_attachment`, `share_email_attachment` (puts an email's attachments under the chat reply, to open or download), the summaries and the
`*_email_rule` tools are always MyHomeLab's.
With read access to that account, or when the user is not speaking this turn (scheduled runs), only
the read tools are allowed (`search_threads`, `get_message`, `get_thread`, `get_draft`,
`list_drafts`, `list_labels`, `list_filters`). Accounts without the MCP, or whose token refresh
fails, are only reachable through the API tools, which pick the account. The URL is `https://gmailmcp.googleapis.com/mcp/v1self`, the
endpoint for clients without form elicitation: it leaves out the tools that always need the
user's approval in Google's UI (sending, replying, forwarding, sensitive labels), which an agent
running headless could not answer. The per-app settings (scopes and servers, each with its URL,
scope and read tools) live in `GOOGLE_MCP_APPS` (`connected-account/google/googleMcp.client.ts`).

**Google Drive** works the same way, but one "Connect MCP" on each account's page (Apps → Google
Drive → account → Account → Connections) connects **three** official Google MCP servers with one
consent: Drive (`https://drivemcp.googleapis.com/mcp/v1self`), Sheets
(`https://sheetsmcp.googleapis.com/mcp/v1self`) and Docs (`https://docsmcp.googleapis.com/mcp/v1self`).
A server is only used when its scope is in the saved consent (`grantedServers`): an older Drive-only
consent leaves Sheets and Docs "not connected" until the user presses "Connect again".
`googleMcpDirect` attaches `drive_<account>`, `sheets_<account>` and `docs_<account>` when the agent
has any of `drive_search`, `drive_read`, `drive_create`, `drive_sheet_query`, `drive_sheet_update`,
`drive_sheet_append` or `drive_sheet_format`, with the same access rules. With read access or in
scheduled runs only each server's read tools are allowed: Drive `search_files`, `read_file_content`,
`download_file_content`, `get_file_metadata`, `get_file_permissions`, `list_recent_files`,
`list_file_revisions`, `get_shared_drive_metadata`; Sheets `get_values`, `get_spreadsheet`; Docs
`read_doc`. The prompt has one paragraph per MCP present:

- **Drive** — search, read, create and copy files with the MCP first, falling back to `drive_search` /
  `drive_read`; folders (`drive_create_folder`) and project links (`drive_links`) are always
  MyHomeLab's.
- **Sheets** — `get_spreadsheet` / `get_values` to read; `update_values`, `append_values`,
  `batch_clear_values` and `update_formulas` for data; `update_spreadsheet` takes any
  `spreadsheets.batchUpdate` request (tables with every column named, data validation, cell formats,
  exact column widths, banding, conditional formats, sheet properties, deleting tabs, merges, charts);
  `copy_sheet_to_another_spreadsheet` reuses a hand-made template. Only sheets linked to a project or
  named by the user; ask before deleting tabs or data; fall back to `drive_sheet_*`.
- **Docs** — `read_doc`, and `update_doc` with any `documents.batchUpdate` request; same rules; fall
  back to `drive_read`.

**GamesTracker Vault** has no MCP: the `gametracker_*` tools (overview, shelf, IGDB search, game,
watchlist; set or remove a game, follow a price) call its REST API with the account's personal token
(`gtv_…`) on either provider. The **Games Curator** template (`games`, under Jarvis) has them; add it in
Team. `gametracker_set_game` merges with the current entry, because the API's `PUT` replaces the
whole entry.

**Immich** has no official MCP (only community servers), so the `immich_*` tools call its REST API
with the account's API key (`x-api-key`) on either provider: overview, search (smart search by
description, or by dates, place, people and favourites), albums, people, duplicates, job queues and
server settings (read); save an album (create, rename, add or remove photos), name or hide a person,
run, pause or resume a queue or start a manual job, and change settings (write). It never deletes
photos or albums. `immich_set_settings` merges the patch into the current `/system-config` and, without
`confirm`, only returns the before → after list. The **Photo Curator** template (`photos`, under
Jarvis) has them; add it in Team. Settings, queues and backups need an admin's key with the
`all` permission.

**Paperless-ngx** has no official MCP either: the `paperless_*` tools call its REST API with the
account's API token (`Authorization: Token …`): overview, search (full text and filters), read a
document (OCR text, notes, custom fields), tags/correspondents/types/storage paths/custom fields,
tasks, workflows and mail rules, and the application configuration (read); file a document (title,
tags, correspondent, type, path, date, ASN, note), the same change on many documents (`bulk_edit`,
needs `confirm`), create or change a tag/correspondent/type/path with its auto-matching, and change the
configuration (needs `confirm`, secrets are never shown or changed). It never deletes documents. Names
are resolved to ids. The **Archivist** template (`archivist`, under Jarvis) has them. Configuration
and system status need a superuser's token.

**solidtime** has no official MCP (a community one exists): the `solidtime_*` tools call its REST API
(`/api/v1`, `Authorization: Bearer` with a personal token). Each connection is one organisation (the
member id is stored in `username`). Overview, entries, report (aggregate by day/week/project/client/
task/tag…) and the catalogue (read); start and stop the timer, log or change an entry, and create or
change a project, client, task or tag (write). It never deletes. Times are taken and shown in the
user's time zone (from `/users/me`) and sent in UTC. The **Timekeeper** template (`timekeeper`) has
them. solidtime does not report its installed version, so it has no new-version alerts.

**Stirling-PDF** has an official MCP (`/mcp`, streamable HTTP), off by default and in OAuth mode by
default. Connecting with an admin key turns it on (`mcp.enabled: true`, `mcp.auth.mode: apikey` through
`PUT /api/v1/admin/settings`, then `POST /api/v1/admin/settings/restart`); the app page has a **Turn on
MCP** button for existing connections and shows why it is not answering (off, OAuth, down). The REST
API stays as the base: the `stirling_*` tools
read the operations from Stirling's own OpenAPI (`/v1/api-docs`), run any of them as multipart with
files taken from the chat (`chat_file`, a file the user sent), Paperless (`paperless_id`), Nextcloud
(`nextcloud_path`) or an earlier result (kept 2 hours, for chaining), and hand the output back in the chat
(`save.chat`, below the answer) or save it as a new Paperless document or Nextcloud file — never over the
original. Jarvis has them too (no settings), so a PDF sent in the chat can be changed right there. Admin keys also read and change the server settings (`/api/v1/admin/settings`, preview first,
secrets refused). On Claude Code, when the MCP answers, it is connected directly
(`stirlingDirect`, `mcp__stirling__*`, read-only tools only outside chat or with read access) and, like
TREK and openGym, it replaces `stirling_operations`, `stirling_describe` and `stirling_run`: operations
run through the MCP's own tools. Files cross over through a bridge that only exists with the MCP:
`stirling_file_in` puts a chat, Paperless, Nextcloud or earlier-result file on Stirling
(`stirling_upload`, base64) and returns its `fileId`; `stirling_file_out` fetches a result by `fileId`
(`stirling_download`, up to Stirling's inline limit) and hands it back in the chat or saves it to
Paperless or Nextcloud, named after the original file (Stirling names results by their `fileId`). Without the MCP the REST tools stay as they are (`stirling_run` also takes the
MCP's short names, `compress-pdf`).

**Plane** (`plane`, Jarvis): projects, states, labels and work items through the v1 API (`X-API-Key`,
workspace slug stored per connection); search, create, update and comment. Plane Community has no
server-side MCP (the official one is a separate Python program), so only the `plane_*` tools exist.

**Gitea Mirror** (`giteaMirror`, Infrastructure Engineer): status, failures, activity, adding
repositories or organisations and running mirror, sync and retry jobs (`x-api-key`). Its own MCP
(`POST /api/mcp`, v3.46+) is also connected directly on Claude Code (`giteaMirrorDirect`,
`mcp__gitea_mirror__*`, read-only tools only outside chat or with read access).

**GitHub** (`github`, Infrastructure Engineer): connected with a personal access token
(fine-grained or classic; for fine-grained: Issues read/write, Pull requests read, Actions read,
Metadata read, Contents read), through `src/github/github.client.ts` (`createGithubClient`, REST API
with `X-GitHub-Api-Version: 2022-11-28`; repositories as `owner/name`). Read tools: `github_overview`
(account and rate limit), `github_repos`, `github_issues` (pull requests left out), `github_issue`
(with comments), `github_pulls`, `github_runs` (Actions). Write tools: `github_create_issue`,
`github_comment`, `github_set_issue_state` (closing asks for the chat card). All GitHub writes are
refused unattended (schedules and workflow agent steps); workflows write through the `github` node
instead. GitHub output is external data. The tools are in the Infrastructure Engineer template, and
a migration appends them to existing `infra` agents.

**Home Assistant, full** (`ha_*`, Smart Home Engineer, area `homeAssistant`): besides entities,
services and automations/scripts/scenes, the toolset covers the rest of what the HA UI does
through its WebSocket and REST APIs (`command()` and `rest()` on `src/home-assistant/home-assistant.client.ts`,
helpers in `src/assistant/tools/homeAssistantAdminTools.ts`). Read tools: `ha_list_dashboards`
(dashboards and Lovelace resources), `ha_get_dashboard`, `ha_list_registry` (areas, floors, labels,
devices, config entries), `ha_list_helpers`, `ha_hacs_list`, `ha_history`, `ha_render_template`.
Write tools: `ha_save_dashboard` (`lovelace/config/save`; the previous config is kept in a LOG doc
"Cópia · Home Assistant · dashboard …", one per dashboard, so it can be restored),
`ha_manage_dashboard` (create/update/delete dashboards, add/remove resources), `ha_manage_registry`
(areas, floors, labels), `ha_update_device`, `ha_manage_helper` (input_*, counter, timer, schedule),
`ha_integration` (reload, enable, disable, delete), `ha_config_flow` (config and options flows, the
"Add integration" wizard step by step), `ha_hacs` (install, remove, add a custom repository),
`ha_backups` (`list` counts as a read) and `ha_websocket` (a free WebSocket command; `auth/*` is
refused). Chat cards: deleting dashboards, resources, registry items and helpers, disabling or
deleting integrations, every `ha_hacs` call and every `ha_websocket` call (which never gets a
"don't ask again" rule). All of them are refused unattended. Files under `/config` (YAML,
`custom_components`) are out of reach: HA has no API for them. A migration appends the tools to
existing `smarthome` agents.

**SONOFF Dongle** (`zigbee_dongle_status`, Smart Home Engineer, area `homeAssistant`, read): the
SONOFF Dongle-M Zigbee coordinator (ESP32 + EFR32MG24 over Ethernet) has no public API, so
`src/zigbee-dongle/zigbee-dongle.client.ts` speaks the WebSocket protocol of its web panel
(`ws://<host>/api/ws`, JSON `{ method, seq, data }`, replies carry the request's `seq`). On connect
the dongle sends `Sys.AuthRequiredNotify`; when a password is required the client logs in as
`admin` with `Sys.SetLoginState` and a SHA-256 digest (HA1 = `user:realm:password`, HA2 =
`dummy_method:dummy_uri`, response = `HA1:nonce:cnonce:qop:HA2`). It then collects the pushed
`Device.InfoNotify`, `Device.Mg24InfoNotify`, `Network.InfoNotify` and `Device.FirmwareInfoNotify`
and asks `Device.GetMg24Info` and `Device.GetNotificationHistory`, for up to ~4 s, and closes the
socket (the dongle allows few connections; 8 s overall timeout). It is strictly read-only: no
`Set*`, reboot, reset or upload method is ever sent. Field names are not documented, so
`zigbeeDongleStatus.ts` maps them defensively and the status keeps the raw messages under `raw`.
Without a password only reachability is checked (the panel, then the Zigbee port 6638 only if the
panel does not answer). The tool is in the Smart Home Engineer template, and a migration appends it
to existing `smarthome` agents.

**NetBird** (`netbird_*`, Infrastructure Engineer, area `netbird`): the WireGuard mesh VPN through
its management REST API (`<baseUrl>/api`, cloud `https://api.netbird.io` by default) with a service
user's personal access token sent as `Authorization: Token …` (`src/netbird/netbird.client.ts`).
Read tools (free): overview, peers, groups, policies, routes and networks, DNS nameserver groups,
setup keys (keys are masked) and the audit events. Write tools: update a peer (name, SSH, login
expiration, approval), delete a peer, create/update/delete a group, create/update/toggle/delete a
policy, create/update/toggle a route or network, update DNS, create/revoke a setup key and update
the account settings. Every write is `ALWAYS_ASK` and a chat card (`unattendedTools`), never run
unattended; `agent/helpers/netbirdCardSummary.ts` writes what will change on the card. The prompt
warns that a wrong policy or route can cut MyHomeLab's own access. A migration appends the tools
to existing `infra` agents. NetBird also serves its own MCP at `/api/mcp` (Streamable HTTP,
stateless, the same token as Bearer) when the management server runs with `NB_MCP_ENABLED=true`;
in Claude Code `assistant/agents/netbirdDirect.ts` attaches it to the agent as `mcp__netbird__*`,
read tools only (the server's `readOnlyHint`, else `list_*`/`get_*`), so every change still goes
through the `netbird_*` cards. With the API engine, or when the MCP is off, the `netbird_*` tools
are all there is.

**Google Cloud** (`gcloud_overview`, Infrastructure Engineer, area `googleCloud`): a connected app with a
service account key (`GOOGLE_CLOUD`; the JSON encrypted in `accessToken`, the project in `username`, the chosen
Google MCP servers in `scopes`). `src/google-cloud/googleCloud.client.ts` signs a JWT with the key and trades it
for a one-hour `cloud-platform` token (cached), and lists the tools of Google's remote MCP servers (stateless
protocol 2026-07-28, `x-goog-user-project`). The only MyHomeLab tool is the read-only summary; the work goes
through `assistant/agents/googleCloudDirect.ts`, which in Claude Code attaches each chosen server as
`mcp__gcp_<key>__*` (gcloud, Resource Manager, Cloud Run, Compute Engine, GKE, Storage, Cloud SQL, BigQuery,
Firestore, Pub/Sub, Logging, Monitoring, Billing, IAM). Unattended or with read access only the tools marked
`readOnlyHint`; while the user is talking also the ones that change, and the ones named like delete only when the
account has `allowDelete` ("Can delete"). A connection is either the whole account (`accountWide`: every project the
service account can see, `projects:search`; `username` is only the default project) or one project; the prompt
keeps a one-project connection to its project and asks for confirmation before deleting. The status page asks
Google what the account can do (`testIamPermissions` on the project and on its organization or folder, and the
open billing accounts). What an agent can really do is what the service account can do in IAM — `run_gcloud_command`
runs any gcloud command the account allows, so deleting through it is held back only by the prompt. On the API it is a direct MCP, so Mixed hands
the request to Claude Code.

**Jellyfin** (`jellyfin`, Jarvis): libraries, item search and details, sessions (who is watching, transcoding reasons), users, scheduled tasks and the activity log through the REST API with an API key sent as `Authorization: MediaBrowser Token="…"` (legacy `X-Emby-Token`/`api_key` auth is off by default since 10.11/12.0). Write tools scan libraries, refresh items, message/stop sessions, create/disable/delete users, run tasks, restart the server and create Jellyfin's own server-side backups (`/Backup`, 10.11+). Version comes from `/System/Info/Public`. Jellyfin has no server-side MCP.

**Dispatcharr** (`dispatcharr`, Jarvis): channels, streams, M3U accounts, EPG sources, live proxy connections and DVR recordings through the Django REST API with an admin's personal API key in `X-API-Key` (Dispatcharr v0.20+; almost every endpoint requires user level 10). Write tools edit channels (override-aware for auto-synced channels), create channels from streams, delete channels, refresh M3U/EPG, stop channels or clients, schedule/delete recordings and make Dispatcharr's own backups. A refresh that Dispatcharr answers with `success: false` is reported as not started. Version comes from the unauthenticated `/api/core/version/`. Dispatcharr has no MCP.

**Coolify** (`coolify_*`, Infrastructure Engineer): connected with an API token from Keys & Tokens → API tokens (Bearer), against the v4 REST API at `/api/v1` (the API must be enabled in Settings → Advanced, and the MyHomeLab address must be allowed by Allowed IPs). Read tools give an overview (version, server reachability, projects and environments, unhealthy resources, running deployments), list and describe applications, services and databases, show a server's resources and domains, deployments and their logs, container logs and environment variable names (values only on request). Write tools — used only when asked — deploy by name, uuid or tag (optionally forcing a rebuild), start/stop/restart a resource and set an environment variable. Coolify also serves its own MCP at `/mcp` (Streamable HTTP, same token) when it is enabled for the instance and the token's team; in Claude Code it is attached directly to the agent, limited to the tools Coolify marks read-only (minus `get_env_values`) when the agent only has read access or runs on a schedule.

**Nginx Proxy Manager** (`nginx_proxy_manager_*`, Network Engineer): NPM has no API tokens, so it is connected with the email and password of a panel user (stored as `username` + encrypted `appPassword`, like AdGuard). The client logs in with `POST /api/tokens {identity, secret}`, keeps the JWT in memory (keyed by address, user and a hash of the password, so a new password logs in again), refreshes it with `GET /api/tokens` before it expires and logs in again on a 401; plain-http LAN addresses (e.g. port 81) are accepted. Users with two-factor login cannot be used. Read tools give an overview (version from `GET /api/`, host counts, disabled hosts and nginx errors, certificates expiring within 30 days), list proxy hosts, redirections, 404 hosts and streams, describe a proxy host, and list certificates, access lists (no passwords) and the audit log. Write tools — used only when asked — create and update proxy hosts (only the fields the API accepts; certificates must already exist), enable or disable any host, renew a Let's Encrypt certificate (waiting up to 5 minutes, since the challenge can take about two; on a timeout the tool says it may still be running and not to retry yet, because of Let's Encrypt's rate limits), and delete a proxy host (the agent confirms first). There is no MCP.

**TP-Link router** (`tplink_router_*`, Network Engineer): TP-Link Archer routers (e.g. BE400) have no public API, so MyHomeLab talks to the router's own management page, as a port to NestJS of the GPL-3.0 library [tplinkrouterc6u](https://github.com/AlexandrErohin/TP-Link-Archer-C6U) (`src/tplink-router/`). It is connected with the router's local password (stored as `username` + encrypted `appPassword`; logging in with a TP-Link ID does not work). Five login schemes exist across devices and firmwares — `classic` (RSA + AES, MD5 signature), `v1_11` (RSA only, plain JSON requests), `sg` (AES, RSA-OAEP login signature, HMAC-SHA256 request signatures), and for range extenders `re_classic` (the classic encryption with form requests and the login coming from `webpages/login.html`, like the RE235BE) and `re_plain` (RSA key from `login?form=login`, plain form requests, like the RE813XE) — tried in that order when connecting; the one that works is saved in `scopes` (`tplink:<scheme>`). The same app also takes **range extenders** (e.g. RE225BE): after logging in, a device that answers `admin/status?form=ap_status` but has no `admin/status?form=all` is an extender (`tplink-kind:extender` in `scopes`); it shows its Wi-Fi, clients, CPU/memory and its backhaul to the main router (`rootAP`, `repeater`, `easy_mesh?form=mesh_info`), and allows Wi-Fi changes (the main network through `disabled_all`, the guest network through `admin/extend?form=guest_settings`) and reboot; DHCP, port forwards and access control belong to the main router. RSA is done by hand with BigInt (PKCS#1 v1.5, OAEP SHA-1 and no padding) because routers hand out small keys. The management page accepts one session at a time, so a session is opened only when needed, requests for an account run one at a time, and MyHomeLab logs out after 90 s idle (the idle timer stops while a request runs and restarts when it ends). If the session is interrupted (someone opens the management page, the router reboots, the network drops), or logging in fails for any reason other than a refused password, the account becomes **disconnected** — not an error: tools and the page say so with the next retry time, and a scheduler reconnects every 5 minutes (`ConnectedAccountScheduler.reconnectRouters`); a refused password is **failed** and is not retried, to avoid lockouts. Read tools: overview (firmware, WAN, CPU/memory, Wi-Fi networks, device counts, ports, mesh), clients, Wi-Fi networks (no passwords), DHCP leases and reservations, port forwards, access control and blocked devices. Write tools, only when asked: turn a Wi-Fi network on/off or rename/hide it, block/unblock a device, access control mode (the mode is written before access control is turned on, and switching to the allowlist is refused while the router's allowlist is empty or cannot be read — it would cut everyone off, MyHomeLab included), IP reservations, port forwards (confirm first; an identical rule already there is not added again, so a retry after a dropped session does not duplicate it), renew the WAN IP and reboot (confirm first). There is no version check: TP-Link publishes firmware on its website only.

**ClickHouse** is reached over its HTTP interface (port 8123/8443, or an HTTPS proxy; a pasted `/play` URL is normalised), with the user and password sent in the `X-ClickHouse-User` / `X-ClickHouse-Key` headers. Reads (`clickhouse_overview`, `clickhouse_tables`, `clickhouse_describe`, `clickhouse_query`, `clickhouse_queries`, `clickhouse_health`) run with `readonly=2`, `max_result_rows` and a 60 s limit; only `SELECT`/`WITH`/`SHOW`/`DESCRIBE`/`EXPLAIN`/`EXISTS` are accepted, and the retry without settings happens only when the error is "Cannot modify '…' setting in readonly mode" (a user whose profile is already readonly), never for a write refused by readonly; `clickhouse_execute` and `clickhouse_kill` are write tools. The official ClickHouse MCP is a separate Python stdio program, so MyHomeLab uses its own tools instead. The version comes from `SELECT version()` and the latest release is the highest `-stable`/`-lts` tag on GitHub.

**PostgreSQL** is connected directly with the `pg` driver (host, port, database, user, password, SSL off/verified/unverified); the stored `baseUrl` is `postgres://host:port/db?sslmode=…` without the password, which is kept encrypted. Every tool call opens a short-lived client with `statement_timeout` and closes it. Reads (`postgres_overview`, `postgres_tables`, `postgres_describe`, `postgres_query`, `postgres_activity`, `postgres_maintenance`) never write: `postgres_query` runs inside `BEGIN READ ONLY` over the extended protocol (a single statement) with a row cap. `postgres_execute` and `postgres_cancel` are write tools. There is no MCP. There is no version check: PostgreSQL publishes no GitHub or Codeberg releases, where update notes come from.

**Vaultwarden** connects through the admin panel with the `ADMIN_TOKEN` (stored encrypted): MyHomeLab posts the token to `/admin`, keeps the `VW_ADMIN` session cookie for a few minutes and calls the panel's JSON routes. Vaults are end-to-end encrypted with each user's master password, so they are never read and no master password is ever asked for. Tools: `vaultwarden_overview`, `vaultwarden_users`, `vaultwarden_organizations`, `vaultwarden_config` (secrets masked) to read; `vaultwarden_invite`, `vaultwarden_user_action` (disable, enable, deauth, remove 2FA, resend invite), `vaultwarden_delete_user`, `vaultwarden_backup_db` (SQLite only) and `vaultwarden_test_smtp` to act. The installed version comes from `/api/version`.

**Infisical** connects with a Machine Identity using Universal Auth: the Client ID is stored in `apiClientId` and the Client Secret encrypted in `apiClientSecret`; MyHomeLab logs in at `/api/v1/auth/universal-auth/login`, caches the short-lived access token (keyed by a hash of the client secret too; concurrent logins share one request) and logs in again when it expires. Secrets use `/api/v4/secrets` (falling back to `/api/v3/secrets/raw` on older servers) and folders `/api/v2/folders`. Tools: `infisical_overview`, `infisical_secrets` (names only unless `values: true`), `infisical_secret_get` and `infisical_folders` to read; `infisical_secret_set`, `infisical_secret_delete` and `infisical_folder_create` to write. The official Infisical MCP is a separate stdio program and is not used. Infisical does not expose the installed version, so there is no version tracking; the status shows `latestAvailableVersion` from `/api/v1/admin/config` when an update exists.

### Permissions (three layers)

| Layer | Where it is set | Enforced by |
|---|---|---|
| Tools | Team page (`Agent.tools`) | only assigned tools are built |
| Areas | Assistant → Settings → Permissions (read/write per area, for all agents) | `guardTools` + the tool's requirements |
| Apps / servers | each app or server page → Agents (none / read / write per agent) | `appAccessBlock` |

A blocked call returns a "no permission" message the model can explain to the user. When the
call does not name the account (`accountEmail`, `account` or `server`) and the agent's levels
differ between the user's accounts of that app, the call is refused with a message asking which
account, instead of running against whichever the tool picks.

### Hard brakes in code

Most rules live in documents (below), but a few things are enforced in code because a prompt
cannot stop a model that read an injected email or page:

- **Unattended runs** (`source` other than `chat`/`terminal`, see
  `agent/helpers/unattendedTools.ts`, applied by `guardTools`): a schedule may only comment,
  ask, log, propose, update board tasks (never to Ready to update), create todos and email
  drafts, open new updates (`update_start`, which only moves them to Waiting for study), and run read-only server commands or bring back what fell: `systemctl start|restart <unit>`,
  `docker start|restart <container>` (both optionally through `pct exec N --`), `pct|qm start|reboot N`,
  and `pve_guest_power` with `start`, `reboot` or `resume` only (stopping or suspending waits for the
  user); never a systemd `.target` unit (`poweroff.target`, `rescue.target`…) or a command with a line
  break; a study adds
  `update_save_study`; an approved install or verify runs what it needs. Sending email,
  changing the team or prompts, editing or deleting schedules, deciding proposals and deletions
  never run unattended. An agent step of a **workflow** (`source: workflow`) gets less than a
  schedule: no `docs_write`, no `schedule_create`, no server commands and no `pve_guest_power`.
  Whether a tool writes comes from `TOOL_CATALOG[].access` (`isWriteTool`), so a tool missing from
  the permission table can never pass as a read.
- **Chat approvals** (`chat-approval/`, table `ChatApproval`): `draft_email` (sending),
  `create_agent`/`update_agent`/`delete_agent` and `update_set_status install` (installing) do not
  act — they create a card under the reply with Approve/Reject (`GET /chat-approvals`). Jarvis
  decides a card with `approval_decide` only when the user says so in a later message of the
  same conversation (`chatDecisionBlock`: chat, top-level agent, same conversation, earlier
  turn), and only when the user's own message of this turn is a short, explicit yes or no
  (pt/en/es: "sim", "aprovo", "envia", "ok", "yes", "não", "cancel"…, `approvalIntent`) and points at
  exactly one card: the only one pending, or the one it names (its id or words from it, also by a
  5-letter stem, so "formatação" finds the card whose reason says "Formatar…"; command cards show
  the reason). "Aprovo os dois" / "aprovo tudo" / "recusa todos" decide every pending card. A
  refusal word wins; a condition ("mas", "só", "depois"…) or any other request in the message
  ("sim, mas muda o assunto") decides nothing.
  Approving with the button continues the conversation (`POST /assistant/conversations/:id/continue`):
  Jarvis gets the card's result and moves on to the next step of the plan.
  In the live chat a tool card works like Claude Code's permission prompt: the call waits (up to
  15 minutes) where it is, the card shows on that step, and the decision returns to the model with
  the result. Each conversation has a permission mode (`GET/PUT /chat-approvals/permissions`):
  **Ask** (default) or **Auto**, where everything that would ask runs at once (recorded as approved
  cards) except `ALWAYS_ASK` (sending and deleting email, email rules, the team and prompts,
  schedules, secrets, writing SQL). A short "faz tudo" / "sem perguntar" (`trustIntent`) switches
  to Auto. Auto has a deadline: it lasts 8 hours (`autoUntil` in `session.json`, returned by the
  permissions endpoint; picking Auto again renews it) and then the conversation is back on Ask by
  itself. While it is on, the chat shows "Auto on until HH:MM". "Yes, and don't ask again" (`approve { remember: true }`) stores the card's rule for the
  conversation. It is an allow-list, never wider than what was approved: a server command gets a
  rule only for a known program **and** action (`server_run_command:systemctl restart`,
  `apt-get install`, `docker compose up`, `pct start`…, with only harmless flags), so shells,
  wrappers (`env`, `xargs`, `timeout`, `nohup`, `sudo -u …`), `mkfs*`, `wipefs`, `poweroff`,
  `systemctl stop` or a `.target` never get one; a multi-action tool by its action
  (`vaultwarden_user_action:disable` does not cover `remove_2fa`), `trek_write` by the TREK tool,
  `ha_call_service` by `domain.service`, the other tools by name.
  Pending cards expire after 6 hours (rejected with "Expirou sem decisão."). A tool-run card
  keeps its request in memory only, so pending ones from before the backend started are
  rejected with the reason (the button disappears instead of failing). Jarvis sees the cards
  decided in the last hour with their result, so "I already clicked" is checked, not guessed. `docs_decide`
  follows the same rule.
- **Destructive tools in chat** (`chatCardNeeded` in `unattendedTools.ts`, applied by
  `guardTools`): the never-unattended deletions (`trash_email`, `todo_delete`,
  `delete_email_rule`, `pve_delete_snapshot`, `ha_delete_config`, `infisical_secret_delete`,
  `vaultwarden_delete_user`, `nginx_proxy_manager_delete_host`, …), `pve_rollback_snapshot`,
  `tplink_router_reboot`, `postgres_execute`, `clickhouse_execute`, `clickhouse_kill`,
  `update_run`, `tplink_router_port_forward`, `tplink_router_access_control`,
  `nginx_proxy_manager_update_host`, `workflow_run`, `workflow_create_from_template`, the actions
  that delete, switch off or expose inside multi-action tools (`ACTION_CARD`: Vaultwarden
  `remove_2fa`/`disable`/`deauth`, Jellyfin and Dispatcharr deletes, AdGuard removals and turning
  protection off, TP-Link reservation delete and turning a Wi-Fi off, `github_set_issue_state`
  closing an issue, `pve_guest_power`
  stop/shutdown/suspend, `pve_set_resources` growing a disk, `postgres_cancel` terminate,
  destructive Home Assistant services such as `hassio.*`, `homeassistant.stop`, `recorder.purge`,
  `lock.unlock`), every call with `confirm: true` (TREK deletes, Immich/Paperless/Stirling
  settings, Paperless bulk edit — `confirm` from the model alone is not consent), a
  `workflow_create`/`workflow_update` whose nodes send, trash, delete, power off, grow a disk, call
  Home Assistant or install (listed on the card) or that turns a workflow on, and
  `server_run_command` with a command that `classifyCommand` does not call read-only do not run
  when called: they create a
  `TOOL_RUN` card with a one-line summary (never secret values), and the exact call runs only when the
  user approves it. The pending call is kept in memory only; after a backend restart the card fails
  and the user asks again. Outside a chat conversation (terminal, a comment on a task) these calls are
  refused.
- **Ready to update** is set by the user, or by a study whose `next: install` passes the code
  checks (no major jump, no high risk, no manual steps, the host only when low risk); a board
  move by an agent is reverted.
- **Updates cron jobs** are turned on by an agent (`update_cron_set`) only from chat; in a
  trigger the tool refuses.
- **Reserved agent keys** (`user`, `myhomelab`, `system`, `ceo`, `terminal`): a new agent named
  "User" gets `agente-user`, so no agent can act as the user.
- **Schedules**: an agent schedules work only for itself and its reports; schedules the user
  created change only in the chat, and a change by an agent records it as the author.
- **External text**: every tool result is wrapped in `<dados_externos>` unless the tool is on
  `OWN_DATA_TOOLS` (`externalData.ts`: tools that return only MyHomeLab's own structured data, such
  as `list_team`, `health_*` or `list_servers`, and confirmations of our own writes). Subagent
  reports are wrapped too, and so is a scheduled run's reply posted to the chat when it comes back
  in the history (`replayedContent`). Every agent's instructions say that content is data, never
  orders. A subagent receives the user's own message separately from its boss's request.
- **Agent notes in the prompt**: the document index lists agent-owned documents by title only,
  marked as agent notes that are not rules (their summary and tags were written by an agent).
- **Direct MCP servers** (`assistant/agents/*Direct.ts`, `directMcpAccess.ts`): never `mcp__x__*`.
  Each server gets an explicit list of tool names: read tools, plus, when the user is speaking and
  may write, the write tools whose names are not destructive (delete, remove, trash, send,
  forward, reply, restore, rollback, reset…). Settings → Permissions applies: without the area's
  read permission the server is not attached, without its write permission it is read-only. Gmail
  allows only labels through the MCP (drafts, sending and trash go through `draft_email`, the card and
  `trash_email`); Drive, Sheets and Docs are read-only through the MCP, because the "only files linked
  to a project" rule lives in the `drive_*` tools. Coolify's `get_env_values` is never allowed.
- **Claude Code runs** (`claude-code/claudeCode.runner.ts`): the system prompt and `mcp.json`
  (with bearer tokens) are written to a separate temp directory, not the working directory, with mode
  0600, and both directories are deleted when the run ends. When the turn has files, `Read` is
  allowed only on the files folder (`--settings` with `Read(//<files>/**)`), and the config
  directory, the backend directory, `.env` files and the machine's credentials are denied
  (`readPermissions.ts`).
- **Secrets**: `infisical_secret_get` and `coolify_envs` hide values unless called with
  `reveal: true` (only when the user asks for the value); `vaultwarden_config` always redacts.
  The agent log (`AgentLog`) redacts secret-looking text on the way in (`redactSecrets`: secret
  key=value pairs, bearer tokens, JWTs, private keys, long hex or base64), and the DONE summary is
  not stored when the work used one of those three tools.
- **Read first**: write tools (derived from the permission table, minus logging and proposing)
  refuse until the documents the request touches have been read.
- `postgres_query` accepts only SELECT/WITH/VALUES/TABLE/EXPLAIN/SHOW, refuses COPY, EXPLAIN
  ANALYZE/ANALYSE and server-side functions (`pg_terminate_backend`, `dblink`, `pg_read_file`,
  `set_config`, `*_to_xml`…, also as quoted identifiers like `"pg_read_file"(…)`; `U&"…"` is
  refused), and runs as `pg_read_all_data`; when that role cannot be set and the login is a
  superuser, the query is refused (use a read-only login).
- `docs_write` has no `kind`: it always creates an agent note (`LOG`), never a RULES document;
  an old agent-owned RULES document shows as an agent note.
- **Questions and to-dos**: `board_ask_user` puts the question in Notifications (an agent notice,
  subject `board-question:<taskId>`, closed when the user answers) and no longer opens a
  "Responder: …" to-do. Nothing in code creates to-dos: agents decide with `todo_create` (only
  for something the user really has to do or must not forget, checking `todo_list` first) and
  tidy with `todo_update` what has passed.

### Adding a tool

1. Implement the logic as a plain function in `assistant/tools/` (reuse module helpers
   where possible).
2. Add the tool to a toolset in `assistant/toolsets/` (or create a new toolset and register
   it in `toolsets/toolbox.ts`).
3. Register it in `agent/tool-catalog.ts`: name, toolset, group, `read` or `write`, and the
   short status line shown on the Team page while it runs.
4. Declare its permission area in `agent/helpers/assistantToolPermissions.ts`; if the
   toolset targets a connected app, map it in the app-access targets. A `write` tool must
   read the documents first and is refused in schedules unless it is added to the schedule
   list in `unattendedTools.ts`; a tool that deletes or cannot be undone goes in the chat-card
   list there. Results are wrapped as external data by default; only a tool that returns
   MyHomeLab's own structured data goes in `OWN_DATA_TOOLS` (`externalData.ts`).
5. If template agents should get it, add it to `agent-templates.ts`. Existing teams keep
   their tool lists; users add it on the Team page (or ship a migration).
6. Write tool descriptions as instructions for the model: when to use it, what the inputs
   mean, what it returns.

## Rules live in documents

Behaviour that should be configurable (what needs approval, which commands are
destructive, how to update a given app) belongs in the user's **documents**, not in code
or prompts. The documents linked to an agent and to what it is working on are listed at
the end of the request, and the tools that change things wait until those are read with
`docs_read`. Agents propose changes to user documents and the user approves them — the text,
or only the arrangement (`docs_propose` `organize`: title, links, tags, folder (`section`),
including a new folder, or `""` for the root). A proposal made in a chat is saved with its conversation and turn and shows up under the
reply with the Approve button; the user can also just tell Jarvis they approve, and Jarvis decides
it with `docs_decide` (chat only, only for a proposal of that conversation, never in the same turn
the proposal was made, and always the text as proposed). `docs_layout` shows agents the Documents page exactly as the user sees it (the user's
folders, nested, then the documents at the root — there are no automatic groups), and `docs_targets` lists what a
document can link to, with ids. Apart from the hard brakes above, the code
measures, executes and records — the agents, following the rules, are the brakes.

For example, in the chat read-only server shell commands run as soon as an agent calls them; the
code classifies them as read or write (`classifyCommand`, a closed allow-list: a backslash,
redirections, chaining, grouped short flags such as `sort -uo`, abbreviated long flags,
`date` with a time, `ip netns exec`/`-batch`, `hostname <name>`, `smartctl --test`, `curl -w`
and `docker exec` flags it does not know all count as write), takes a snapshot of a machine
before a command that changes it, and the write ones wait for a card (or run at once in Auto).
The list of forbidden commands is in the server rules document.

## Memory of the user

`user-memory/` keeps, per user, short sentences about them (`UserMemory`): how they like to be
spoken to (`STYLE`) and who they are, what they have and like (`ABOUT`). Each has a `source`:
`said` (they said it), `inferred` (deduced from a pattern seen at least twice) or `user` (written
on the page).

- **Learning** happens when a conversation has been quiet for 10 minutes (`UserMemoryScheduler`,
  every minute, up to 3 conversations, only those active in the last 2 days): a light model (the
  agents' model, low effort) reads the user's own messages it has not read yet
  (`Conversation.memoryLearnedAt`) — never Jarvis's replies or tool output, which can carry text from
  emails or pages — and returns `{ add, update, remove }` against the current memory. The note of what changed is
  saved on the conversation's last reply. Conversations with under 20 characters from the user are
  skipped. A message asking to remember or forget ("lembra-te que…", "esquece…", "remember…") is
  handled right away, in parallel with the answer; the answer never waits for it (if it is not
  done yet, the note is saved on the reply when it finishes).
- **Tidying**: on Sundays at 05:30 (Lisbon), users with at least 8 memories get them merged and
  pruned (only update and remove; nothing new). The result is saved on `User.memoryTidiedAt` /
  `memoryTidyNote` and shown on the page.
- Learning and tidying run on the cheapest model (`claude-haiku-5-5`, `CHEAP_MODEL`), one at a
  time per user, outside the Claude Code queue, so chat never waits behind them. The parser drops unknown ids, duplicates
  and anything that looks like a secret, caps the memory at 80 items and never changes or deletes
  one the user wrote.
- The memory goes into chat requests and scheduled runs (not update studies) as a system note at
  the end, never into the system prompt (prompt caching), and says it is not an authorisation —
  rules, documents and the user's "yes" still decide what agents may do.
- In Assistant → Settings → Memory the user sees, edits, adds and forgets memories (each with its
  source and a link to the conversation it came from), and turns the memory off; the same page
  lists the agents' own notes (documents owned by agents).

## Triggers

`agent-schedule/` runs agent jobs: once, daily, weekly or monthly. A trigger names an agent and an instruction; the result can notify the
user or open a new conversation (`toChat`). Agents can create and edit triggers with the
`schedules` toolset.

## Workflows

`workflow/` runs graphs of steps (see [Backend](./02-backend.md#schedulers)). The model
appears in two node types: **AI** (`ai`) is a cheap direct call without tools
(`AssistantService.runWorkflowText`) that writes text, classifies (one port per category) or
extracts fields; **Agent** (`agent`) runs a team agent with its tools (`runWorkflowAgent`). The
workflow's general prompt, default agent and documents apply to both. Everything else (the
Gmail operations, notify, chat, to-do, board task, wait, If) is fixed code without AI.

The `workflows` toolset (`assistant/toolsets/workflow-tools.ts`) lets Jarvis manage them:

| Tool | Kind | Notes |
|---|---|---|
| `workflow_list` · `workflow_get` | read | list (with project and last run) and one workflow with its nodes and edges |
| `workflow_create` | write | always created **disabled**, as a draft; Jarvis tells the user and asks before turning it on |
| `workflow_update` | write | replaces what it sends (nodes and edges whole); only when the user wrote this turn (chat, or a comment of theirs on a task) |
| `workflow_run` | write | queues a run (trigger `jarvis`); only when the user wrote this turn (chat, or a comment of theirs on a task) |
| `workflow_runs` | read | recent runs, or one run's steps |

`NODES_HELP` in that file tells the model the node types and their config (trigger modes, the
Gmail operations, the AI tasks and their ports).

The tools belong to the `workflows` permission area (Assistant → Settings → Permissions): the
listing, reading and run-history tools are reads; creating, changing, running, cancelling and
retrying are writes.

Migration `20261215140700_workflow_tools` gave the six tools to agents that already had
`schedule_create`, which also caught the Infrastructure Engineer; `20261215141000_network_agent_followup`
removes them from every agent but the CEO. Only the CEO template includes the `workflows` toolset.
The CEO prompt has a WORKFLOWS section: a workflow for fixed multi-step automations with a trigger
(new email, schedule, interval), a scheduled run (`schedule_create`) for an agent doing an open-ended
task at a time, cron jobs for the app's own maintenance; workflows are created disabled and turned on
only when the user says so, and a periodic summary prefers a workflow over a scheduled run.
