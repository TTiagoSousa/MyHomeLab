v1.21.1 — Studies read the whole release notes

### Fixes
- **Full release notes**: update studies now read every release in full. Long notes come in parts, and the agent reads to the end before it decides. Before, each release was cut at a few thousand characters, so a study could miss changes or security fixes.
- **Answering in a task approves the install**: when you answer an agent's question in a task comment (for example "A"), that counts as "Yes, install". The agent no longer asks you to press the button as well.
- **After a failed install run**: the agent fixes the commands and proposes the fix to the app's document, so the next install starts right.
