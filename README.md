# Modo Torneo

Aplicación Android para consultar jornadas, partidos y posiciones de un torneo universitario. Los participantes consultarán el torneo y el organizador registrará resultados. Las consultas usarán una copia local cuando el usuario se quede sin conexión.

**Equipo:** Luis, José y Dayron.

## Estructura del repositorio

| Ruta | Contenido |
| --- | --- |
| `mobile/` | App React Native con Expo y TypeScript. Guarda los datos en SQLite y la sesión en el Keystore del dispositivo. |
| `backend/` | API con FastAPI y Python, acceso a PostgreSQL e imagen Docker. |
| `compose.yaml` | Servicios locales de FastAPI y PostgreSQL. |
| `compose.prod.yaml` y `deploy/` | Despliegue en producción (API, PostgreSQL y proxy HTTPS). |
| `docs/` | Arquitectura, pruebas, despliegue, contrato de la API y demás documentación. Ver el índice más abajo. |

## Arranque local

Se necesita Docker con Compose, Node.js 24 y npm. Para probar la app, usa un emulador Android o un teléfono con Expo Go compatible con el SDK del proyecto.

### 1. Ejecutar FastAPI y PostgreSQL

Desde la raíz del repositorio, en PowerShell:

```powershell
Copy-Item .env.example .env
docker compose up --build -d
docker compose ps
Invoke-RestMethod http://localhost:8000/health
```

