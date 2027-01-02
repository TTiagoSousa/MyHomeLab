# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/). Each release also has its notes, in English,
Portuguese and Spanish, in [`releases/`](./releases).

<!-- The release script (npm run release -- --prepare) adds new versions below this line. -->

## [2.18.0] — 2027-01-02

### Features
- **health**: RENPHO scale connection with automatic sync, a paginated measurement table per body metric with the weigh-in and device of each row, a 3-month default period, future dates for new appointments, lab results in one table per group with AI explanations of each parameter, lab reports and documents linked to a problem, a Documents page that reads any uploaded file, and a health History timeline


## [2.17.0] — 2027-01-02

### Features
- **notifications**: dismiss any notice with an X that stays muted until the problem changes or clears, dismiss all, the workflow that opened each notice, a Notify step that can close a notice by key, a Disk problems workflow with a Proxmox disk health step, update results notified by the Install step, and the Zigbee dongle workflow closing its Home Assistant notice


## [2.16.0] — 2027-01-02

### Features
- **health**: phone health reminders with Taken, Snooze and Skip actions and quiet hours, a Health calendar synced with appointments, follow-ups, vaccines and exams, a vaccine booklet, exam files and images linked to a problem page, a day page with timeline and quick log, a medication dose log with flexible schedules and stock, a water goal, heart zones from max heart rate, hidden and merged workouts, readiness, training form and WHO intensity minutes, health settings for goals and notifications, Jarvis tools for the day, doses and visit prep with direct delegation, a new Activities page with categories, timers, daily, weekly or monthly commitments with history and reminders and the watch heart rate, stress and HRV for each session, and custom intake limits with warnings


## [2.15.0] — 2027-01-01

### Features
- **assistant**: Claude API, Claude Code and Mixed modes with the engine shown in chat, local stdio MCP servers, and a Google Cloud connected app using Google's MCP servers with whole-account or per-project scope and an opt-in delete permission


## [2.14.0] — 2026-12-29

### Features
- **media-stack**: connect Radarr, Sonarr, Prowlarr, Bazarr and qBittorrent with status pages, health, queue and version checks, a Movies and series workflow step and update templates for each


## [2.13.0] — 2026-12-28

### Features
- **home-assistant**: full Home Assistant toolset for the smart home agent: dashboards and resources, areas, floors, labels and devices, helpers, integrations and config flows, HACS, backups, history, templates and a free WebSocket command


## [2.12.0] — 2026-12-27

### Features
- **structure**: remove the house structure diagram, its chat, its rules document and the structure tools


## [2.11.0] — 2026-12-27

### Features
- **mobile**: server alerts as phone notifications from a background check, new-version notice above the tab bar and as a notification, and a home-screen widget with shortcuts and Jarvis
- **mobile**: edit calendar events and their days, default shortcuts only once, centred shortcut tiles and a pill press state on the tab bar
- **structure**: straight orthogonal links, app-to-device links drawn dashed from the side and left out of the layout, and loose devices placed beside their router
- **docs**: starter documents are only the general rules and process docs, and a backup younger than 3 days is enough before an update


## [2.10.1] — 2026-12-27

### Fixes
- **netbird**: connect with a token that cannot read its own user and explain which permission a refused call needs


## [2.10.0] — 2026-12-27

### Features
- **agent**: attach NetBird's own MCP read-only in Claude Code next to the netbird tools, which keep working with the API engine


## [2.9.0] — 2026-12-26

### Features
- **workflow**: nightly template that installs everything in Ready to update at 03:00 without questions, an 'If it fails: Failed' option on the check and install steps, and templates recreate missing update columns in their phase

### Fixes
- **workflow**: name the update failure option 'If the update fails' so it is not confused with the step's generic 'If it fails'


## [2.8.0] — 2026-12-26

### Features
- **apps**: NetBird app (peers, groups, policies, routes; agent changes only with approval), quick-add shortcuts in the Android app and on Today, photo attachments in the app chat and full body composition from a scale screenshot


## [2.7.1] — 2026-12-25

### Fixes
- **workflow**: update-check steps in the update templates continue when an app or the Proxmox does not answer, so one offline app no longer stops the run


## [2.7.0] — 2026-12-25

### Features
- **apps**: GitHub and SONOFF Zigbee dongle apps, with workflow steps, the GitHub issues trigger, Ping by app and status dots for house apps in the structure
- **backup**: remove MyHomeLab's own backups (jobs, full zip backup and restore, daily dump cron); the CT is backed up by Proxmox/PBS
- **mobile**: Today, Calendar and Tasks pages in the side menu, with tasks to tick off and add and events to create


