v2.11.0 — Notifications, widget and calendar editing in the app

### Features
- **Notifications on the phone**: the app checks the server in the background (about every 15 minutes, when Android allows it) and shows a notification for each new alert — a service down, a failed update, a question waiting for you. It asks for the permission after you sign in.
- **New app version**: the notice now shows above the bottom bar (not only in the side menu) and also arrives as a notification; tapping it opens the APK download.
- **Home-screen widget**: the MyHomeLab widget shows your first four shortcuts with today's numbers and a Jarvis button. Coffee and water are logged straight from the widget; weight and mood open the app.
- **Calendar in the app**: choose the start and end day of an event, and edit existing events (on calendars you can write to). A repeating event changes only that day.
- **Shortcuts**: the default shortcuts are created only once; if you delete them all, they do not come back.
- **Structure diagram**: straight links with right-angle corners; links from an app to a device (Home Assistant → Zigbee dongle) are dashed, leave from the side and no longer drag the layout; devices on the network sit beside their router.
- **Sidebar**: fits without scrolling; theme and logout are small buttons on the profile row.
- **Documents**: the suggested documents are only the general server rules and the process documents (no more per-app rules), and a backup younger than 3 days is enough before an update.

### Fixes
- **App**: the bottom bar no longer shows a rectangle when tapped, and the shortcut tiles are centred.
