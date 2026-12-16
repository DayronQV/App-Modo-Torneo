# Modo Torneo

## 1. Nombre y descripción de la aplicación

**Modo Torneo** es una aplicación Android para consultar torneos de fútbol, calendarios, detalles de partidos y tablas de posiciones. El organizador registra o corrige marcadores y el servidor calcula la clasificación. La app descarga los datos a SQLite para seguir consultándolos después de cerrarla y reabrirla sin Internet.

Incluye la **Copa Universitaria UPSE 2026** como torneo de demostración y permite cargar equipos y calendarios de competiciones reales desde football-data.org. Los resultados de esas competiciones no se importan ni son oficiales: los introduce manualmente el organizador.

| Rol | Funciones |
| --- | --- |
| Participante | Consultar los torneos a los que pertenece, descargar sus datos y ver calendario, partidos y clasificación online u offline. |
| Organizador | Las mismas consultas y, con conexión, registrar o corregir los marcadores de los torneos a los que pertenece. |

## 2. Integrantes del equipo

| Integrante | GitHub |
| --- | --- |
| Luis Alfredo Anchundia Cruz | [LuisAnchundia](https://github.com/LuisAnchundia) |
| José Eduardo Ponce Carlos | [Joseepc18](https://github.com/Joseepc18) |
| Dayron Adrian Quiñonez Valencia | [DayronQV](https://github.com/DayronQV) |

## 3. Tecnologías utilizadas y justificación

| Tecnología | Uso y motivo de selección |
| --- | --- |
| React Native 0.88.2, Expo SDK 58 y TypeScript 6 | Permiten desarrollar la interfaz móvil con componentes nativos, verificar tipos y generar una APK que incorpora sus recursos y funciona sin el servidor de desarrollo. |
| Expo Router | Organiza las pantallas por rutas y permite proteger la navegación según la sesión. |
| SQLite (`expo-sqlite`) | Conserva en el teléfono el catálogo, los partidos y la clasificación; sus transacciones permiten reemplazar una descarga completa sin perder la copia anterior si falla. |
| SecureStore (`expo-secure-store`) | Protege el token y los datos de sesión mediante el almacenamiento seguro del dispositivo Android. |
| FastAPI 0.135.1 y Python 3.13 | Implementan la API, la validación de solicitudes y el contrato OpenAPI, compartido con el móvil. |
| PostgreSQL 17, Psycopg y Alembic | Aportan persistencia central, restricciones entre torneos y equipos, transacciones y migraciones reproducibles. |
| Zod, `expo-network` y `expo-image` | Validan las respuestas antes de guardarlas, detectan el estado de red y permiten mostrar y almacenar los escudos de los equipos. |
| Argon2id y tokens opacos | Protegen las contraseñas con hashes y permiten revocar sesiones sin guardar los tokens originales en PostgreSQL. |
| Docker Compose, AWS EC2 y Caddy | Reproducen los servicios y permiten desplegar API y base de datos con persistencia y acceso HTTPS; PostgreSQL permanece en la red privada. |

Las dependencias de Node se reproducen con `mobile/package-lock.json`. Las versiones del backend están declaradas en `backend/requirements.txt`; las dependencias de pruebas, en `backend/requirements-test.txt`.

## 4. Requisitos e instrucciones de instalación

### Instalar y utilizar la APK de entrega

1. En un teléfono Android, descarga [Modo Torneo v1.0.2](https://github.com/DayronQV/App-Modo-Torneo/releases/download/v1.0.2/modo-torneo-v1.0.2.apk).
2. Abre el archivo y, si Android lo solicita, permite a ese navegador o gestor de archivos instalar aplicaciones. Esta compilación tiene una firma nueva: para pasar desde v1.0.1 es necesario desinstalar la anterior. Se eliminan su sesión y sus datos locales, pero no los datos del servidor.
3. Abre **Modo Torneo**. La APK incluye la interfaz y no necesita Expo Go, Node.js, Docker ni una computadora encendida.
4. Con Internet, inicia sesión con una cuenta facilitada por el equipo. Las cuentas de demostración son `organizador@modotorneo.ec` y `participante@modotorneo.ec`; sus contraseñas se comparten por un canal privado, fuera de Git. No hay registro público desde la APK.
5. Descarga un torneo desde la pantalla de torneos. Después puedes cerrar completamente la aplicación y volver a abrirla en modo avión para consultar la copia guardada, mientras siga vigente el acceso offline. **Cerrar la aplicación no equivale a pulsar «Cerrar sesión».**

El primer inicio de sesión, la primera descarga, las actualizaciones y el registro de marcadores necesitan comunicación con el backend. En **Cuenta → Diagnóstico** se consultan el estado de conexión, los registros y la acción **Comprobar conexión**.

### Ejecutar el proyecto para desarrollo

Se necesitan Git, Docker con Compose, Node.js 24 y npm. Para ejecutar la interfaz durante el desarrollo, usa un emulador Android o un teléfono con Expo Go compatible con el SDK 58. Expo Go no se utiliza para la entrega.

Desde la raíz del repositorio, en PowerShell:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
docker compose up --build -d --wait
docker compose exec api alembic upgrade head
Invoke-RestMethod http://localhost:8000/health
```

El endpoint `/health` debe devolver `{"status":"ok"}`. La documentación interactiva de desarrollo está en [Swagger local](http://localhost:8000/docs). Conserva los valores de los archivos `.env` que ya existan.

En otra terminal:

```powershell
Set-Location mobile
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm ci
npm start
```

Configura `mobile/.env` antes de arrancar Expo:

- **Emulador Android:** `EXPO_PUBLIC_API_URL=http://10.0.2.2:8000`.
- **Teléfono en la misma Wi-Fi:** usa la IP local de la computadora y el puerto de la API, por ejemplo `http://192.168.1.20:8000`. Permite la conexión en el firewall si corresponde.
- Si cambias `API_PORT` en el `.env` raíz, actualiza el puerto de la URL del móvil. Si cambias la URL, reinicia Expo. En PowerShell puedes usar `npm.cmd` si se bloquea `npm.ps1`.

Para cargar el torneo y las cuentas de demostración en la base local:

```powershell
docker compose exec api python -m app.seed_demo
```

El comando solicita las contraseñas de forma interactiva. También existe `python -m app.create_user` para crear cuentas desde el backend. El procedimiento y la pertenencia a torneos están en [Torneo de demostración](docs/TORNEO_DEMO.md).

Para detener el entorno utiliza `docker compose down`; el volumen de PostgreSQL conserva los datos. Las migraciones aplicadas se comprueban con `docker compose exec api alembic current`. En una base desechable, `alembic downgrade base` revierte el esquema y elimina sus datos.

## 5. Compilación y generación de la APK

El proceso principal está en [`.github/workflows/build-android-apk.yml`](.github/workflows/build-android-apk.yml). En GitHub, abre **Actions → Compilar APK Android (Modo Torneo) → Run workflow**, selecciona la rama o referencia a compilar y proporciona el origen HTTPS de la API. Para obtener un artefacto de revisión sin crear una release, deja `publish_release=false`.

El workflow instala las dependencias, comprueba tipos y pruebas, ejecuta Expo Prebuild, compila y firma la APK en modo release y verifica la firma con `apksigner`. La publicación en Releases es una opción separada del workflow. Las nuevas entregas deben usar su propia versión y `versionCode`, y conservar la clave de firma si se quiere actualizar una instalación existente sin desinstalarla.

La APK seleccionada para la entrega es **1.0.2** (`versionCode: 3`), paquete `ec.edu.upse.modotorneo`, e incluye el icono MT y el ajuste del login al abrir el teclado. Está publicada como versión de prueba (*prerelease*); su compilación, pruebas automáticas, firma y checksum fueron verificados. La revisión complementaria en Android físico fue aprobada según la confirmación de Dayron registrada el 16 de diciembre de 2026 y se documenta por separado de las evidencias funcionales de v1.0.1.

La [guía de compilación](docs/COMPILACION_APK.md) detalla GitHub Actions, la alternativa con EAS Build y la compilación local. Esta última requiere además JDK 21 y Android SDK. Las claves de firma y sus contraseñas se configuran mediante secretos; no se guardan en Git.

## 6. Configuración de los servicios remotos

La APK publicada utiliza el origen HTTPS **`https://3-210-113-156.sslip.io`**. La variable `EXPO_PUBLIC_API_URL` contiene únicamente ese origen: el cliente añade `/api/v1` a las operaciones de negocio. `/health` permanece en la raíz. La URL se fija al compilar y no contiene secretos; las compilaciones de entrega rechazan HTTP.

FastAPI, PostgreSQL y Caddy se ejecutan con `compose.prod.yaml` en AWS EC2. La configuración se prepara desde `.env.prod.example`, manteniendo el `.env` real en el servidor. Caddy publica HTTPS; la API y PostgreSQL se comunican por la red interna. Los datos y los certificados utilizan volúmenes persistentes.

La [guía de despliegue](docs/DESPLIEGUE.md) incluye configuración, puertos, migraciones, carga de cuentas y torneos, copias de seguridad y recuperación. La clave de football-data.org se configura solo en el backend mediante `FOOTBALL_DATA_API_KEY`; no se incorpora al móvil.

## 7. Descripción y diagrama de arquitectura

```mermaid
flowchart LR
    UI["Pantallas y navegación"] --> LOG["Lógica de sesión, sincronización y marcadores"]
    LOG --> LOCAL["Repositorio SQLite en Android"]
    LOG --> SEC["SecureStore"]
    LOG --> HTTP["Cliente HTTP y validación"]
    HTTP -->|HTTPS| PROXY["Caddy"]
    PROXY --> API["FastAPI"]
    API --> PG["PostgreSQL"]
```

La interfaz consulta los datos persistidos a través de la lógica de aplicación y el repositorio local. El cliente remoto autentica, descarga y envía marcadores. PostgreSQL mantiene los datos compartidos; SQLite permite continuar leyendo cuando falla la comunicación.

[Arquitectura implementada](docs/arquitectura.md) describe las capas y los diagramas de inicio de sesión, descarga y registro de resultados. El [contrato OpenAPI](docs/api/openapi.yaml) define campos, rutas y errores; la [issue #1](https://github.com/DayronQV/App-Modo-Torneo/issues/1) conserva el acuerdo de referencia.

## 8. Mecanismos de persistencia local

`mobile/src/data/local/` utiliza el archivo persistente **`modo-torneo.db`**. Las migraciones de SQLite son incrementales y el esquema actual utiliza `PRAGMA user_version = 2`, incluida la URL del escudo de cada equipo.

El catálogo y los snapshots se guardan por cuenta y torneo. Cada snapshot contiene equipos, jornadas, partidos, clasificación, revisión y `generado_en`. El reemplazo se realiza en una transacción: una descarga inválida o fallida conserva los datos y la fecha anteriores. Una revisión menor no reemplaza una copia más reciente.

Los handles del repositorio se invalidan al cambiar de sesión para descartar respuestas tardías de otra cuenta. El token y los vencimientos se guardan en SecureStore. Los escudos descargados se almacenan en el disco del teléfono para su consulta offline.

## 9. Estrategia de funcionamiento offline

1. La primera autenticación y la descarga necesitan conexión.
2. Tras descargar, calendario, detalles y posiciones se consultan desde SQLite. La interfaz muestra la fecha de la última descarga exitosa.
3. La app permite cerrar completamente el proceso y reabrirlo sin Internet si conserva una sesión con permiso offline vigente y una descarga para esa cuenta.
4. La sesión online dura **7 días**. Cada validación exitosa concede hasta **48 horas de acceso offline**, sin superar el vencimiento de la sesión.
5. Al restablecer la comunicación, el usuario puede actualizar. El servidor entrega un snapshot consistente y la app reemplaza la copia completa si la respuesta es válida.
6. Al pulsar **Cerrar sesión**, se borran las credenciales y los datos privados de esa cuenta; la próxima entrada requiere conexión y una nueva descarga. Cerrar solo la aplicación conserva la sesión y los datos.

La lectura offline es obligatoria en la actividad. La escritura offline es opcional y no está implementada: registrar o corregir un marcador requiere confirmación del servidor.

## 10. Manejo de errores y recuperación de conectividad

| Situación | Comportamiento |
| --- | --- |
| Sin Internet | Se informa la falta de conectividad y se conserva la lectura de la copia guardada. |
| Internet activo, backend caído o tiempo de espera agotado | Se muestra indisponibilidad del servidor y se mantienen los datos locales. Cada solicitud tiene un timeout de 8 segundos. |
| Respuesta inválida o error 5xx | No se reemplazan los datos ni la fecha de la última descarga válida. |
| Sesión inválida o expirada (`401`) | Se bloquea el acceso privado y se requiere autenticación. Una caída del servidor por sí sola no equivale a un `401`. |
| Torneo inaccesible (`404 TORNEO_NO_ENCONTRADO`) | Se invalida su copia para la cuenta. |
| Corrección con versión antigua (`409 CONFLICTO_VERSION`) | Se informa el conflicto y se muestra el estado vigente antes de reintentar. |
| Marcador confirmado, actualización posterior fallida | Se distingue el guardado exitoso en el servidor de la copia local pendiente; no se presenta una tabla desactualizada como recién sincronizada. |

Solo el organizador puede modificar marcadores. La API confirma en una transacción el resultado, la versión del partido y la revisión del torneo. Repetir un marcador ya confirmado no suma versiones ni puntos. El panel **Cuenta → Diagnóstico** registra eventos de conexión, consultas locales y sincronización excluyendo datos sensibles.

## 11. Resultados de las pruebas realizadas

La ejecución funcional de **v1.0.1** está registrada el **14 de diciembre de 2026** en un **Tecno Spark 40 Plus**, usando la API pública de EC2 y la APK firmada, sin Expo Go ni servidor local de desarrollo.

| Pruebas | Resultado documentado |
| --- | --- |
| P01–P02: instalación autónoma, autenticación y consulta real | Aprobado. |
| P03: modo avión y detección de falta de red | Aprobado. |
| P04–P05: cierre completo, reapertura y consulta offline | Aprobado. |
| P06: intento de escritura sin confirmar un éxito inexistente | Aprobado. |
| P07–P08: recuperación de red y actualización tras un cambio remoto | Aprobado. |
| P09: caída del backend con Internet activo y lectura local | Aprobado. |
| P10: recuperación del servidor sin reinstalar | Aprobado. |
| Complementarias: cierre de sesión offline y aislamiento entre cuentas (RF12), y conflicto de versión 409 | Aprobado. |

[Procedimientos, resultados y evidencias](docs/pruebas.md) identifica versión, dispositivo y capturas de cada caso. Los resultados de la tabla corresponden exclusivamente a **v1.0.1**. La APK **v1.0.2** pasó las verificaciones automáticas de [su compilación](https://github.com/DayronQV/App-Modo-Torneo/actions/runs/49441734476). Dayron confirmó la aprobación de las cinco comprobaciones complementarias en el teléfono: instalación e icono, login sin teclado, login con teclado, autenticación y descarga, y reapertura offline. No se atribuyen las capturas anteriores a la versión nueva.

Las verificaciones automatizadas pueden reproducirse desde `mobile/` con `npm run typecheck` y los scripts `test:local`, `test:remote`, `test:auth`, `test:torneos`, `test:sync`, `test:results`, `test:crests` y `test:diagnostics`. Para las pruebas del backend, desde la raíz y contra una base de pruebas:

```powershell
docker compose exec api python -m pip install -r requirements-test.txt
docker compose exec api python -m unittest discover -s tests -v
```

Las pruebas del backend crean registros temporales en PostgreSQL y los eliminan al terminar. La compilación de CI ejecuta las verificaciones definidas en su workflow.

## 12. Limitaciones conocidas y funcionalidades adicionales

**Limitaciones:**

- No hay registro público de cuentas ni creación de torneos, equipos o calendarios desde la APK. El administrador técnico los carga con las herramientas del backend.
- Los marcadores necesitan conexión; no existe una cola de escritura offline.
- La importación externa trae equipos y calendarios, no resultados oficiales ni actualizaciones en vivo. No se deben presentar los marcadores manuales como resultados oficiales de esas competiciones.
- El acceso offline necesita una descarga previa y un permiso local vigente; una instalación nueva no tiene datos.
- La entrega está compilada y probada en Android. iOS y web no se validaron; no se entregan ejecutables de escritorio.
- La API y la base de datos están en una sola instancia. Ante una caída, la app conserva la consulta local, pero no puede autenticar ni confirmar nuevas escrituras.

**Funciones adicionales:** importación desde football-data.org, escudos almacenados para consulta offline, conflictos de versión y panel de diagnóstico. Las fotos de la interfaz fueron generadas con IA. Consulta las [condiciones de la fuente de datos](docs/FOOTBALL_DATA.md) y la [procedencia de las imágenes](docs/IMAGENES.md). Los escudos pertenecen a sus titulares.

## 13. Enlace de descarga de la APK

- **[Descargar directamente Modo Torneo v1.0.2 para Android](https://github.com/DayronQV/App-Modo-Torneo/releases/download/v1.0.2/modo-torneo-v1.0.2.apk)**.
- [Notas de v1.0.2 y archivo SHA-256](https://github.com/DayronQV/App-Modo-Torneo/releases/tag/v1.0.2).
- [Historial de versiones](https://github.com/DayronQV/App-Modo-Torneo/releases).

El repositorio y la release son públicos. La v1.0.2 figura como *prerelease*, por lo que se utiliza su enlace directo en lugar de `/releases/latest`, que puede seguir apuntando a v1.0.1. La APK incluye el frontend; FastAPI/PostgreSQL están alojados por separado para las funciones online.

## 14. Video de demostración

[Ver el video de demostración y defensa de Modo Torneo](https://drive.google.com/file/d/1loES2JmsqCfyGHLkU4j6N1QfbNBZOFw0/view?usp=drive_link).

El mismo enlace está incluido en el PDF de entrega. La página del video es accesible sin iniciar sesión. Para completar la verificación de la issue #20, se debe comprobar su reproducción, la duración de **5 a 8 minutos**, la participación de los tres integrantes y las demostraciones exigidas: instalación autónoma, información real, persistencia, modo avión, cierre y reapertura offline, recuperación y caída del backend con Internet activo.

## Estructura y documentación del repositorio

| Ruta | Contenido |
| --- | --- |
| `mobile/` | App Expo/React Native, pantallas, SQLite, sesión y cliente HTTP. |
| `backend/` | FastAPI, migraciones PostgreSQL, importadores y pruebas. |
| `compose.yaml` | API y PostgreSQL para desarrollo local. |
| `compose.prod.yaml` y `deploy/` | Servicios de producción, proxy HTTPS y preparación del servidor. |
| `.github/workflows/build-android-apk.yml` | Compilación, verificación y publicación opcional de la APK. |
| `.env.example`, `.env.prod.example` y `mobile/.env.example` | Plantillas de configuración sin credenciales reales. |

| Tema | Documento |
| --- | --- |
| Arquitectura y diagramas detallados | [docs/arquitectura.md](docs/arquitectura.md) |
| Pruebas P01–P10 y evidencias | [docs/pruebas.md](docs/pruebas.md) |
| Contrato de la API | [docs/api/openapi.yaml](docs/api/openapi.yaml) |
| Despliegue y operación | [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md) |
| Compilación, firma y distribución | [docs/COMPILACION_APK.md](docs/COMPILACION_APK.md) |
| Cuentas y torneo de demostración | [docs/TORNEO_DEMO.md](docs/TORNEO_DEMO.md) |
| Importación de competiciones reales | [docs/FOOTBALL_DATA.md](docs/FOOTBALL_DATA.md) |
| Recursos visuales | [docs/IMAGENES.md](docs/IMAGENES.md) |
| Requisitos y entregables de la actividad | [docs/ACTIVIDAD_BEYOND_THE_BROWSER.md](docs/ACTIVIDAD_BEYOND_THE_BROWSER.md) |

La entrega del aula virtual es un único PDF con los enlaces públicos al repositorio, la APK y el video (issue #22). Los recursos deben verificarse sin una sesión del equipo. Los archivos `.env` reales, las claves de firma y los mockups privados quedan fuera del repositorio.
