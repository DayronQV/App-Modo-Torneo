# Arquitectura de Modo Torneo

Este documento describe la arquitectura **implementada** (no una propuesta): cómo se separan la interfaz, la lógica y los datos, cómo viaja la información entre la app, la API y PostgreSQL, y qué ocurre cuando falla la conexión o el servidor. Las rutas citadas son del repositorio y se pueden comprobar en el código.

## 1. Visión general

Modo Torneo es una app Android que permite consultar el calendario, el detalle de los partidos y la tabla de posiciones de un torneo. Hay dos roles: el **participante** consulta y el **organizador** además registra marcadores. La app funciona **sin conexión** después de la primera descarga: lee siempre de una copia local en SQLite y solo habla con el servidor para iniciar sesión, descargar y registrar marcadores.

| Pieza | Tecnología | Dónde está |
| --- | --- | --- |
| App móvil | React Native 0.88 con Expo SDK 58, Expo Router y TypeScript | `mobile/` |
| Copia local | SQLite (`expo-sqlite`) | `mobile/src/data/local/` |
| Credenciales | Android Keystore (`expo-secure-store`) | `mobile/src/features/auth/` |
| API | FastAPI sobre Python 3.13 | `backend/app/` |
| Base de datos | PostgreSQL 17 | `backend/migrations/` |
| Despliegue | Docker Compose en una instancia EC2, con Caddy como proxy HTTPS | `compose.prod.yaml`, `deploy/` |

## 2. Diagrama de la arquitectura

```mermaid
flowchart TB
    subgraph Movil["Dispositivo Android"]
        direction TB
        UI["Presentación<br/>pantallas, componentes y navegación<br/>mobile/src/app, mobile/src/components"]
        LOG["Lógica de aplicación<br/>sesión, sincronización, envío de marcadores,<br/>conectividad y errores<br/>mobile/src/features"]
        REPO["Repositorio local y cliente remoto<br/>mobile/src/data/local y mobile/src/data/remote"]
        SQL[("SQLite<br/>copia por cuenta")]
        KEY[("Keystore<br/>token de sesión")]
        UI --> LOG
        LOG --> REPO
        REPO --> SQL
        LOG --> KEY
    end

    subgraph Servidor["Servidor en AWS EC2"]
        direction TB
        PROXY["Caddy<br/>HTTPS y proxy inverso"]
        API["FastAPI<br/>backend/app"]
        PG[("PostgreSQL 17")]
        PROXY --> API
        API --> PG
    end

    REPO -- "HTTPS, JSON y token Bearer" --> PROXY
```

**Regla de dependencia.** La presentación nunca llama a la API ni a SQLite directamente: lee a través de la lógica de aplicación, y esta usa el repositorio local o el cliente remoto. Así la interfaz se puede cambiar sin tocar los datos.

## 3. Capas y responsabilidades

| Capa | Responsabilidad | Archivos principales |
| --- | --- | --- |
| **Presentación** | Pantallas, componentes reutilizables, tema visual y navegación. Muestra estados de carga, error y sin conexión. No contiene reglas de negocio. | `mobile/src/app/` (rutas), `mobile/src/components/`, `mobile/src/theme/` |
| **Lógica de aplicación** | Reglas y estados: política de sesión y acceso offline, coordinación de descargas, envío del marcador y qué mensaje se puede mostrar, detección de conectividad, clasificación de errores y registros. | `features/auth/`, `features/torneos/`, `features/diagnostics/` |
| **Repositorio y cliente remoto** | Único punto de acceso a los datos. El repositorio lee y escribe SQLite y aísla cada cuenta. El cliente HTTP valida cada respuesta con esquemas (`zod`) y traduce los fallos a errores tipados. | `data/local/` (`repository.ts`, `schema.ts`), `data/remote/` (`client.ts`, `schemas.ts`, `endpoints.ts`) |
| **Fuente local** | SQLite: catálogo, torneos, equipos, jornadas, partidos y posiciones, con claves foráneas y restricciones. | `data/local/schema.ts` |
| **Fuente remota** | API REST de FastAPI. Autentica, autoriza por rol, entrega el torneo completo y confirma marcadores. | `backend/app/auth.py`, `tournaments.py`, `results.py` |
| **Persistencia del servidor** | PostgreSQL: usuarios, sesiones, torneos, miembros con rol, equipos, jornadas y partidos. | `backend/migrations/versions/` |

