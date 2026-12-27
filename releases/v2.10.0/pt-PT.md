v2.10.0 — O MCP do próprio NetBird

### Novidades
- **O NetBird também pelo MCP dele**: com o Claude Code, o agente com as ferramentas do NetBird recebe também o MCP do próprio NetBird (`/api/mcp`, o mesmo token), só de leitura, para ver o que as ferramentas do MyHomeLab não mostram: utilizadores, posture checks, recursos e routers das redes, zonas de DNS. Mudar continua a passar pelas `netbird_*` e pelo cartão do chat. Com o motor da API de IA, ou com o MCP desligado no servidor (`NB_MCP_ENABLED=true`), as `netbird_*` continuam a fazer tudo.