## [2.6.0] — 2026-12-20

### Features
- **gmail**: a per-account Gmail quota budget that every request draws from before it is sent, with the Email page first, rules next and the first mail copy last


## [2.5.1] — 2026-12-20

### Fixes
- **mail**: while the first copy runs the list takes copied conversations from the database, and the copy goes slower and pauses after a Gmail quota error


## [2.5.0] — 2026-12-20

### Features
- **mail**: a local copy of every Gmail message in the database, kept in sync from the Gmail history, so lists, threads, counts and search read from it

### Fixes
- **mobile**: the label arrow in the email folders gets its own full-height tap area on the left


## [2.4.1] — 2026-12-19

### Fixes
- **mail**: with all accounts the labels are grouped under each email, start closed, and opening one switches to that account, on the site and in the app


## [2.4.0] — 2026-12-19

### Features
- **mobile**: an Email tab with all accounts or one, folders and labels, search, reading with attachments, and compose, reply and forward


## [2.3.1] — 2026-12-18

### Fixes
- **agent**: an agent can have up to 300 tools, so the site's infrastructure agent (134) can be created and edited
- **workflow**: the run-rules step gets 30 minutes by default, stops for real on timeout and says which account and rule it was on


## [2.3.0] — 2026-12-17

### Features
- **email-rule**: the rules-to-document step chooses the folder and the layout (one per account, one for all accounts, or one per rule)


## [2.2.0] — 2026-12-17

### Features
- **mobile**: bottom tabs with Chat, Conversations and two shortcuts, a top sidebar, and the updater trusting root's repository copy


## [2.1.1] — 2026-12-17

### Fixes
- **audit**: email rules that archive after 30 min to 6 h, safer workflows (serial runs, retries on transient errors, resume after restart, cancel stops the step, continue on failure, missed schedules skipped), a 5-step App updates flow, mirror standby mode, board timer loops blocked, rate limits, hardened Email and .ics subscriptions, and dependency fixes


## [2.1.0] — 2026-12-17

### Features
- **mail**: an Email page to read, search, label, reply, forward and write mail across Gmail accounts, a reset-everything option in Settings, Jellyfin, Gitea Mirror, Frigate and Stirling-PDF workflow steps, a calendar day panel, backup checks that also look at Proxmox, and the self-hosted built-in MCPs removed
- **calendar**: a Calendar page with events, repetition and reminders, two-way sync with Google Calendar and Nextcloud (tags, colours, guests, video calls, changed occurrences), read-only .ics subscriptions, Jarvis tools and a workflow step
- **update-workflow**: agent steps can install studied updates on their own, a PBS step and tool check for a recent backup of the CT/VM, and the checks step can stop outside the install window
- **clickhouse**: the ClickHouse step closes the open notice, task and card of a server or database that answers again
- **board**: task and column timers that move cards on a date, shown in Disparos and set by workflows or agents, fresh releases wait 7 days before the study, a Proxmox Backup Server app and workflow step, and Immich, ClickHouse, Nginx and Coolify workflow steps
- **structure**: live ping status on the diagram, house and room frames with an auto layout, and a diagram chat bubble backed by an assistant conversation per house
- **workflow**: workflow tags with Lucide icons, list filters by project, tag, state, trigger and app, and a wider settings panel with collapsible sections
- **workflow**: ping workflow owns service-down tasks with a Proxmox manual-stop check, column-entry triggers with linked docs, Nextcloud, Forgejo, Dispatcharr and GameTracker steps, sub-lists in tasks, integrity indexes and app-wide hardening
- **structure**: structure diagram per house built by AI and editable in Jarvis, house rooms, TP-Link house at connect, collapsible live chat steps, admin-only machine AI login and AdGuard workflow step
- **mobile**: chat-only app with conversations, live steps, approval cards, permission modes, a side menu and the business theme
- **mcp-server**: Direct Hotels and OKstays as built-in MyHomeLab MCP servers
- **ui**: Assistant as the first item of the menu
- **mcp-server**: MyHomeLab MCP tab in Connected apps with Kiwi.com, Trivago and Blue Pillow built in, custom remote MCP servers per agent, and the MCP in use shown live in the chat
- **workflow**: TREK step with server, trips, backups and update actions, and a TREK branch in App updates
- **workflow**: openGym step with profile, routines, weekly plan, workouts, exercise search and update actions, and an openGym branch in App updates
- **workflow**: Proxmox app with guest, snapshot, backup, storage and disk steps, and the Proxmox VE version and system packages as separate updates with their own branches in App updates
- **workflow**: Home Assistant step, board columns owned by the user with a Move step in every update phase, a Study done stage, a when-a-task-enters-a-column trigger, and Any more in the column? with Restart to study until the column is empty
- **app-update**: Proxmox and app update workflows with fixed checks and your decision, past studies and the task conversation kept in the log, and logs filed under each server
- **workflow**: versions, a daily send limit, more Gmail actions with send and wait for a reply, Proxmox disk and update steps, a log step, agent tools and model per step, templates, and the email rules run and rules doc moved from cron jobs to workflows
- **cron-job**: run history, run now in the background, pause and resume, backoff after failures and auto-pause, AI budget hard stop for automatic work, and disk notices only on 5% steps
- **assistant**: one turn per conversation with a stop button, approval cards for tools that delete or cannot be undone, the team actions shown in the reply, and Claude Code read permissions with a safer queue
- **agent**: network engineer follow-up, tokens and cost on each finished agent log, delete impact of an agent, secrets redacted from the logs, cached direct MCP access by read or write mode and a delegation budget per turn
- **ui**: business style for the whole site in light and dark, with auto mode, theme-aware charts and an appearance setting
- **workflow**: workflows page with a canvas editor, node picker, step testing in simulation, live runs, undo and settings
- **workflow**: n8n-like workflows with a durable engine, Gmail, AI, agent and flow nodes, triggers by schedule, interval or new email, and Jarvis tools to build them
- **agent**: network engineer agent owns TP-Link, AdGuard and Nginx Proxy Manager, and the agents page is called Team
- **google-drive**: official Drive, Sheets and Docs MCPs per account with an account page, agents always prefer the MCP over the API, and cleaner sheet formatting
- **email-rule**: wider fixed-height rule form with multi-value conditions, archive shortcuts, path and sender suggestions, test preview and duplicate warning
- **assistant**: agents can put an email's attachments under the chat reply to open or download
- **email**: official Gmail MCP for agents with a connections panel, and the rules document created automatically in alphabetical order
- **user-memory**: learn from idle conversations, mark said or inferred memories, weekly tidy-up and a clearer memory page
- **backup**: full mirror backups with the server environment file and the Claude Code session
- **user-memory**: assistant learns about each user from chat, with a memory page to view, edit and forget it

