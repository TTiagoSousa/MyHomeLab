v1.23.0 — One card per update, answers as buttons

### Features
- **One card per update**: in Notifications, an update waiting for you is a single card with the question, the new rules to approve and the answers as buttons (A, B, C, with the recommended one marked). You answer right there; the card no longer comes split into a question and a separate proposal.
- **Answers as buttons**: the agents now give the answers to their question as options. Choosing one sends it to the agent as your comment; the "install" option is the same as "Yes, install".

### Changes
- **Approving rules installs nothing**: the "Approve and install" button is gone. Approving a rules proposal only approves the document, and the update keeps waiting for your answer. On the task page the question now shows together with the proposals.
- **Running out of disk space**: the updates rules template says that, in a container, the disk grows by up to 10 GB at the start of an approved install (keeping 50 GiB free in the storage) and the "Installed" notice says so. More than that, or a VM, waits for your yes. A study no longer stops on space it can solve this way.
- **Updates rules template**: it no longer lists the apps; each app follows the rules linked to it.
