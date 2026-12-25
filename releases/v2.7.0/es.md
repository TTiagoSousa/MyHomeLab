v2.7.0 — Apps de GitHub y del dongle Zigbee SONOFF

### Novedades
- **App de GitHub**: conecta una cuenta de GitHub con un token personal en Apps conectadas. Los workflows ganan un paso GitHub (issues, pull requests, repositorios) y un disparador que arranca cuando se abre una issue nueva, para que las issues lleguen solas al tablero de un proyecto.
- **App del dongle Zigbee SONOFF**: conecta un SONOFF Dongle-M por la dirección y la contraseña. Su página muestra si está en línea, si Home Assistant / Zigbee2MQTT está conectado, las versiones del firmware y las últimas notificaciones. El asistente de Casa inteligente también puede leerlo, y nunca se cambia nada en el dongle.
- **Dongle en los workflows**: un paso SONOFF Dongle de solo lectura y la plantilla "Ping del dongle Zigbee", que hace ping a cada dongle cada 10 minutos y te avisa cuando cae o cuando Home Assistant lo pierde.
- **Ping por app**: el paso Ping tiene un modo nuevo, "Apps elegidas", que hace ping a todas las apps de un tipo o solo a las que elijas.
- **Estructura**: las apps de la casa (como el dongle) ahora tienen el punto verde o rojo de los workflows de Ping.
- **Copias de seguridad**: se eliminan las copias propias de MyHomeLab; el contenedor queda con las copias de Proxmox / PBS.
- **App Android**: páginas Hoy, Calendario y Tareas en el menú lateral, para marcar y añadir tareas y crear eventos.
