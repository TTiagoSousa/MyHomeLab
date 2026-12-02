v1.23.1 — ClickHouse stays on its line, clearer answer buttons

### Fixes
- **ClickHouse updates**: only the newest patch of the installed line is offered (for example 26.3.9.8 → 26.3.77.6), like PostgreSQL. Moving to a new line, each with backward incompatible changes, is left to the study's recommendation. An open update follows the new version and goes back to the study.
- **Answer buttons**: once you pick an answer, the buttons hide ("You answered B · …", with "Change the answer") until the agent asks again, so a second click no longer runs the agent twice. A letter the agent writes in the answer text no longer shows twice.
