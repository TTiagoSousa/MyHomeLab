v2.10.1 — NetBird vuelve a conectarse

### Correcciones
- **Conectar NetBird**: un token al que NetBird no deja leer su propio usuario (`/api/users/current`) ya no impide la conexión; la prueba pasa a ser leer los peers. Una petición rechazada dice qué permiso falta (el rol Admin del usuario de servicio en Team → Service Users), en vez de hablar siempre de cambios.
