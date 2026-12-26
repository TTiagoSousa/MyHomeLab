v2.9.0 — Nightly installs without questions

### Features
- **Install what is in Ready to update at 03:00**: a new workflow template takes the updates in Ready to update every night at 03:00, one at a time (apps and the Proxmox host), and installs them without asking: checks until 06:00 (no other install running, free space; no extra approvals for major, kernel or a new Proxmox VE), snapshot, install and verify. What is left after 06:00 waits for the next night, and the Proxmox host is never rebooted.
- **If the update fails: Failed**: a new option on the Checks and Install and verify steps. A failed check, or a problem during the install (snapshot failed, install did not move, the check found a problem), puts the update in Failed with the reason and a notice, instead of Waiting for reply. To try again, move it back to Ready to update.
- **Missing columns come back**: creating a workflow from a template recreates the update columns it needs (such as Failed) at the end of their section, with their original name and colour.

### Fixes
- **Clearer name**: the new option is called "If the update fails", so it is not confused with the step's generic "If it fails".
