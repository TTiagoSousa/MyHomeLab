v2.17.0 — Notificaciones a tu medida, desde los workflows

### Novedades
- **Quitar con una X**: todos los avisos tienen una X. Un problema que sigue no vuelve en cada comprobación: solo reaparece si cambia (p. ej. más sectores pendientes) o si pasa y vuelve a ocurrir. "Quitar todos" limpia la lista de una vez; los que esperan una decisión tuya se quedan.
- **De dónde viene**: cada aviso dice qué workflow lo abrió, con un botón para abrirlo.
- **Notificar también cierra**: el paso Notificar abre o cierra un aviso por su clave, para que un workflow avise cuando algo falla y cierre el aviso cuando se resuelve.
- **Workflow "Discos con problemas"**: cada hora, un paso Proxmox "Salud de los discos" abre un aviso por disco, pool ZFS o storage con problema ("17 sectores pendientes.") y lo cierra cuando pasa. Se crea y se activa solo si tienes servidores Proxmox.
- **Final de las actualizaciones**: el "Instalado: …" y el "Falló: …" pasan a venir del paso Instalar de las actualizaciones ("Avisar al final", activado por defecto).

### Correcciones
- **Dongle Zigbee**: el aviso "Home Assistant no está conectado" se cierra solo cuando Home Assistant vuelve a conectarse.
