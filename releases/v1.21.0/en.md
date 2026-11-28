v1.21.0 — Documents in folders, Gmail cron jobs and custom apps

### Changes
- **Documents in folders**: no more "Automatic" groups or maps. Documents live in your folders (folders inside folders, as deep as you like) or outside them. Drag documents and folders to move them or change the order. Existing maps become normal documents of yours.
- **Delete all documents**: in ⋯ you can delete every document and folder to start over, after typing the confirmation word.
- **Gmail cron jobs**: each account now has three — write its rules into a document you choose, a daily summary of the emails in Notifications, and rule proposals (the frequency you had carries over).
- **Custom app**: in Connected apps → + Custom app, give a name, the address, the server and the CT/VM. MyHomeLab watches it and, if it goes down, the agent finds out why and fixes what the app's documents allow.
- **Services that go down**: without you watching, the agent can now start or restart the CT/VM, the service or the container. Anything else still waits for your yes.
- **Delete Done and Cancelled**: in a project's settings, delete its closed tasks in one go (for updates, the update and its log too).
- **Tasks**: nothing creates tasks on its own any more. Agent questions go to Notifications → Needs you, and the agents add or tidy tasks only when it makes sense.

### Fixes
- An unattended command with a line break could slip a second command past the check, and system targets (like poweroff) are now refused.
