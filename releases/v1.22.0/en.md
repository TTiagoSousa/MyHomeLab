v1.22.0 — Houses, Coolify and the same page for every app

### Features
- **Houses**: create your houses in Settings → Houses. Each Proxmox server and each TP-Link router can be placed in a house, and the Servers page groups the servers by house.
- **Installed through Coolify**: in "Where it runs", an app can now say it is installed through Coolify, with the Coolify account and the resource. The agents then manage it through Coolify.
- **Drive folders and files per project**: in a project's settings, browse your Google Drive and link folders or files to that project. One account can serve many projects. The Google Drive page now lists everything that is linked.
- **Gmail rules as a cron job**: the email rules run from the Cron jobs page, with on/off, run now and the interval.
- **Rule proposals**: when you turn the proposals cron job on, choose whether proposals become rules on their own or wait for you. Pending proposals arrive in Notifications, where you accept or reject them; they no longer live in the Gmail page.
- **Updates for solidtime and PostgreSQL**: both now detect new versions and can be studied and installed like the other apps. PostgreSQL only offers the newest minor of the installed major.

### Changes
- **Same page for every app**: Home Assistant, AdGuard and Proxmox now use the same layout as the other self-hosted apps: summary, updates, studies and the agents, docs and schedules cards.
- **Settings menu**: "Settings" on each app now holds only real settings: account, change credentials, where it runs, the app's own options and remove account.
- **Updates on more apps**: ClickHouse, Coolify, Dispatcharr, Gitea Mirror, Jellyfin, Nginx Proxy Manager, Plane and Vaultwarden show their updates on the app page.
- **Cron job cards**: the buttons are always in the same order (Options, on/off, Run now) and line up from card to card.
