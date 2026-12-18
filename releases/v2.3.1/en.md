v2.3.1 — Email rules step and agent tools

### Fixes
- **Run the email rules**: the workflow step now has 30 minutes by default instead of 5. On timeout the rules really stop instead of carrying on in the background, and the error says which account and rule it was on.
- **Agents**: an agent can have up to 300 tools, so the site's Infrastructure Engineer (134 tools) can be created and edited.
