# Despliegue en producción (Issue #16)

Guía para alojar la API de **Modo Torneo** y PostgreSQL en un único VPS Linux (Amazon EC2, Ubuntu 24.04) con HTTPS, de modo que la APK de entrega (issue #17) se conecte desde cualquier red.

## Arquitectura y decisiones

```text
Internet ──443/80──▶ Caddy (proxy) ──▶ FastAPI (api:8000) ──▶ PostgreSQL (db:5432)
                       HTTPS auto        solo red interna       solo red interna
```

- **Una sola instancia EC2 con Docker Compose.** API, PostgreSQL y proxy corren en `compose.prod.yaml`. Es la opción más simple y barata para una demostración académica; una base gestionada (RDS) añadiría costo y configuración sin aportar a este alcance.
- **Caddy** termina HTTPS y obtiene y renueva solo el certificado de Let's Encrypt. Reenvía sin cambios `GET /health` (raíz) y las rutas de negocio bajo `/api/v1`.
- **Dirección estable sin comprar dominio.** Se asocia una IP elástica a la instancia y se usa un nombre [sslip.io](https://sslip.io/) derivado de ella, por ejemplo `203-0-113-10.sslip.io` (la IP de ejemplo es de documentación). El nombre se define en `PUBLIC_HOST`; si más adelante hay un dominio propio, solo se cambia esa variable.
- **Persistencia y reinicio.** Los datos de PostgreSQL viven en el volumen con nombre `postgres-data`; los certificados, en `caddy-data`. Todos los servicios usan `restart: unless-stopped` y Docker arranca con el sistema, así que todo vuelve tras reiniciar la instancia.
- **Costo.** Se usa una cuenta propia con créditos o capa gratuita de AWS. Las condiciones cambian: confirma el saldo, la elegibilidad y la vigencia en la consola de AWS antes de crear la instancia y verifica que cubran hasta la revisión del profesor. Una IP elástica sin asociar a una instancia en ejecución puede generar cargos: libérala si se elimina la instancia.

## Archivos

| Archivo | Para qué sirve |
| --- | --- |
| `compose.prod.yaml` | Stack de producción (no cambia `compose.yaml` de desarrollo). |
| `deploy/Caddyfile` | Configuración del proxy HTTPS. |
| `deploy/bootstrap-ubuntu.sh` | Instala Docker y Compose en la instancia. |
| `.env.prod.example` | Plantilla de variables. El `.env` real queda solo en el servidor. |

## Grupo de seguridad de EC2

| Dirección | Puerto | Origen | Motivo |
| --- | --- | --- | --- |
| Entrada | 80/TCP | `0.0.0.0/0` | Validación del certificado y redirección a HTTPS. |
| Entrada | 443/TCP | `0.0.0.0/0` | API por HTTPS. |
| Entrada | 22/TCP | Solo tu IP pública (`/32`) | Administración por SSH. |

No abras nada más. **PostgreSQL (5432) y el puerto 8000 de la API nunca se exponen**: no tienen `ports` en Compose y el grupo de seguridad no los permite. Si tu IP cambia, actualiza la regla de SSH.

## Despliegue paso a paso

1. **Instancia.** Crea una EC2 Ubuntu 24.04 pequeña con al menos 20 GB de disco, el grupo de seguridad anterior y un par de claves SSH. Asigna una **IP elástica** y asóciala a la instancia. Con esa IP calcula el nombre: `203.0.113.10` → `203-0-113-10.sslip.io`.
2. **Entrar, clonar y preparar.** Conéctate por SSH con tu clave. Las imágenes de Ubuntu de EC2 incluyen `git`:

   ```bash
   sudo install -d -o "$USER" -g "$USER" /opt/modo-torneo
   git clone https://github.com/DayronQV/App-Modo-Torneo.git /opt/modo-torneo
   cd /opt/modo-torneo
   sudo bash deploy/bootstrap-ubuntu.sh
   ```

   El script instala Docker Engine y el plugin Compose desde el repositorio oficial de Docker, los habilita al arrancar y deja listo `/opt/modo-torneo`. Es repetible. Cierra la sesión y vuelve a entrar para usar `docker` sin `sudo`, y regresa a `/opt/modo-torneo`.
3. **Rama.** El código de producción se toma de `main`. Confirma con `git branch --show-current` y `git pull --ff-only`.
4. **Variables.** Crea el `.env` real y restringe sus permisos:

   ```bash
   cp .env.prod.example .env
   chmod 600 .env
   nano .env   # PUBLIC_HOST, POSTGRES_PASSWORD (aleatoria: openssl rand -hex 24) y, si la usas, FOOTBALL_DATA_API_KEY
   ```

5. **Levantar el stack.**

   ```bash
   docker compose -f compose.prod.yaml up -d --build
   docker compose -f compose.prod.yaml ps
   ```

   Espera a que `db` y `api` aparezcan `healthy`. Caddy pide el certificado al primer acceso; si falla, revisa `docker compose -f compose.prod.yaml logs proxy` (casi siempre es el puerto 80 cerrado o un `PUBLIC_HOST` incorrecto).
6. **Migraciones.**

   ```bash
   docker compose -f compose.prod.yaml exec api alembic upgrade head
   ```

7. **Torneo de demostración.** Las contraseñas se leen de variables de entorno del shell, nunca de argumentos ni del código (ver [TORNEO_DEMO.md](TORNEO_DEMO.md)). Escríbelas sin que queden en el historial:

   ```bash
   read -rsp "Contraseña organizador: " DEMO_ORGANIZER_PASSWORD; echo
   read -rsp "Contraseña participante: " DEMO_PARTICIPANT_PASSWORD; echo
   export DEMO_ORGANIZER_PASSWORD DEMO_PARTICIPANT_PASSWORD
   docker compose -f compose.prod.yaml exec -e DEMO_ORGANIZER_PASSWORD -e DEMO_PARTICIPANT_PASSWORD api python -m app.seed_demo
   unset DEMO_ORGANIZER_PASSWORD DEMO_PARTICIPANT_PASSWORD
   ```

   Comparte las contraseñas con el equipo y el docente por un canal privado, fuera de Git.
8. **Torneo real (opcional).** Con `FOOTBALL_DATA_API_KEY` en `.env`, recrea la API y ejecuta el importador (opciones en [FOOTBALL_DATA.md](FOOTBALL_DATA.md)):

   ```bash
   docker compose -f compose.prod.yaml up -d api
   docker compose -f compose.prod.yaml exec api python -m app.import_football_data --competicion PL --temporada 2025 --incluir-demo
   ```

## Verificar desde una red externa

Hazlo desde un equipo que **no** esté en la red de la instancia (por ejemplo el móvil con datos). Sustituye `HOST` por el valor de `PUBLIC_HOST`. Rutas y formatos: [issue #1](https://github.com/DayronQV/App-Modo-Torneo/issues/1).

```bash
HOST=203-0-113-10.sslip.io
curl -i https://$HOST/health                                  # 200 {"status":"ok"}
curl -sI http://$HOST/health | head -1                        # redirige a HTTPS
```

Inicio de sesión (el organizador; la contraseña la escribes tú):

```bash
read -rsp "Contraseña organizador: " PASS; echo
TOKEN=$(curl -s -X POST https://$HOST/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d "{\"correo\":\"organizador@modotorneo.ec\",\"contrasena\":\"$PASS\"}" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['token'])")
```

Consulta del torneo y descarga del snapshot:

```bash
T=10000000-0000-4000-8000-000000000001
curl -s https://$HOST/api/v1/torneos -H "Authorization: Bearer $TOKEN"
curl -s https://$HOST/api/v1/torneos/$T/snapshot -H "Authorization: Bearer $TOKEN"
```

Registro confirmado de un marcador (solo el organizador). El partido de la jornada 2 llega `programado` con `version: 1`:

```bash
M=10000000-0000-4000-8000-000000000204
curl -s -X PUT https://$HOST/api/v1/torneos/$T/partidos/$M/resultado \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"goles_local":2,"goles_visitante":1,"version_esperada":1}'
```

La respuesta trae el partido `finalizado` con `version: 2` y la `revision_torneo` nueva. Una vez registrado, para corregirlo repite el `PUT` con `version_esperada` igual a la versión actual. Si el registro de prueba no debe quedar en la demostración, corrígelo al marcador deseado o recarga la base de datos desde una copia (ver abajo).

También conviene comprobar que el puerto de PostgreSQL no responde desde fuera: `nc -zv $HOST 5432` debe fallar o agotar el tiempo.

## Actualizar

```bash
cd /opt/modo-torneo
git pull --ff-only
docker compose -f compose.prod.yaml up -d --build
docker compose -f compose.prod.yaml exec api alembic upgrade head
```

Haz una copia de la base de datos antes de actualizar si hay migraciones nuevas.

## Copia de seguridad y restauración de PostgreSQL

Copia (lee las credenciales del propio contenedor, sin escribirlas):

```bash
mkdir -p ~/backups
docker compose -f compose.prod.yaml exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists' \
  > ~/backups/modo-torneo-$(date +%Y%m%d-%H%M).sql
```

Restauración sobre la base actual (detén la API para que no escriba mientras tanto):

```bash
docker compose -f compose.prod.yaml stop api
docker compose -f compose.prod.yaml exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < ~/backups/ARCHIVO.sql
docker compose -f compose.prod.yaml start api
```

Guarda una copia fuera de la instancia (por ejemplo `scp` a tu equipo): las copias en el mismo disco se pierden con él. Los archivos `.sql` contienen datos y hashes; no los subas a Git.

## Recuperar tras reiniciar la instancia

No hace falta hacer nada: Docker arranca con el sistema y los servicios tienen `restart: unless-stopped`. Para confirmarlo:

```bash
docker compose -f compose.prod.yaml ps      # todo "Up", db y api "healthy"
curl -i https://$HOST/health
```

Si algún servicio no sube:

```bash
sudo systemctl status docker
docker compose -f compose.prod.yaml up -d
docker compose -f compose.prod.yaml logs --tail=100 api proxy db
```

La IP elástica mantiene el mismo nombre público tras el reinicio. Los datos persisten porque `postgres-data` es un volumen: **no ejecutes `docker compose down -v`**, que lo borra.

## Simular una caída del backend (prueba de supervivencia offline)

Con la app ya instalada y con una descarga previa del torneo:

```bash
docker compose -f compose.prod.yaml stop api
curl -i https://$HOST/health        # 502 desde Caddy: el servidor responde pero la API no
```

En la app, abre el calendario, el detalle y la tabla: deben cargarse desde SQLite y mostrar la hora de la última actualización (regla 3 de `AGENTS.md`). Para recuperar:

```bash
docker compose -f compose.prod.yaml start api
curl -i https://$HOST/health        # 200 de nuevo
```

Para simular solo la caída de la base de datos, usa `stop db`: `/health` devolverá `503` y volverá a `200` al hacer `start db`. La pérdida de Internet del móvil se prueba en el teléfono (modo avión).

## Registrar el origen HTTPS en la issue #17

Comenta en la issue #17 el origen sin barra final y **sin `/api/v1`**; el cliente añade esa ruta:

```text
EXPO_PUBLIC_API_URL=https://203-0-113-10.sslip.io
```

(Con tu nombre real en lugar del ejemplo.) Se usa como variable pública de compilación de la APK, así que no debe contener secretos.

## Seguridad

- Nunca subas `.env`, copias `.sql` ni claves SSH. `.env.prod.example` solo tiene valores de ejemplo.
- Mantén el `.env` con permisos `600` y la clave SSH fuera del repositorio.
- Si algún secreto se expone, cámbialo en `.env` y recrea los servicios (`up -d`). Cambiar `POSTGRES_PASSWORD` en `.env` no cambia la contraseña ya guardada en el volumen; en ese caso cámbiala también con `ALTER USER` dentro de PostgreSQL.