### Fixes
- **mcp-server**: keep the MCP modal header inside the modal width
- **workflow**: start column workflows for tasks that were already waiting when the server comes back or the workflow is switched on
- **ui**: more space between the appearance options
- **health**: OpenGym URL placeholder is translated
- **email-rule**: agent rule input is validated against the DTO, auto names are shared and capped at 80 characters, and sent email headers drop line breaks
- **email-rule**: rule values are no longer split on commas, only on Enter or one per line when pasting
- **email-rule**: rules document is created as a rules doc and older ones are moved out of the history tab

### Improvements
- **service-monitor**: drop the monitor scheduler and its alerts so outages come only from workflows, with the Ping step saving each app's monitor status
- **email**: Gmail account page follows the shared app page layout
- **ai**: run only on Claude Code, removing the Anthropic API provider and mixed mode


## [2.0.0] — 2026-12-02

### Fixes
- **app-update**: ClickHouse offers only the installed line's latest patch, answer buttons hide after a choice and drop duplicated letters


## [1.23.0] — 2026-12-02

### Features
- **app-update**: one card per waiting update with rules proposals and answer buttons, approving rules no longer installs, disk growth within limits


## [1.22.0] — 2026-12-01

### Features
- **apps**: houses, Coolify install location, Drive links from projects, Gmail rules and proposals as cron jobs, standard app pages and settings menu


## [1.21.1] — 2026-11-30

### Fixes
- **app-update**: read release notes in full and let a task comment approve an install


## [1.21.0] — 2026-11-28

### Features
- **docs**: plain folder tree with drag and drop, delete all, no maps; gmail cron jobs, custom apps, clear closed tasks


## [1.20.1] — 2026-11-28

### Fixes
- **app-update**: close the notices of updates removed by the clean-up


## [1.20.0] — 2026-11-27

### Features
- **app-update**: add a clean-up that deletes finished updates with their tasks and logs, to start over


## [1.19.0] — 2026-11-27

### Features
- **cron-job**: let daily cron jobs run at a chosen Lisbon time


## [1.18.0] — 2026-11-27

### Features
- **app-update**: install studied updates on their own when everything checks out, keep the updates cron job column fixed on Waiting for study, and let the assistant turn the updates cron jobs on


## [1.17.0] — 2026-11-27

### Features
- **app-update**: drop the new-update trigger so only enabled updates cron jobs reach the board, and never install without the user's yes


## [1.16.0] — 2026-11-26

