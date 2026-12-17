v2.1.0 — Email, Calendar, more workflow apps and a reset option

### Features
- **Email**: a new Email page under Day to day. Read, search (Gmail syntax), star, archive, mark as read, move to spam or trash, and reply, reply all, forward or write new mail with attachments, across all your Gmail accounts at once or one at a time. Labels show as a tree when one account is chosen. HTML mail is cleaned and shown in a sandbox, adapted to the dark theme, with remote images blocked until you allow them and "View original" per message.
- **Calendar**: a Calendar page with events, repetition and reminders, two-way sync with Google Calendar and Nextcloud, read-only .ics subscriptions, Jarvis tools and a workflow step. Clicking a day shows what is on it, or nothing, with a button to add an event that day.
- **Reset everything**: Settings → Danger zone puts your MyHomeLab back to a fresh start: connections, servers, MCP, workflows, tasks, documents, calendar, health and conversations are deleted, only your login stays, and Jarvis comes back alone. It shows what will be deleted and asks you to type APAGAR and your password.
- **Workflow apps**: Jellyfin, Gitea Mirror, Frigate, Stirling-PDF, Proxmox Backup Server, Immich, ClickHouse, Nginx, Coolify, TREK, openGym, Nextcloud, Forgejo, Dispatcharr and GameTracker steps, each with status, updates and an "open for study" action, and their branches in App updates.
- **Updates**: agent steps can install studied updates on their own inside the install window, after checking for a recent backup of the CT/VM. The backup check now looks at both the Proxmox Backup Server and Proxmox itself, and the update status tells the agent which machine to check.
- **Projects**: task and column timers that move cards on a date, column-entry triggers with linked documents, sub-lists in tasks, and fresh releases wait 7 days before the study.
- **Structure**: live ping status on the diagram, house and room frames with an auto layout, and a chat bubble per house.
- **Workflows**: tags with icons, list filters by project, tag, state, trigger and app, and a wider settings panel.
- **Android app**: a chat-only app with conversations, live steps, approval cards, permission modes and the business theme.
- **Backups**: full mirror backups that carry the server environment file and the Claude Code session.

### Fixes
- **Calendar**: the event title field no longer shrinks to a sliver.
- **MCP**: the MCP window header stays inside the window.
- **Workflows**: column workflows start for tasks that were already waiting when the server comes back.

### Improvements
- **MCP**: the self-hosted built-in MCP servers (Nextcloud, Forgejo, Jellyfin) are removed; existing ones are deleted the next time the list opens.
- **Service monitor**: outages now come only from workflows; the Ping step saves each app's status.
- **Security**: DOMPurify updated to 3.5.1.
