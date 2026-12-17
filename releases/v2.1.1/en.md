v2.1.1 — Email rules with short delays, safer workflows and a standby mirror

### Fixes
- **Email rules**: a rule can archive only after 30 minutes, 1, 4 or 6 hours. Each run archives the rule's emails still in the inbox that are old enough, at most 200 per rule.
- **Workflows**: "One at a time" also waits for runs that are paused or studying; short database errors are retried instead of failing the run; steps that are safe to repeat resume after a restart; Cancel now stops an agent step; each step has "If it fails: stop / continue"; a schedule missed by more than 30 minutes (adjustable) is skipped instead of running at any hour; step tests count toward the AI spending limits.
- **App updates**: the workflow now uses "Open the new ones" for every app, so one app that fails no longer stops the others. The install window is 02:00–06:00 and the list reviewer only runs when the column has cards.
- **Backups**: a restored mirror starts on standby and does nothing on its own (workflows, email rules, installs, syncs, backups) until you activate it in Admin → Instance. The backup check before an install only looks at the update's own Proxmox server.
- **Projects**: column timers that would move a card back and forth forever are refused.
- **Reset everything**: blocked after 5 wrong passwords in 15 minutes, and while a conversation, a backup or a sync is running.
- **Email**: switching folders quickly no longer shows the wrong list, an account that fails once is retried on "Load more", blocked images can no longer be used to track you, and oversized attachments are refused straight away.
- **Calendar subscriptions**: addresses inside the server are refused, files are limited to 5 MB while downloading, only changed events are written, and the address is stored encrypted.
- **Security**: request limits for the whole site and for sign-in, 0.x version bumps count as major, and dependency updates (body-parser, multer, follow-redirects and more).
