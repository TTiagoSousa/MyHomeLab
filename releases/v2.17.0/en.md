v2.17.0 — Notifications you control, from workflows

### Features
- **Dismiss with an X**: every notice has an X. A problem that is still there does not come back on every check: it only returns when it changes (e.g. more pending sectors) or after it clears and happens again. "Dismiss all" clears the list in one go; the ones waiting for your decision stay.
- **Where it came from**: each notice says which workflow opened it, with a button to open that workflow.
- **Notify can close**: the Notify step can now open or close a notice by its key, so a workflow can warn when something breaks and close the notice when it is fixed.
- **Disk problems workflow**: a new hourly workflow with a Proxmox "Disk health" step opens one notice per disk, ZFS pool or storage with a problem ("17 pending sectors.") and closes it when it clears. It is created and turned on for you if you have Proxmox servers.
- **Update results**: "Installed: …" and "Failed: …" now come from the update Install step ("Notify at the end", on by default).

### Fixes
- **Zigbee dongle**: the "Home Assistant is not connected" notice now closes itself when Home Assistant reconnects.
