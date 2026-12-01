v1.22.0 — Casas, Coolify y la misma página para todas las apps

### Novedades
- **Casas**: creas tus casas en Ajustes → Casas. Cada servidor Proxmox y cada router TP-Link puede quedar en una casa, y la página Servidores agrupa los servidores por casa.
- **Instalada con Coolify**: en "Dónde se ejecuta", una app puede indicar que está instalada con Coolify, con la cuenta de Coolify y el recurso. Los agentes pasan a gestionarla con Coolify.
- **Carpetas y archivos de Drive por proyecto**: en los ajustes de un proyecto, navegas por Google Drive y vinculas carpetas o archivos a ese proyecto. Una cuenta puede servir a varios proyectos. La página de Google Drive muestra todo lo vinculado.
- **Reglas de Gmail como cron job**: las reglas de correo se ejecutan desde la página Cron jobs, con activar/desactivar, ejecutar ahora y el intervalo.
- **Propuestas de reglas**: al activar el cron job de propuestas, eliges si pasan a regla solas o esperan por ti. Las propuestas pendientes llegan a Notificaciones, donde las aceptas o rechazas; ya no están en la página de Gmail.
- **Actualizaciones de solidtime y PostgreSQL**: los dos detectan versiones nuevas y se pueden estudiar e instalar como las demás apps. PostgreSQL solo ofrece la corrección más reciente de la versión principal instalada.

### Cambios
- **La misma página para todas las apps**: Home Assistant, AdGuard y Proxmox usan el mismo esquema que las demás apps self-hosted: resumen, actualizaciones, estudios y las tarjetas de agentes, documentos y disparos.
- **Menú Ajustes**: los "Ajustes" de cada app tienen solo ajustes de verdad: cuenta, cambiar credenciales, dónde se ejecuta, las opciones de la propia app y eliminar cuenta.
- **Actualizaciones en más apps**: ClickHouse, Coolify, Dispatcharr, Gitea Mirror, Jellyfin, Nginx Proxy Manager, Plane y Vaultwarden muestran sus actualizaciones en la página de la app.
- **Tarjetas de los cron jobs**: los botones están siempre en el mismo orden (Opciones, activar/desactivar, Ejecutar ahora) y alineados entre tarjetas.