## 4. Comunicación entre la app y la API

El contrato completo está en [`docs/api/openapi.yaml`](api/openapi.yaml). Todos los endpoints cuelgan de `/api/v1`, salvo `/health`.

| Método y ruta | Uso en la app | Quién puede |
| --- | --- | --- |
| `POST /auth/login` | Iniciar sesión con correo y contraseña | Cualquiera |
| `GET /auth/session` | Validar la sesión y renovar el permiso offline | Sesión válida |
| `DELETE /auth/session` | Revocar el token al cerrar sesión | Sesión válida |
| `GET /torneos` | Catálogo de torneos de la cuenta | Miembros |
| `GET /torneos/{id}/snapshot` | Torneo completo: equipos, jornadas, partidos y tabla | Miembros |
| `PUT /torneos/{id}/partidos/{id}/resultado` | Registrar o corregir un marcador | Solo organizador |
| `GET /health` | Comprobar que la API y la base responden | Público |

La app descarga el **snapshot** completo en una sola petición en lugar de consultar calendario, partidos y tabla por separado. Con eso se garantiza que lo guardado en SQLite sea coherente entre sí (la misma revisión del torneo).

## 5. Flujos principales

### 5.1 Inicio de sesión y primera descarga

```mermaid
sequenceDiagram
    actor U as Usuario
    participant App as App (lógica)
    participant API as FastAPI
    participant DB as PostgreSQL
    participant SQL as SQLite
    U->>App: correo y contraseña
    App->>API: POST /auth/login
    API->>DB: verifica credenciales y crea la sesión
    API-->>App: token, expira_en, acceso_offline_hasta
    App->>App: guarda la sesión en el Keystore
    App->>API: GET /torneos
    API-->>App: catálogo de torneos
    App->>API: GET /torneos/{id}/snapshot
    API-->>App: equipos, jornadas, partidos y tabla
    App->>SQL: guarda el snapshot en una transacción
    App-->>U: muestra los datos y la hora de la última actualización
```

El inicio de sesión **siempre es en línea**. Sin una sesión guardada y una descarga previa, la app no puede abrirse sin conexión.

### 5.2 Consulta sin conexión

La interfaz lee solo de SQLite (`features/torneos/reader.ts`, `useLocalRead.ts`), tenga o no conexión. Al abrir la app, `checkOfflineAccess` (`features/auth/offlinePolicy.ts`) decide si se puede entrar sin contactar al servidor. Se permite únicamente si se cumplen las cuatro condiciones:

1. Existe una sesión guardada.
2. La sesión no venció (`expira_en` en el futuro).
3. El permiso offline no venció (`acceso_offline_hasta` en el futuro).
4. Hay una descarga correcta para esa cuenta en SQLite.

Si falla alguna, la app pide iniciar sesión en línea y explica el motivo.

### 5.3 Registro de un marcador (solo organizador)

```mermaid
sequenceDiagram
    actor O as Organizador
    participant App as App (lógica)
    participant API as FastAPI
    participant DB as PostgreSQL
    participant SQL as SQLite
    O->>App: marcador y confirmar
    App->>App: valida 0 a 99 goles
    App->>API: PUT .../resultado con version_esperada
    API->>DB: bloquea torneo y partido, comprueba rol y versión
    alt rol y versión correctos
        DB-->>API: partido actualizado y revisión + 1
        API-->>App: 200 con el partido y la revisión
        App->>API: GET /torneos/{id}/snapshot
        App->>SQL: reemplaza la copia local
        App-->>O: "Marcador confirmado"
    else versión desactualizada
        API-->>App: 409 CONFLICTO_VERSION
        App->>SQL: refresca el detalle con el marcador vigente
        App-->>O: "El partido cambió"
    else sin conexión o servidor caído
        App-->>O: "Resultado no confirmado" y se conserva lo anterior
    end
```

