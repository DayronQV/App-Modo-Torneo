# Reglas de trabajo de Modo Torneo

**Contexto del proyecto.** Al empezar, lee `README.md` para conocer Modo Torneo y `docs/ACTIVIDAD_BEYOND_THE_BROWSER.md` para entender los requisitos de la actividad. En cada tarea, vuelve a consultar solo las secciones que el cambio afecte.

1. **Respetar la estructura.** La app Expo va en `mobile/`, FastAPI en `backend/` y la documentación en `docs/`. Docker Compose levanta la API y PostgreSQL.
2. **Coordinar los cambios de la API.** Si cambias un endpoint, un campo o una respuesta, actualiza el contrato y avisa al equipo para que móvil y backend sigan siendo compatibles.
3. **Preservar la consulta offline.** Después de la primera descarga, el calendario, el detalle de los partidos y la tabla deben abrir desde SQLite aunque falle la conexión. Si una actualización falla, conserva los datos guardados y muestra cuándo se actualizaron por última vez.
4. **Confirmar marcadores en el servidor.** Solo el organizador puede registrarlos. FastAPI valida su permiso y la app muestra el éxito después de recibir la confirmación.
5. **Cuidar lo que se sube al repositorio.** Se versionan `.env.example` y los archivos de dependencias. Las credenciales, los archivos `.env` reales y los mockups privados quedan fuera.
6. **Trabajar por tarea y verificar el cambio.** Usar ramas cortas. Para cambios en móvil, ejecutar `npm run typecheck`. Para cambios en la API, probar el endpoint afectado. Si el cambio toca la conectividad, comprobar tanto la pérdida de Internet como la caída del backend.
7. **Integrar cada cambio mediante un PR hacia `main`.** Para cada issue o cambio, crear una rama desde `main` actualizada y abrir un PR con destino a `main`. Los commits se hacen únicamente en la rama de trabajo.
   Si el PR completa una issue, escribe `Closes #número` en su descripción para que GitHub la cierre al fusionar. Para un avance parcial, usa `Refs #número`.
