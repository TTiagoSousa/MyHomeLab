v2.7.1 — Update checks keep going when an app is offline

### Fixes
- **Update checks**: in the update workflow templates, the "Check updates" steps now continue when an app or the Proxmox does not answer. The error stays on that step, the other apps are still checked, and at the end you get a notice listing what failed.