Regla central (`features/torneos/resultSubmission.ts`): **solo la respuesta del servidor confirma un marcador**. Nunca se escribe en SQLite antes de esa confirmación, y el mensaje de éxito solo aparece tras recibirla. Si el servidor guardó el marcador pero la app no pudo refrescar su copia, se avisa con un mensaje distinto («guardado en el servidor, tabla local pendiente de actualización»).

## 6. Sesión, roles y permisos

- **Duración de la sesión:** 7 días desde el inicio de sesión (`backend/app/auth.py`).
- **Permiso offline:** el menor entre el vencimiento de la sesión y **48 horas** desde la última validación en línea. Cada `GET /auth/session` correcto lo renueva, sin extender el vencimiento de la sesión.
- **Token:** se guarda en el Android Keystore con `expo-secure-store`. Nunca se registra en los diagnósticos.
- **Cierre de sesión:** primero se borran localmente las credenciales y los datos de esa cuenta, y después se intenta revocar el token en el servidor. Si no hay conexión, el token local ya se descartó de todos modos.
- **Aislamiento entre cuentas:** todas las tablas locales llevan `usuario_id` en la clave primaria, así que una segunda cuenta en el mismo teléfono no ve datos de la primera. Al cerrar sesión se purga la cuenta.
- **Roles:** el servidor decide. El participante puede consultar; el organizador puede además registrar marcadores. La comprobación es de FastAPI (`ensure_tournament_organizer`) y la app solo muestra el botón al organizador por comodidad: aunque se lo saltaran, el servidor responde `403 PERMISO_DENEGADO`.

## 7. Persistencia local

SQLite guarda una copia relacional del snapshot (`data/local/schema.ts`): `catalogo_torneos`, `torneos`, `equipos`, `jornadas`, `partidos` y `posiciones`.

- **Integridad:** claves foráneas activas, restricciones `CHECK` (por ejemplo, un partido `programado` no tiene goles y uno `finalizado` tiene goles entre 0 y 99) y escrituras dentro de transacciones.
- **Versionado del esquema:** `PRAGMA user_version` con migraciones (versión 2 añade `escudo_url`). Si la base es de una versión más nueva que la app, se rechaza en lugar de arriesgar los datos.
- **Revisiones:** cada torneo tiene un número de `revision` que sube con cada marcador confirmado. El repositorio **no reemplaza** la copia local por otra más antigua, ni por revisión ni por fecha de generación, así que una respuesta tardía no pisa datos más nuevos.
- **Tabla de posiciones:** la calcula el servidor (3 puntos por victoria y 1 por empate; desempata por diferencia de goles, goles a favor y código). La app la guarda y la muestra, no la recalcula.
- **Escudos:** `expo-image` los descarga una vez y los conserva en disco. Si no hay imagen, se muestra un escudo genérico.

## 8. Estrategia offline

| Nivel de la actividad | Estado |
| --- | --- |
| **Nivel 1 — Interfaz offline** | Implementado. La app abre y navega sin conexión. |
| **Nivel 2 — Lectura offline** | Implementado. Calendario, detalle, tabla y hora de la última actualización salen de SQLite. |
| **Nivel 3 — Escritura offline** | **No implementado**, por decisión de diseño. Ver la sección 11. |

La única descarga automática es la **inicial**, justo después de iniciar sesión. Cuando vuelve la conexión, la actualización es **manual**: el botón Actualizar de la lista de torneos y del calendario. Si una actualización falla, se conservan los datos guardados y se muestra cuándo se actualizaron por última vez.

## 9. Manejo de errores y recuperación

- **Tiempo de espera:** cada petición se corta a los **8 segundos** (`data/remote/config.ts`). Un fallo nunca deja la pantalla cargando para siempre.
- **Respuestas inválidas:** el cliente valida cada respuesta contra su esquema. Un cuerpo inesperado se trata como error, nunca como dato.
- **Clasificación:** `features/diagnostics/errorPolicy.ts` traduce cada fallo a una categoría con un mensaje claro: sin Internet, servidor no disponible, respuesta inválida, credenciales inválidas, sesión inválida, permiso denegado, no encontrado, conflicto de versión, validación y configuración.
- **Internet no es lo mismo que servidor:** la app distingue «sin conexión del dispositivo» de «servidor no disponible» y muestra el aviso correspondiente. Ambas situaciones conservan los datos locales.
- **Sesión:** solo un `401` explícito del servidor (`SESION_INVALIDA` o `SESION_EXPIRADA`) cierra la sesión. Un fallo de red, un tiempo agotado o un `5xx` **no**, para no echar al usuario por una caída.
- **Recuperación:** al restablecerse la conexión o el servidor, basta pulsar **Actualizar** o **Comprobar conexión**. No hace falta reinstalar ni volver a iniciar sesión mientras la sesión siga vigente.
- **Registros:** `features/diagnostics/logger.ts` guarda eventos de comunicación, lecturas locales y actualizaciones, y **redacta** tokens, contraseñas, claves y correos antes de registrarlos. Se consultan en **Cuenta → Diagnóstico**.

