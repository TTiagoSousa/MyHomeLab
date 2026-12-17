v2.1.1 — Reglas de correo con tiempos cortos, workflows más seguros y espejo en espera

### Correcciones
- **Reglas de correo**: una regla puede archivar solo pasados 30 minutos, 1, 4 o 6 horas. Cada vuelta archiva los correos de la regla que siguen en la bandeja de entrada y ya tienen esa edad, como máximo 200 por regla.
- **Workflows**: «Uno a la vez» espera también a las ejecuciones paradas o en estudio; los fallos breves de la base de datos se reintentan en lugar de fallar la ejecución; los pasos que se pueden repetir se reanudan tras un reinicio; Cancelar detiene de verdad el paso del agente; cada paso tiene «Si falla: parar / continuar»; un disparo horario perdido por más de 30 minutos (ajustable) se salta en vez de ejecutarse a cualquier hora; las pruebas de pasos cuentan para los límites de gasto de la IA.
- **Actualizaciones de las apps**: el workflow usa ahora «Abrir las nuevas» para todas las apps, así que una app que falle ya no detiene a las demás. La ventana de instalación es 02:00–06:00 y el agente que revisa la lista solo se ejecuta si la columna tiene tarjetas.
- **Backups**: un espejo restaurado arranca en espera y no hace nada por su cuenta (workflows, reglas de correo, instalaciones, sincronizaciones, backups) hasta que lo actives en Admin → Instancia. La comprobación del backup antes de instalar solo mira el servidor Proxmox de la propia actualización.
- **Proyectos**: se rechazan los temporizadores de columnas que moverían una tarjeta de un lado a otro sin fin.
- **Restablecer todo**: se bloquea tras 5 contraseñas erróneas en 15 minutos, y mientras haya una conversación, un backup o una sincronización en curso.
- **Correo**: cambiar de carpeta rápido ya no muestra la lista equivocada, una cuenta que falla una vez se reintenta en «Cargar más», las imágenes bloqueadas ya no sirven para saber que abriste el correo, y los adjuntos demasiado grandes se rechazan enseguida.
- **Suscripciones del calendario**: se rechazan las direcciones internas del servidor, los archivos se limitan a 5 MB durante la descarga, solo se escriben los eventos que cambiaron y la dirección se guarda cifrada.
- **Seguridad**: límites de peticiones para todo el sitio y para el inicio de sesión, las versiones 0.x cuentan como salto mayor, y bibliotecas actualizadas (body-parser, multer, follow-redirects y otras).
