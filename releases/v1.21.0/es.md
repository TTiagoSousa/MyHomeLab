v1.21.0 — Documentos en carpetas, cron jobs de Gmail y apps personalizadas

### Cambios
- **Documentos en carpetas**: se acabaron las "Automáticas" y los mapas. Los documentos están en tus carpetas (carpetas dentro de carpetas, sin límite) o fuera de ellas. Arrastra documentos y carpetas para moverlos o cambiar el orden. Los mapas que había pasan a ser documentos tuyos.
- **Borrar todos los documentos**: en ⋯ borras todos los documentos y carpetas para empezar de nuevo, tras escribir la palabra de confirmación.
- **Cron jobs de Gmail**: cada cuenta tiene tres — escribir sus reglas en un documento a elegir, el resumen de los emails del día en Notificaciones, y las propuestas de reglas (la frecuencia que tenías pasa ahí).
- **App personalizada**: en Apps conectadas → + App personalizada das el nombre, la dirección, el servidor y el CT/VM. MyHomeLab la vigila y, si cae, el agente descubre por qué y arregla lo que los documentos de la app permiten.
- **Servicios que caen**: sin que mires, el agente ya puede encender o reiniciar el CT/VM, el servicio o el contenedor. Lo demás sigue esperando tu sí.
- **Borrar Done y Cancelled**: en los ajustes de un proyecto borras de una vez las tareas cerradas (en las actualizaciones, también la actualización y su registro).
- **Tareas**: ya nada crea tareas solo. Las preguntas de los agentes van a Notificaciones → Te necesita, y los agentes solo añaden u ordenan tareas cuando tiene sentido.

### Correcciones
- Un comando sin ti mirando con un salto de línea podía colar un segundo comando; y los objetivos del sistema (como poweroff) ahora se rechazan.