### Features
- **app-update**: add an updates cron job to every self-hosted app that puts new versions straight on the board, in Todo or Waiting for study

### Fixes
- **health**: rename the body composition metrics to the usual names


## [1.15.1] — 2026-11-26

### Fixes
- **agent**: let unattended schedules open new updates so they reach the board again


## [1.15.0] — 2026-11-25

### Features
- **agent**: keep long tool calls alive past five minutes, treat the user's task comments as their own words, and add personal API tokens with read or full scope


## [1.14.0] — 2026-11-24

### Features
- **health**: add BMI and fat, muscle, skeletal muscle, bone, water and protein mass and percentage pages, join a value to an existing measurement, list or grid quick forms with field order, and a devices page with kinds, brand, model and a default per kind used by weigh-ins and vital readings


## [1.13.0] — 2026-11-24

### Features
- **health**: add a page per body composition and tape measurement with its own logging, scale devices with a default, quick forms, choosable average tabs with a carousel, a conditions page and a vitals page, and form and coffee shortcuts on Today


## [1.12.0] — 2026-11-23

### Features
- **today**: add weather from the city chosen in settings and shortcuts to connected apps, email rules and links


## [1.11.1] — 2026-11-23

### Fixes
- **backup**: close failure notices of the removed app backups on startup and time out the Claude Code install so updates cannot hang


## [1.11.0] — 2026-11-22

### Features
- **agents**: approve emails, team changes and installs with chat cards, limit unattended runs to a safe allowlist, mark external text as data, keep postgres_query read-only, reserve agent keys, bound schedules to the team, let agents install safe updates on their own and add migration:new, CI lint, pinned actions and foreign key indexes
- **tplink-router**: connect TP-Link Archer routers and RE extenders with status, Wi-Fi, devices, DHCP, port forwards, access control and agent tools, reconnecting every 5 minutes when the session is taken, and approve doc proposals from the chat with a card or by asking Jarvis

### Fixes
- **audit**: stop stuck and repeated update, study and disk alert flows, block MyHomeLab updates while work runs, dedupe notices with an advisory lock, show real connection errors, disable revoked Google accounts, fix regex rules, Lisbon times and token changes, add the ha_update_install tool and agent tool migration, cache prompts, fix system notes mid-conversation, add the mobile drawer, stale-response guards, lazy routes and per-language loading
- **security**: reject OAuth state tokens as sessions and check sessions against the database, stop returning account secrets, throttle logins per client IP behind trusted proxies, verify SSH host keys on first use, harden the LXC scripts run by root, add nginx security headers and tighten GCM tags, regex rules and read-only commands


## [1.10.0] — 2026-11-20

### Changes
- **backup**: connected apps no longer have backups in MyHomeLab; only MyHomeLab's own backup remains, and update rules and agents point to the Proxmox CT backup


## [1.9.0] — 2026-11-20

### Features
- **apps**: connect Plane, Gitea Mirror, Jellyfin, Dispatcharr, Coolify, Nginx Proxy Manager, ClickHouse, PostgreSQL, Vaultwarden and Infisical with agent tools, version checks and backups, and use the Gitea Mirror and Coolify MCP servers
- **assistant**: read PDF, Word and Excel files sent in the chat, connect Google Drive and Sheets with project-linked write access, and let Jarvis create projects and folders and format sheets


## [1.8.1] — 2026-11-18

### Fixes
- **service-monitor**: move a service failure task to Verifying when the service is back and close it once stable, and open no task while that app is being updated


## [1.8.0] — 2026-11-18

### Features
- **stirling**: connect Stirling-PDF with an API key, run any of its operations on Paperless and Nextcloud files, change its settings, back them up, check versions and use its MCP when enabled
- **disk-alert**: Proxmox disk almost full alert as a server cron job, with board tasks, notifications and an agent that studies and fixes within the user's limits
- **cron-job**: app cron jobs run in code without AI, with a Cron jobs page per account and AdGuard jobs to refresh the blocklists and allowlists

### Fixes
- **solidtime**: route the solidtime pages to their own paths instead of the Paperless ones


## [1.7.0] — 2026-11-18

### Features
- **ai**: mixed mode that picks Claude Code or the Claude API per kind of work, with subagents on the delegation provider and a per-user limit of Claude Code jobs at once

### Fixes
- **agents**: count a study interrupted by a restart as a failed attempt, let the kernel kill a Claude Code process before the backend, and keep the service up when one is OOM-killed


## [1.6.1] — 2026-11-18

### Fixes
- **assistant**: save the question as soon as it arrives, record failed replies, and wait for the reply when a proxy cuts a long request; help topics for the new apps and the MyHomeLab backup


