v2.9.0 — Instalaciones de noche sin preguntas

### Novedades
- **Instalar lo que está en Ready to update a las 03:00**: una plantilla de workflow nueva toma, todas las noches a las 03:00, las actualizaciones en Ready to update, una a una (apps y el host Proxmox), y las instala sin preguntar: comprobaciones hasta las 06:00 (ninguna otra instalándose, espacio libre; sin aprobaciones extra para major, kernel o versión nueva de Proxmox VE), snapshot, instalar y verificar. Lo que pase de las 06:00 queda para la noche siguiente y el host Proxmox nunca se reinicia.
- **Si la actualización falla: Failed**: una opción nueva en los pasos Comprobaciones e Instalar y verificar. Una comprobación fallida, o un problema en la instalación (snapshot fallido, instalación que no avanzó, verificación con problemas), pone la actualización en Failed con el motivo y un aviso, en vez de Waiting for reply. Para intentarlo otra vez, vuelve a ponerla en Ready to update.
- **Las columnas que faltan vuelven**: crear un workflow desde una plantilla vuelve a crear las columnas de actualizaciones que necesita (como Failed) al final de su sección, con su nombre y color de origen.

### Correcciones
- **Nombre más claro**: la opción nueva se llama "Si la actualización falla", para no confundirse con el "Si falla" genérico de cada paso.
