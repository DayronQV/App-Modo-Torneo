# Modo Torneo

Aplicación Android para consultar jornadas, partidos y posiciones de un torneo universitario. Los participantes consultarán el torneo y el organizador registrará resultados. Las consultas usarán una copia local cuando el usuario se quede sin conexión.

**Equipo:** Luis, José y Dayron.

## Estructura del repositorio

| Ruta | Contenido |
| --- | --- |
| `mobile/` | App React Native con Expo y TypeScript. SQLite y SecureStore se integrarán al implementar los flujos de datos y sesión. |
| `backend/` | API con FastAPI y Python, acceso a PostgreSQL e imagen Docker. |
| `compose.yaml` | Servicios locales de FastAPI y PostgreSQL. |
| `docs/ACTIVIDAD_BEYOND_THE_BROWSER.md` | Requisitos, pruebas y entregables de la actividad. |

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

El esquema contiene usuarios y roles, sesiones con hashes de token, torneos, miembros, equipos inscritos, jornadas y partidos. Las claves foráneas compuestas garantizan que los equipos de un partido y su jornada pertenezcan al mismo torneo. El resultado queda en el partido, con ambos goles nulos mientras está programado y dos valores entre 0 y 99 cuando finaliza. La clasificación se calculará desde esos resultados en la issue #4.

Las fechas se almacenan con `timestamptz` y la API las serializará en UTC conforme al [contrato](docs/api/openapi.yaml). Versiones y revisiones empiezan en 1. La issue #5 deberá incrementarlas dentro de la transacción que confirme un marcador.

Para crear una migración, ejecuta `docker compose exec api alembic revision -m "descripcion"` y copia el archivo generado desde el contenedor a `backend/migrations/versions/`. Edita sus operaciones, reconstruye la imagen y aplica `upgrade head`.

En una base desechable, `alembic downgrade base` permite verificar la reversión. Elimina las tablas y sus datos. Los datos se conservan al ejecutar `docker compose down` y levantar el proyecto con el mismo volumen.

- **API y base de datos.** Consulta `/health` y verifica el estado `ok`.
- **Interrupción y recuperación.** Ejecuta `docker compose stop api` y comprueba que la app informa el fallo. Ejecuta `docker compose start api` y vuelve a comprobar la conexión.
- **Tipos de TypeScript.** Desde `mobile/`, ejecuta `npm run typecheck`.

## Cómo avanzar en equipo

### Autenticación del backend

El backend expone `POST /api/v1/auth/login`, `GET /api/v1/auth/session` y `DELETE /api/v1/auth/session` según el [contrato OpenAPI](docs/api/openapi.yaml). Las contraseñas se guardan con Argon2id y los tokens opacos se guardan como hashes SHA-256. Las sesiones duran siete días y la validación devuelve un plazo offline de hasta 48 horas, limitado por el vencimiento online.

Después de migrar la base, puedes crear una cuenta local con una contraseña introducida de forma interactiva:

```powershell
docker compose exec api python -m app.create_user --correo organizador@example.com --nombre Organizador --rol organizador
```

Las credenciales de PostgreSQL se configuran mediante las variables de `.env.example`. Los tokens se generan aleatoriamente y este mecanismo funciona sin clave JWT. El usuario debe pertenecer al torneo mediante `torneo_miembros` para consultar sus datos. La carga del torneo y sus miembros corresponde a la issue #15.

Los endpoints de torneos de las issues #4 y #5 deben usar `require_tournament_member` y `require_tournament_organizer` desde `app.auth`. Devuelven 404 para un torneo ajeno y 403 si un participante intenta escribir. La validación de sesión diferencia token inválido o revocado de sesión expirada.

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

## Trabajo pendiente

Quedan por integrar la autenticación en el móvil, la persistencia offline, las consultas del torneo y el registro de resultados. La elección del alojamiento, la APK de entrega y las evidencias P01 a P10 se completarán después de implementar esos flujos. Consulta el [enunciado completo](docs/ACTIVIDAD_BEYOND_THE_BROWSER.md).
