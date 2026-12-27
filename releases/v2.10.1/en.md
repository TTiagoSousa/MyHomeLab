v2.10.1 — NetBird connects again

### Fixes
- **Connecting NetBird**: a token that NetBird does not let read its own user (`/api/users/current`) no longer blocks the connection; the test is now reading the peers. A refused call says which permission is missing (the service user's Admin role in Team → Service Users), instead of always talking about changes.
