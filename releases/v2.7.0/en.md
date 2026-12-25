v2.7.0 — GitHub and SONOFF Zigbee dongle apps

### Features
- **GitHub app**: connect a GitHub account with a personal token in Connected apps. Workflows get a GitHub step (issues, pull requests, repositories) and a trigger that starts a workflow when a new issue opens, so issues can land on a project board by themselves.
- **SONOFF Zigbee dongle app**: connect a SONOFF Dongle-M by address and password. Its page shows whether it is online, whether Home Assistant / Zigbee2MQTT is connected, the firmware versions and the latest notifications. The Smart Home assistant can read it too, and nothing on the dongle is ever changed.
- **Dongle in workflows**: a read-only SONOFF Dongle step and the "Zigbee dongle ping" template, which pings every dongle every 10 minutes and warns you when it goes down or when Home Assistant loses it.
- **Ping by app**: the Ping step has a new "Chosen apps" mode that pings all apps of a type or only the ones you pick.
- **Structure**: house apps (like the dongle) now get the green or red status dot from the Ping workflows.
- **Backups**: MyHomeLab's own backups are gone; the container is backed up by Proxmox / PBS.
- **Android app**: Today, Calendar and Tasks pages in the side menu, to tick off and add tasks and create events.
