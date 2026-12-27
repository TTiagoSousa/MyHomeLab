v2.10.0 — El MCP del propio NetBird

### Novedades
- **NetBird también por su MCP**: con Claude Code, el agente con las herramientas de NetBird recibe también el MCP del propio NetBird (`/api/mcp`, el mismo token), solo de lectura, para ver lo que las herramientas de MyHomeLab no muestran: usuarios, posture checks, recursos y routers de las redes, zonas de DNS. Los cambios siguen pasando por las `netbird_*` y la tarjeta del chat. Con el motor de la API de IA, o con el MCP desactivado en el servidor (`NB_MCP_ENABLED=true`), las `netbird_*` siguen haciéndolo todo.