El endpoint `/health` consulta PostgreSQL y devuelve `{"status":"ok"}` cuando ambos servicios están disponibles. La documentación interactiva está en [Swagger local](http://localhost:8000/docs). Si ya tienes un archivo `.env`, conserva tus valores. Para detener el entorno, usa `docker compose down`. El volumen conserva los datos de PostgreSQL.

### 2. Ejecutar Expo

Desde la raíz del repositorio, en otra terminal de PowerShell:

```powershell
Set-Location mobile
Copy-Item .env.example .env
npm ci
npm start
```

- **Emulador Android.** Usa `http://10.0.2.2:8000` como `EXPO_PUBLIC_API_URL` y pulsa `a` en la terminal de Expo.
- **Teléfono Android.** Conecta el teléfono y la computadora a la misma red Wi-Fi. En `mobile/.env` usa la IP local de la computadora, por ejemplo `http://192.168.1.20:8000`, y abre el QR con Expo Go. Si cambias la URL, reinicia Expo. Si PowerShell bloquea `npm.ps1`, usa `npm.cmd`.

- **Compilación de entrega.** `EXPO_PUBLIC_API_URL` debe ser el origen HTTPS público (por ejemplo `https://api.ejemplo.com`), sin `/api/v1` ni credenciales: la app añade `/api/v1` una vez y rechaza URLs `http` fuera del modo de desarrollo. Cada solicitud tiene un tiempo de espera de 8 segundos.

En la pantalla inicial, pulsa **Comprobar conexión**. Si cambias `API_PORT` en el archivo raíz `.env`, actualiza el puerto en las URLs de prueba.

## Verificaciones de la base

### Migraciones de PostgreSQL

Después de construir los contenedores, aplica el esquema desde la raíz:

```powershell
docker compose exec api alembic upgrade head
docker compose exec api alembic current
docker compose exec api python -m unittest discover -s tests -v
```

La revisión inicial es `0001`. Repetir `upgrade head` conserva los datos y omite las revisiones aplicadas. Al incorporar migraciones desde Git, reconstruye la imagen con `docker compose up --build -d` antes de aplicarlas. Las pruebas revierten sus inserciones.

El esquema contiene usuarios y roles, sesiones con hashes de token, torneos, miembros, equipos inscritos, jornadas y partidos. Las claves foráneas compuestas garantizan que los equipos de un partido y su jornada pertenezcan al mismo torneo. El resultado queda en el partido, con ambos goles nulos mientras está programado y dos valores entre 0 y 99 cuando finaliza. La clasificación se calcula desde esos resultados en las consultas del torneo.

Las fechas se almacenan con `timestamptz` y la API las serializará en UTC conforme al [contrato](docs/api/openapi.yaml). Versiones y revisiones empiezan en 1. La issue #5 deberá incrementarlas dentro de la transacción que confirme un marcador.

Para crear una migración, ejecuta `docker compose exec api alembic revision -m "descripcion"` y copia el archivo generado desde el contenedor a `backend/migrations/versions/`. Edita sus operaciones, reconstruye la imagen y aplica `upgrade head`.

En una base desechable, `alembic downgrade base` permite verificar la reversión. Elimina las tablas y sus datos. Los datos se conservan al ejecutar `docker compose down` y levantar el proyecto con el mismo volumen.

- **API y base de datos.** Consulta `/health` y verifica el estado `ok`.
- **Interrupción y recuperación.** Ejecuta `docker compose stop api` y comprueba que la app informa el fallo. Ejecuta `docker compose start api` y vuelve a comprobar la conexión.
- **Tipos de TypeScript.** Desde `mobile/`, ejecuta `npm run typecheck`.

## Cómo avanzar en equipo

### Consultas del torneo

Con un token Bearer vigente, el backend expone cinco consultas bajo `/api/v1`:

| Ruta GET | Respuesta |
| --- | --- |
| `/torneos` | Torneos a los que pertenece la cuenta, ordenados por nombre e ID. |
| `/torneos/{torneo_id}/calendario` | Jornadas por número y partidos por fecha e ID. Incluye jornadas vacías. |
| `/torneos/{torneo_id}/partidos/{partido_id}` | Detalle de un partido del torneo, con su versión y marcador. |
| `/torneos/{torneo_id}/tabla` | Clasificación de todos los equipos, incluidos los que todavía tienen cero partidos. |
| `/torneos/{torneo_id}/snapshot` | Torneo, equipos, jornadas, clasificación y fecha UTC para persistir en SQLite. |

Las consultas leen PostgreSQL y exigen pertenencia al torneo. Un torneo ajeno devuelve `404 TORNEO_NO_ENCONTRADO` y un partido ajeno al torneo indicado devuelve `404 PARTIDO_NO_ENCONTRADO`. Un catálogo sin torneos devuelve un arreglo vacío.

La clasificación cuenta solo partidos finalizados. Suma 3 puntos por victoria, 1 por empate y 0 por derrota. Ordena por puntos, diferencia de goles y goles a favor de mayor a menor, y después por código ascendente.

La descarga usa una transacción de solo lectura con aislamiento `REPEATABLE READ`. Los datos de una respuesta pertenecen a la misma vista de PostgreSQL, incluso si otro cliente cambia un resultado durante la descarga. Todos los instantes se serializan en UTC. Las consultas privadas utilizan `Cache-Control: no-store`.

Las pruebas de `backend/tests/test_tournaments.py` comprueban permisos y su retirada, respuestas vacías, orden de catálogo y calendario, acumulación de resultados, puntuación y desempates, fechas UTC y concurrencia de la descarga. También verifican que los fallos de PostgreSQL devuelvan errores sin datos internos y que las consultas se recuperen al restablecer la comunicación. La carga de datos de demostración corresponde a la issue #15.

### Registro y corrección de marcadores

Un organizador que pertenece al torneo puede enviar `PUT /api/v1/torneos/{torneo_id}/partidos/{partido_id}/resultado` con su token Bearer y este cuerpo:

```json
{"goles_local": 3, "goles_visitante": 1, "version_esperada": 1}
```

Los goles deben ser enteros entre 0 y 99 y la versión esperada un entero positivo tomado del detalle del partido. Se rechazan booleanos, cadenas, valores nulos y fracciones. Un participante recibe `403 PERMISO_DENEGADO`; un torneo ajeno o un partido de otro torneo reciben el `404` correspondiente.

El backend bloquea primero el torneo, comprueba y mantiene bloqueados el rol y la pertenencia del organizador, y después bloquea el partido para guardar el resultado dentro de una sola transacción. Si se retiró el permiso mientras la petición esperaba, rechaza la escritura. Confirma el estado `finalizado`, ambos goles, la fecha UTC de modificación, el incremento de versión del partido y el de revisión del torneo. Responde `200` con `partido` y `revision_torneo` únicamente después de confirmar la transacción. No requiere una migración adicional.

Un reintento con el mismo marcador finalizado devuelve el estado confirmado sin alterar la fecha ni incrementar versiones, aunque conserve la versión anterior al primer envío. Si los goles son distintos y la versión esperada ya no coincide, devuelve `409 CONFLICTO_VERSION` sin modificar datos. Para corregir el marcador, consulta de nuevo el detalle y envía su versión vigente. La clasificación se calcula desde el resultado actual de cada partido, por lo que una corrección no duplica puntos ni partidos jugados.

Las pruebas de `backend/tests/test_results.py` comprueban registro, corrección, reintentos, validación, retirada de permisos entre la autorización inicial y la escritura, envíos concurrentes, rollback y visibilidad desde otra cuenta. Verifican que rol y pertenencia se mantengan bloqueados hasta la confirmación y simulan un fallo en la llamada a `commit` para comprobar que no se comunica un éxito sin confirmar. La escritura garantiza el cierre de la conexión incluso si falla la confirmación, para liberar sus bloqueos y recursos.

La pantalla móvil se integra en la issue #14: después de un `200` válido debe descargar un snapshot para actualizar SQLite. Si falla esa descarga, debe informar que el marcador se guardó y que la copia local sigue pendiente. Si no recibe confirmación del envío, debe conservar los datos locales y comunicar que el resultado no se confirmó.

### Repositorio local de torneos

`mobile/src/data/local/` usa Expo SQLite con un archivo persistente `modo-torneo.db`. La migración inicial se aplica una vez con `PRAGMA user_version = 1`. Las transacciones conservan la copia anterior y su fecha si falla una descarga o cambia la sesión durante el guardado.

Las issues #10, #11 y #12 pueden integrar la fuente local a través de `getLocalStorage`, exportado desde `mobile/src/data/local/index.ts`:

```typescript
const storage = await getLocalStorage();
const repository = storage.openAccount(sesion.usuario.id);

// Después de confirmar las respuestas de la API para esa sesión:
await repository.saveCatalog(respuestaTorneos);
await repository.saveSnapshot(respuestaSnapshot);

// Consultas disponibles incluso sin red:
const torneos = await repository.listTournaments();
const datosDescargados = await repository.getTournament(torneoId);
const equipos = await repository.getTeams(torneoId);
const calendario = await repository.getCalendar(torneoId);
const partido = await repository.getMatch(torneoId, partidoId);
const tabla = await repository.getStandings(torneoId);
```

Conserva el mismo handle `repository` durante la sesión. Abre uno nuevo después de restaurar o cambiar la sesión. Los handles previos se invalidan, incluso si la nueva sesión usa la misma cuenta. Una respuesta tardía debe utilizar el handle con el que se inició la solicitud para que se rechace si la sesión cambió.

Al cerrar sesión, usa `await repository.clearAccount()` para bloquear inmediatamente el handle y borrar sus datos. `storage.deactivateAccount()` bloquea los handles conservando la copia, por ejemplo cuando vence el permiso local. SecureStore y la política de vigencia se integran en la issue #10.

`saveCatalog` recibe el catálogo completo confirmado por el servidor. Si desaparece un torneo de ese catálogo, se elimina su copia local para la cuenta. `invalidateTournament(torneoId)` permite hacer lo mismo al recibir `404 TORNEO_NO_ENCONTRADO`.

El catálogo puede incluir torneos pendientes de descargar. `listTournaments()` devuelve `generado_en: null` para esos torneos y `getTournament()` devuelve `null` hasta que exista una descarga completa. La revisión y fecha del snapshot guardado se consultan desde `getTournament()`. `saveSnapshot()` devuelve `saved`, `older-revision` o `older-timestamp` (una descarga anterior de la misma revisión). Los UUID se normalizan a minúsculas para conservar su identidad. Las respuestas inválidas se rechazan antes de persistirse.

Para verificar el repositorio local, desde `mobile/` ejecuta:

```powershell
npm run typecheck
npm run test:local
```

Las pruebas usan SQLite real de Node.js 24 y verifican reapertura del archivo, rollback, aislamiento entre cuentas, cambio de sesión y actualizaciones. La prueba de la APK en Android se registra en la issue #18.

### Autenticación del backend

El backend expone `POST /api/v1/auth/login`, `GET /api/v1/auth/session` y `DELETE /api/v1/auth/session` según el [contrato OpenAPI](docs/api/openapi.yaml). Las contraseñas se guardan con Argon2id y los tokens opacos se guardan como hashes SHA-256. Las sesiones duran siete días y la validación devuelve un plazo offline de hasta 48 horas, limitado por el vencimiento online.

Después de migrar la base, puedes crear una cuenta local con una contraseña introducida de forma interactiva:

```powershell
docker compose exec api python -m app.create_user --correo organizador@example.com --nombre Organizador --rol organizador
```

Para cargar el torneo de demostración completo (4 equipos, 3 jornadas con partidos finalizados y programados, y cuentas `organizador` y `participante` inscritas sin contraseñas en el código fuente), ejecuta:

```powershell
docker compose exec api python -m app.seed_demo
```

El detalle de equipos, jornadas, IDs y verificación por API está documentado en [docs/TORNEO_DEMO.md](docs/TORNEO_DEMO.md).

Para importar equipos y calendarios de competiciones reales (Premier League, LaLiga, Champions League y otras del plan gratuito de football-data.org), usa `python -m app.import_football_data`. La clave se guarda solo en `.env`. Los pasos, la cobertura y las condiciones de uso están en [docs/FOOTBALL_DATA.md](docs/FOOTBALL_DATA.md).

Las credenciales de PostgreSQL se configuran mediante las variables de `.env.example`. Los tokens se generan aleatoriamente y este mecanismo funciona sin clave JWT. El usuario debe pertenecer al torneo mediante `torneo_miembros` para consultar sus datos. La carga del torneo y sus miembros corresponde a la issue #15.

Las consultas comprueban la pertenencia mediante `ensure_tournament_member` desde `app.auth`, dentro de la misma transacción que lee los datos. El registro de marcadores utiliza `require_tournament_organizer` y vuelve a comprobar y bloquear rol y pertenencia con `ensure_tournament_organizer` dentro de la transacción de escritura. Los controles devuelven 404 para un torneo ajeno y 403 para un participante que intenta escribir. La validación de sesión diferencia token inválido o revocado de sesión expirada.

Para ejecutar las pruebas HTTP junto a las pruebas del esquema:

```powershell
docker compose exec api python -m pip install -r requirements-test.txt
docker compose exec api python -m unittest discover -s tests -v
```

Las pruebas crean cuentas y torneos temporales en PostgreSQL y los eliminan al terminar. El cierre offline en el teléfono se integra en la issue #10.

Las fechas de sesión se devuelven en UTC incluso si PostgreSQL utiliza otra zona horaria. La creación local valida el formato del correo antes de solicitar la contraseña.

El primer acuerdo entre los tres es el contrato de la API para usuarios, equipos, partidos y resultados. Con esos campos y respuestas definidos, el trabajo puede avanzar en tres frentes:

1. **Backend.** Autenticación, roles, migraciones y registro de marcadores.
2. **App móvil.** Navegación y pantallas de calendario, detalle, clasificación y registro.
3. **Datos locales y pruebas.** Persistencia en SQLite, actualización de datos, recuperación ante fallos y evidencias.

Trabajen en ramas por tarea y revisen en equipo los cambios al contrato antes de integrarlos.

## Torneos reales e imágenes

- **Torneos reales.** El backend importa equipos y calendarios de competiciones reales (Premier League, LaLiga y Champions League 2026/27) desde football-data.org. La app muestra la atribución exigida por el proveedor. Los marcadores no se importan: los registra el organizador. Ver [`docs/FOOTBALL_DATA.md`](docs/FOOTBALL_DATA.md).
- **Escudos.** Se muestran los escudos de los clubes con fines académicos; pertenecen a sus titulares y no deben usarse comercialmente.
- **Imágenes de la interfaz.** Las fotografías del inicio de sesión y de la lista de torneos fueron generadas con inteligencia artificial. Ver [`docs/IMAGENES.md`](docs/IMAGENES.md).

## Documentación

| Tema | Documento |
| --- | --- |
| Arquitectura, flujos, sesión y estrategia offline | [`docs/arquitectura.md`](docs/arquitectura.md) |
| Pruebas de supervivencia P01 a P10 y evidencias | [`docs/pruebas.md`](docs/pruebas.md) |
| Contrato de la API | [`docs/api/openapi.yaml`](docs/api/openapi.yaml) |
| Despliegue en AWS | [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md) |
| Compilación de la APK | [`docs/COMPILACION_APK.md`](docs/COMPILACION_APK.md) |
| Cuentas y torneo de demostración | [`docs/TORNEO_DEMO.md`](docs/TORNEO_DEMO.md) |
| Enunciado de la actividad | [`docs/ACTIVIDAD_BEYOND_THE_BROWSER.md`](docs/ACTIVIDAD_BEYOND_THE_BROWSER.md) |

La APK firmada está en [GitHub Releases](https://github.com/DayronQV/App-Modo-Torneo/releases/latest).
