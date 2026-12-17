v2.1.0 — Correo, Calendario, más apps en los workflows y restablecer todo

### Novedades
- **Correo**: una página Correo nueva en Día a día. Lee, busca (con la sintaxis de Gmail), marca con estrella, archiva, marca como leído, envía a spam o a la papelera, y responde, responde a todos, reenvía o escribe correos nuevos con adjuntos, en todas las cuentas de Gmail a la vez o en una sola. Con una cuenta elegida, las etiquetas aparecen en árbol. Los correos en HTML se limpian y se muestran aparte, adaptados al tema oscuro, con las imágenes externas bloqueadas hasta que lo permitas y «Ver original» en cada mensaje.
- **Calendario**: una página Calendario con eventos, repetición y recordatorios, sincronización en ambos sentidos con Google Calendar y Nextcloud, suscripciones .ics de solo lectura, herramientas de Jarvis y un paso de workflow. Al pulsar un día aparece lo que hay (o nada) y un botón para crear un evento ese día.
- **Restablecer todo**: en Ajustes → Zona de peligro, MyHomeLab vuelve al principio: borra conexiones, servidores, MCP, workflows, tareas, documentos, calendario, salud y conversaciones, solo queda tu inicio de sesión y Jarvis vuelve solo. Muestra lo que va a borrar y pide escribir APAGAR y la contraseña.
- **Apps en los workflows**: pasos de Jellyfin, Gitea Mirror, Frigate, Stirling-PDF, Proxmox Backup Server, Immich, ClickHouse, Nginx, Coolify, TREK, openGym, Nextcloud, Forgejo, Dispatcharr y GameTracker, cada uno con el estado, las actualizaciones y «abrir para estudio», y sus ramas en Actualizaciones de las apps.
- **Actualizaciones**: los pasos de agente pueden instalar solos las actualizaciones estudiadas, dentro de la ventana de instalación, tras confirmar un backup reciente del CT/VM. La comprobación del backup mira ahora el Proxmox Backup Server y el propio Proxmox, y el estado de la actualización le dice al agente qué máquina mirar.
- **Proyectos**: temporizadores en tareas y columnas que mueven tarjetas en una fecha, disparadores al entrar en una columna con documentos vinculados, sublistas en las tareas, y las versiones recién publicadas esperan 7 días antes del estudio.
- **Estructura**: estado del ping en directo en el diagrama, marcos de casas y habitaciones con distribución automática, y una burbuja de chat por casa.
- **Workflows**: etiquetas con iconos, filtros en la lista por proyecto, etiqueta, estado, disparador y app, y un panel de ajustes más ancho.
- **App Android**: una app solo de chat, con conversaciones, pasos en directo, tarjetas de aprobación, modos de permiso y el tema empresarial.
- **Backups**: backups espejo completos, con el archivo de entorno del servidor y la sesión de Claude Code.

### Correcciones
- **Calendario**: el campo del título del evento ya no queda aplastado.
- **MCP**: la cabecera de la ventana del MCP queda dentro de la ventana.
- **Workflows**: los workflows de columna arrancan para las tareas que ya esperaban cuando el servidor vuelve.

### Mejoras
- **MCP**: se quitan los MCP integrados que había que ejecutar aparte (Nextcloud, Forgejo, Jellyfin); los que existan se borran la próxima vez que abras la lista.
- **Monitorización de servicios**: las caídas vienen ahora solo de los workflows; el paso Ping guarda el estado de cada app.
- **Seguridad**: DOMPurify actualizado a la 3.5.1.
