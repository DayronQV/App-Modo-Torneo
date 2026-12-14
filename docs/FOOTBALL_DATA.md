# Torneos reales desde football-data.org (Issue #34)

El backend puede importar equipos y calendarios de competiciones reales desde [football-data.org](https://www.football-data.org/) a PostgreSQL con `backend/app/import_football_data.py`. La app móvil no cambia: sigue hablando solo con nuestra API y guardando la copia en SQLite. Los marcadores no se importan: el organizador los registra con `PUT .../resultado` (regla 4 de `AGENTS.md`).

## Cobertura del plan gratuito (verificada el 13 de diciembre de 2026)

Se comprobó con una clave gratuita real y `GET /v4/competitions`.

| Código | Competición | Temporada actual |
| --- | --- | --- |
| `CL` | UEFA Champions League | 2026/27 |
| `PL` | Premier League | 2026/27 |
| `PD` | Primera División (LaLiga) | 2026/27 |
| `BL1` | Bundesliga | 2026/27 |
| `SA` | Serie A | 2026/27 |
| `FL1` | Ligue 1 | 2026/27 |
| `ELC` | Championship | 2026/27 |
| `DED` | Eredivisie | 2026/27 |
| `PPL` | Primeira Liga | 2026/27 |
| `BSA` | Campeonato Brasileiro Série A | 2026 |
| `WC` | FIFA World Cup | 2026 |
| `EC` | European Championship | 2024 |

La web oficial indica 12 competiciones (las de arriba). La respuesta de `/competitions` también listó `CLI` (Copa Libertadores) y su calendario respondió `200` con la clave gratuita, pero no figura en la página oficial del plan, así que no se debe depender de ella.

- **Temporadas accesibles.** La clave gratuita leyó la temporada actual y las anteriores `2024` y `2023` de la Premier League. Pedir la `2022` de la Premier League o la `2022` del Mundial devolvió `403` (fuera del plan). En la práctica el plan cubre la temporada actual y unas pocas anteriores, no el histórico completo. Los metadatos de cada competición listan temporadas mucho más antiguas, pero sus partidos no se pueden descargar.
- **Límite de pedidos.** 10 por minuto en el plan gratuito (30 en Standard y 60 en los superiores). Sin clave, 100 por día y solo las listas de áreas y competiciones. Las respuestas incluyen `X-RequestCounter-Reset` (segundos hasta reiniciar el minuto) y `x-requests-available-minute` (pedidos que quedan). El importador usa esos encabezados para esperar, deja al menos 6,5 s entre pedidos y reintenta hasta 2 veces un `429` respetando la espera indicada.
- **Retraso de los marcadores.** La página de precios indica «Scores delayed» y «Schedules delayed» en el plan gratuito, y marcadores en vivo desde el plan de 12 €/mes. No se midió el retraso exacto, porque no importamos marcadores. Los partidos se importan siempre como `programado`.
- **Pedidos por importación.** Uno solo: `GET /v4/competitions/{código}/matches?season={año}` ya trae equipos, jornadas y fechas.

## Condiciones de uso

Resumen de los [términos](https://www.football-data.org/client/register), la [página de precios](https://www.football-data.org/pricing) y las [políticas de la API](https://docs.football-data.org/general/v4/policies.html). No es asesoría legal.

- **Atribución obligatoria.** Hay que mostrar «Football data provided by the Football-Data.org API» en la app o en el sitio (pie de página, «acerca de» u otro lugar visible).
  La app lo cumple con el componente `DataAttribution` (`mobile/src/components/`), un texto pequeño, sin enlace, al final de la lista de torneos, el calendario, la tabla y el detalle del partido. Se muestra en todos los torneos, porque la app no registra el origen de cada uno, y también en los estados de carga, error y sin conexión.
- **Una clave por aplicación.** La clave identifica una sola aplicación y debe mantenerse confidencial. No puede guardarse en repositorios de código abierto. Por eso solo vive en `.env` y como variable de entorno.
- **Tras cancelar la cuenta**, no se permite seguir mostrando los datos obtenidos (calendarios, resultados, tablas).
- **Escudos y logotipos** son propiedad de sus titulares y requieren su permiso. El equipo decidió mostrarlos en esta demostración académica; no deben usarse con fines comerciales. Ver «Escudos de los equipos».
- **Uso razonable.** Un uso continuamente excesivo puede provocar la cancelación del servicio. El importador es manual y hace un pedido por ejecución.
- Sin garantía de exactitud ni de disponibilidad. Los términos no distinguen expresamente uso comercial y no comercial para el plan gratuito. Nuestro uso es una demostración académica.

## Importar un torneo

1. Pega tu clave en el `.env` de la raíz (el archivo no se sube a Git):

   ```text
   FOOTBALL_DATA_API_KEY=tu-clave
   ```

2. Recrea la API para que lea la variable y aplica las migraciones si hace falta:

   ```powershell
   docker compose up -d api
   docker compose exec api alembic upgrade head
   ```

3. Importa una competición y temporada (año de inicio). Las cuentas deben existir (demo o creadas con `app.create_user`). El importador nunca crea cuentas ni contraseñas:

   ```powershell
   docker compose exec api python -m app.import_football_data --competicion PL --temporada 2025 --incluir-demo
   docker compose exec api python -m app.import_football_data --competicion PD --temporada 2025 --miembro persona@example.com
   ```

Opciones: `--miembro CORREO` (repetible), `--incluir-demo` (añade `organizador@modotorneo.ec` y `participante@modotorneo.ec`) y `--sin-guardar` (descarga y muestra el resumen sin escribir en la base). Si no pasas miembros, el torneo se carga pero ninguna cuenta lo ve; repite el comando con `--miembro` para añadirlas.

## Qué se carga y cómo se repite sin duplicar

- **Torneo.** Nombre como «Premier League 2025/2026», zona horaria `America/Guayaquil`, revisión 1.
- **Equipos.** Nombre corto y código de tres letras del proveedor (`ARS`, `CHE`). Si faltan o se repiten, se genera un código único. También guardan la URL del escudo (`escudo_url`).
- **Jornadas y partidos.** La jornada es la `matchday` del proveedor. Todos los partidos entran como `programado`, goles nulos y `version` 1, aunque el proveedor ya los marque como terminados. Se omiten (y se informa) los partidos sin equipos definidos, sin fecha o sin jornada, por ejemplo las eliminatorias que aún no tienen rivales.
- **Identificadores deterministas.** Cada torneo, equipo y partido usa un UUID v5 derivado de competición, temporada e id del proveedor. El torneo de demostración (`10000000-…`) no se toca.
- **Repetir la importación.** Los equipos y partidos existentes no se duplican. Un partido `programado` con `version` 1 solo actualiza su hora de inicio si el proveedor la cambió. Un partido con marcador confirmado (`finalizado` o `version` mayor que 1) no se modifica. Si algo cambió (incluido un escudo nuevo o distinto), sube la `revision` del torneo para que la app vuelva a descargarlo.
- **Seguridad de la clave.** Solo se lee de `FOOTBALL_DATA_API_KEY`. No aparece en mensajes de error ni en la salida, y el cliente rechaza las redirecciones para no enviarla a otro servidor.

## Escudos de los equipos

- **Solo la URL.** El importador guarda el campo `crest` del proveedor en `equipos.escudo_url`. Nunca descarga ni copia las imágenes al repositorio. Solo acepta URLs `https://` del host `crests.football-data.org`; cualquier otra se descarta (queda `NULL`). Si el proveedor deja de enviar el escudo, se conserva el que ya estaba guardado.
- **Contrato.** El equipo del snapshot trae `escudo_url` (cadena o `null`). Es un campo aditivo y opcional.
- **En la app.** La imagen se carga desde la CDN de football-data (PNG o SVG) y se guarda en el disco del teléfono. Al descargar un torneo la app precarga los escudos, así que después se ven sin conexión. Sin URL, mientras carga o si falla, se muestra el escudo genérico.
- **Torneos importados antes de este cambio** no tienen escudos: hay que aplicar la migración (`alembic upgrade head`) y volver a ejecutar el importador de cada torneo. No duplica nada ni toca marcadores confirmados.
- **Titularidad.** Los escudos son propiedad de sus clubes. El equipo decidió usarlos en esta demostración académica y no deben usarse con fines comerciales.

## Pendiente fuera de esta issue

- Comprobar de punta a punta con la app: importar, descargar el torneo y registrar un marcador desde el móvil.
- Marcadores en vivo e importación periódica siguen fuera de alcance.
