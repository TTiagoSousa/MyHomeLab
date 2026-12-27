v2.10.0 — NetBird's own MCP

### Features
- **NetBird through its own MCP too**: with Claude Code, the agent with the NetBird tools also gets NetBird's own MCP (`/api/mcp`, the same token), read-only, to see what the MyHomeLab tools don't show: users, posture checks, network resources and routers, DNS zones. Every change still goes through the `netbird_*` tools and the chat card. With the AI API engine, or when the MCP is off on the server (`NB_MCP_ENABLED=true`), the `netbird_*` tools keep doing everything.