## [1.6.0] — 2026-11-17

### Features
- **solidtime**: connect solidtime with a personal token, with timer, time entry, report and catalogue tools, organisation export backups and a Timekeeper agent; official colour logos for the app icons
- **paperless**: connect Paperless-ngx with an API token, with document search, filing, bulk edit, metadata and settings tools, backups, version checks and an Archivist agent
- **immich**: connect Immich with an API key, with photo, album, people, queue and settings tools, database backups, version checks and a Photo Curator agent


## [1.5.0] — 2026-11-17

### Features
- **docs**: agents see the Documents page as the user does and propose its arrangement; approving applies links, tags, title and section


## [1.4.0] — 2026-11-17

### Features
- **backup**: MyHomeLab backups as a password-protected zip with one folder per area, restored table by table without pg_dump


## [1.3.0] — 2026-11-17

### Features
- **backup**: full encrypted MyHomeLab backups with schedules, a local destination and restore from the app or the CT
- **projects**: tidier board with a filters panel, hidden empty columns and several fixes

### Fixes
- **deploy**: restart PostgreSQL after an OOM kill and start it before dumps


## [1.2.0] — 2026-11-17

### Features
- **gametracker**: connect GamesTracker Vault with shelf tools, backups, version checks and a Games Curator agent
- **opengym**: direct MCP with Claude Code via an API token, MyHomeLab tools with the Claude API
- **trek**: direct MCP with Claude Code, MyHomeLab TREK tools with the Claude API
- **ai**: choose between Claude Code and the Claude API
- **docs**: generated maps, user sections and sub-documents


## [1.1.2] — 2026-11-16

### Fixes
- **email-rule**: release conversations already stuck in the inbox by your own replies


## [1.1.1] — 2026-11-16

### Fixes
- **email-rule**: archive the whole thread when only your own messages are left in the inbox


## [1.1.0] — 2026-11-16

### Features
- **docs**: rules, maps and history with doc sets, merges and a read-before-acting gate


## [1.0.0] — 2026-11-15

First public release of MyHomeLab.

### Features

- Self-hosted control panel for a Proxmox home lab, installed as a single LXC container with an in-app updater and automatic rollback.
- Jarvis and a team of AI agents (Claude) with tools, prompts and rules kept in the database and edited in the app.
- Rules as documents that the agents read before acting, with proposals you approve.
- App updates as tasks: study, approval, install with a snapshot, verification and rollback — for server apps, Home Assistant parts, Nextcloud apps and the Proxmox host.
- Project board, personal tasks and notifications for every alert and every question from the agents.
- Proxmox servers, SMART disk health, watched services, backups, email rules (Gmail, Outlook, IMAP), Nextcloud → Google Tasks sync and Huawei Health import.
- Integrations with Home Assistant, AdGuard Home, Nextcloud, Forgejo, TREK and openGym.
- Android app, and the interface in Portuguese, English and Spanish.

[1.0.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.0.0
[1.1.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.1.0
[1.1.1]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.1.1
[1.1.2]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.1.2
[1.2.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.2.0
[1.3.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.3.0
[1.4.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.4.0
[1.5.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.5.0
[1.6.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.6.0
[1.6.1]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.6.1
[1.7.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.7.0
[1.8.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.8.0
[1.8.1]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.8.1
[1.9.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.9.0
[1.10.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.10.0
[1.11.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.11.0
[1.11.1]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.11.1
[1.12.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.12.0
[1.13.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.13.0
[1.14.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.14.0
[1.15.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.15.0
[1.15.1]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.15.1
[1.16.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.16.0
[1.17.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.17.0
[1.18.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.18.0
[1.19.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.19.0
[1.20.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.20.0
[1.20.1]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.20.1
[1.21.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.21.0
[1.21.1]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.21.1
[1.22.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.22.0
[1.23.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v1.23.0
[2.0.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.0.0
[2.1.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.1.0
[2.1.1]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.1.1
[2.2.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.2.0
[2.3.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.3.0
[2.3.1]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.3.1
[2.4.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.4.0
[2.4.1]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.4.1
[2.5.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.5.0
[2.5.1]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.5.1
[2.6.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.6.0
[2.7.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.7.0
[2.7.1]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.7.1
[2.8.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.8.0
[2.9.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.9.0
[2.10.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.10.0
[2.10.1]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.10.1
[2.11.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.11.0
[2.12.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.12.0
[2.13.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.13.0
[2.14.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.14.0
[2.15.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.15.0
[2.16.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.16.0
[2.17.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.17.0
[2.18.0]: https://github.com/TTiagoSousa/MyHomeLab/releases/tag/v2.18.0