## 10. Despliegue

La API y PostgreSQL corren con Docker Compose en una instancia EC2 de AWS. Caddy termina HTTPS (certificado automático) y reenvía a FastAPI; PostgreSQL no se expone a Internet. El procedimiento completo está en [`docs/DESPLIEGUE.md`](DESPLIEGUE.md) y la compilación de la APK en [`docs/COMPILACION_APK.md`](COMPILACION_APK.md).

## 11. Limitaciones conocidas y funciones adicionales

**Limitaciones**

- **Sin escritura offline.** El marcador se registra solo con conexión y confirmación del servidor. Se eligió así para no mostrar nunca un resultado que el servidor no haya aceptado (RF11). Por eso no hay cola de operaciones pendientes ni resolución de conflictos diferidos.
- **La app no crea torneos.** Los torneos, equipos, partidos y cuentas se cargan desde la línea de comandos (`import_football_data`, `seed_demo`, `create_user`).
- **Marcadores importados.** Los torneos reales se importan con todos los partidos programados y sin goles; el organizador registra los resultados. El plan gratuito del proveedor entrega marcadores con retraso.
- **Un solo servidor.** No hay réplicas ni balanceo: si el servidor cae, la app sigue funcionando en lectura con los datos guardados.
- **Caducidad.** Pasadas las 48 horas sin validar en línea (o los 7 días de la sesión), hace falta volver a iniciar sesión con conexión.

**Funciones adicionales**

- Importación de torneos reales desde football-data.org con escudos de los equipos ([`docs/FOOTBALL_DATA.md`](FOOTBALL_DATA.md)).
- Detección de conflictos de versión al registrar marcadores (`409 CONFLICTO_VERSION`).
- Panel de diagnóstico con registros redactados y prueba de conexión.
- Calendario por jornada con selección automática de la jornada del próximo partido.

## 12. Plataformas admitidas y límites de las dependencias

- **Android:** plataforma de entrega. La APK `1.0.1` se compiló, se firmó y se probó en un teléfono físico ([`docs/pruebas.md`](pruebas.md)).
- **iOS y web:** el proyecto Expo incluye su configuración, pero **no se compiló ni se probó** en esas plataformas, así que no se garantiza su funcionamiento.
- **Dependencias nativas:** `expo-sqlite`, `expo-secure-store`, `expo-network` y `expo-image` requieren un cliente nativo. Se usan en la APK compilada y, durante el desarrollo, en Expo Go (nunca para la entrega).
- **Versiones fijadas:** Expo SDK `~58.1`, React Native `0.88.2`, `zod 4.6.7` y TypeScript `~6.0.3` (en `mobile/package.json`); FastAPI `0.135.1` (en `backend/requirements.txt`).

## 13. Dónde ver más

| Tema | Documento |
| --- | --- |
| Contrato de la API | [`docs/api/openapi.yaml`](api/openapi.yaml) |
| Pruebas de supervivencia y evidencias | [`docs/pruebas.md`](pruebas.md) |
| Despliegue en AWS | [`docs/DESPLIEGUE.md`](DESPLIEGUE.md) |
| Compilación de la APK | [`docs/COMPILACION_APK.md`](COMPILACION_APK.md) |
| Torneos reales y escudos | [`docs/FOOTBALL_DATA.md`](FOOTBALL_DATA.md) |
| Cuentas y torneo de demostración | [`docs/TORNEO_DEMO.md`](TORNEO_DEMO.md) |
| Imágenes de la interfaz | [`docs/IMAGENES.md`](IMAGENES.md) |
