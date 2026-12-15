# Protocolo de pruebas de supervivencia — Modo Torneo

Este documento registra la ejecución funcional de las pruebas de supervivencia sobre la APK autónoma de **Modo Torneo** instalada en un dispositivo Android físico, conforme a la sección 08 de [`ACTIVIDAD_BEYOND_THE_BROWSER.md`](ACTIVIDAD_BEYOND_THE_BROWSER.md).

## Entorno de prueba

| Campo | Valor |
| --- | --- |
| **Aplicación** | Modo Torneo (`ec.edu.upse.modotorneo`) |
| **Versión de APK** | `v1.0.1` (`versionCode: 2`) |
| **Release público** | [Modo Torneo v1.0.1](https://github.com/DayronQV/App-Modo-Torneo/releases/tag/v1.0.1) |
| **SHA-256 de la APK** | `a60dda835ca6da35488ec4086050c5eb2e6feb0abfb3fe5fa49094261e66bb27` |
| **Dispositivo físico** | Tecno Spark 40 Plus (Android, sin Expo Go ni servidor local de desarrollo) |
| **Backend público HTTPS** | `https://3-210-113-156.sslip.io` (EC2 + Docker Compose + Caddy HTTPS + PostgreSQL privado) |
| **Torneo verificado** | `Copa Universitaria UPSE 2026` (`10000000-0000-4000-8000-000000000001`) y catálogo con `Premier League 2026/2027`, `Primera Division 2026/2027` y `UEFA Champions League 2026/2027` |
| **Partido contrastado en detalle** | Jornada 3 · `Industrial Atlético vs Sistemas FC` (`10000000-0000-4000-8000-000000000205`, Sáb 19 dic · 15:00, estado `Programado`) |
| **Fecha de ejecución (P01–P10, RF12 y 409)** | 14 de diciembre de 2026 |

---

## Resumen de resultados

| Caso | Alcance | Estado | Evidencia |
| --- | --- | --- | --- |
| **P01** | Instalación y ejecución autónoma de la APK en Android físico | Aprobado | [`p01-apk-instalada-login.jpg`](evidencias/p01-apk-instalada-login.jpg) |
| **P02** | Autenticación y consulta de datos reales desde FastAPI/PostgreSQL | Aprobado | [`p02-catalogo-torneos-api.jpg`](evidencias/p02-catalogo-torneos-api.jpg), [`p02-calendario-descargado.jpg`](evidencias/p02-calendario-descargado.jpg), [`p02-tabla-descargada.jpg`](evidencias/p02-tabla-descargada.jpg), [`p02-cuenta-organizador-diagnostico.jpg`](evidencias/p02-cuenta-organizador-diagnostico.jpg) |
| **P03** | Activación de modo avión (Wi-Fi y datos desactivados) y detección de falta de red | Aprobado | [`p03-modo-avion-sin-internet.jpg`](evidencias/p03-modo-avion-sin-internet.jpg) |
| **P04** | Cierre completo de la app y reapertura sin conexión | Aprobado | [`p04-p05-calendario-offline.jpg`](evidencias/p04-p05-calendario-offline.jpg) |
| **P05** | Navegación y consulta offline de listados, detalle de partido, tabla y última actualización | Aprobado | [`p04-p05-calendario-offline.jpg`](evidencias/p04-p05-calendario-offline.jpg), [`p05-detalle-partido-offline.jpg`](evidencias/p05-detalle-partido-offline.jpg), [`p05-tabla-offline.jpg`](evidencias/p05-tabla-offline.jpg), [`p05-diagnostico-sqlite-offline.jpg`](evidencias/p05-diagnostico-sqlite-offline.jpg) |
| **RF12** | Cierre de sesión offline, bloqueo local y autenticación con segunda cuenta | Aprobado | [`rf12-cierre-sesion-offline.jpg`](evidencias/rf12-cierre-sesion-offline.jpg), [`rf12-segunda-cuenta-participante.jpg`](evidencias/rf12-segunda-cuenta-participante.jpg) |
| **P06** | Intento de registro de marcador sin red sin comunicar éxito y preservando datos locales | Aprobado | [`p06-marcador-no-confirmado-offline.jpg`](evidencias/p06-marcador-no-confirmado-offline.jpg), [`p06-detalle-conservado-sin-cambios.jpg`](evidencias/p06-detalle-conservado-sin-cambios.jpg) |
| **409 (extra)** | Intento de registro con versión antigua tras edición concurrente (`409 CONFLICTO_VERSION`) | Aprobado | [`p06-409-enviando-version-antigua.jpg`](evidencias/p06-409-enviando-version-antigua.jpg), [`p06-409-conflicto-version.jpg`](evidencias/p06-409-conflicto-version.jpg) |
| **P07–P08** | Recuperación de red, actualización manual y reflejo de marcador modificado desde otra sesión | Aprobado | [`p08-detalle-actualizado-1-3.jpg`](evidencias/p08-detalle-actualizado-1-3.jpg), [`p07-p08-tabla-actualizada-servidor.jpg`](evidencias/p07-p08-tabla-actualizada-servidor.jpg) |
| **P09** | Caída del backend (`api` detenido en EC2) con Internet activo en el dispositivo | Aprobado | [`p09-backend-caido-calendario.jpg`](evidencias/p09-backend-caido-calendario.jpg), [`p09-backend-caido-diagnostico.jpg`](evidencias/p09-backend-caido-diagnostico.jpg) |
| **P10** | Restablecimiento del backend y recuperación de sincronización sin reinstalar la app | Aprobado | [`p10-recuperacion-diagnostico.jpg`](evidencias/p10-recuperacion-diagnostico.jpg), [`p10-recuperacion-calendario.jpg`](evidencias/p10-recuperacion-calendario.jpg) |

---

## Bloque 1: Pruebas de supervivencia P01 a P05 y RF12 (Issue #18)

### P01 — Instalación y arranque autónomo de la APK

- **Procedimiento:**
  1. Descargar `modo-torneo-v1.0.1.apk` directamente desde GitHub Releases en el **Tecno Spark 40 Plus** sin sesión de desarrollo ni Expo Go.
  2. Instalar la APK y abrir **Modo Torneo** desde el lanzador del sistema.
- **Resultado esperado:** La aplicación se instala con el nombre **Modo Torneo**, carga sus recursos locales (tema oscuro, tipografía e imagen del estadio) y presenta la pantalla de inicio de sesión sin depender de Expo Go ni de un IDE.
- **Resultado real:** Instalación y arranque exitosos; se mostró la pantalla de inicio de sesión completa y lista para autenticarse.
- **Estado:** Aprobado.
- **Evidencia:**

![P01 — APK instalada y pantalla de inicio de sesión](evidencias/p01-apk-instalada-login.jpg)

---

### P02 — Autenticación y consulta de información remota real

- **Procedimiento:**
  1. Iniciar sesión en la APK con la cuenta de organizador (`organizador@modotorneo.ec`) contra `https://3-210-113-156.sslip.io`.
  2. Consultar el catálogo (`GET /api/v1/torneos`) y descargar el snapshot (`GET /api/v1/torneos/10000000-0000-4000-8000-000000000001/snapshot`) de **Copa Universitaria UPSE 2026**.
  3. Revisar las pantallas de Torneos, Calendario, Tabla de posiciones y Cuenta/Diagnóstico.
- **Resultado esperado:** El servidor autentica la cuenta, entrega los torneos reales persistidos en PostgreSQL, descarga y guarda el snapshot en SQLite y muestra la fecha y hora de actualización en `America/Guayaquil`.
- **Resultado real:**
  - El catálogo mostró los cuatro torneos reales del servidor: **Copa Universitaria UPSE 2026**, **Premier League 2026/2027**, **Primera Division 2026/2027** y **UEFA Champions League 2026/2027**.
  - Al descargar **Copa Universitaria UPSE 2026**, el calendario mostró la **Jornada 3 de 3** (`Industrial Atlético vs Sistemas FC`, `19 dic · 15:00`, `Programado`; `Telecom United vs Electrónica SC`, `19 dic · 17:00`, `Programado`) y la tabla de posiciones mostró `SIS` (6 pts, DG +4), `IND` (2 pts, DG 0), `TEL` (1 pt, DG -1) y `ELE` (1 pt, DG -3), con `Última actualización: 14 dic 2026, 12:57` (y `12:58` tras el cambio de cuenta).
  - En **Cuenta → Diagnóstico** se confirmó `Red del dispositivo: Con Internet`, `Estado de la API: Disponible` y registros `[local-read] sqlite-query` exitosos.
- **Estado:** Aprobado.
- **Evidencias:**

![P02 — Catálogo de torneos obtenido desde la API](evidencias/p02-catalogo-torneos-api.jpg)
![P02 — Calendario descargado de Copa Universitaria UPSE 2026](evidencias/p02-calendario-descargado.jpg)
![P02 — Tabla de posiciones descargada](evidencias/p02-tabla-descargada.jpg)
![P02 — Cuenta organizador y diagnóstico en línea](evidencias/p02-cuenta-organizador-diagnostico.jpg)

---

### P03 — Pérdida de conectividad (Modo avión)

- **Procedimiento:**
  1. Con el snapshot de **Copa Universitaria UPSE 2026** ya descargado (`Última actualización: 14 dic 2026, 12:58`), activar el **modo avión** en el Tecno Spark 40 Plus verificando que Wi-Fi y datos móviles queden desactivados (ícono de avión visible en la barra de estado).
  2. Observar la pantalla de **Torneos** y **Cuenta → Diagnóstico**.
- **Resultado esperado:** La app detecta de inmediato la falta de conectividad, muestra el estado **Sin Internet** indicando que se consultan datos guardados junto a la última actualización, ofrece la acción **Reintentar** y mantiene la interfaz operativa sin cierres ni pantallas en blanco.
- **Resultado real:** Apareció el banner **Sin Internet — Consultando datos guardados en el teléfono · Última actualización: 14 dic 2026, 12:58** con el botón **Reintentar**, conservando la lista de torneos visible y operativa. En Diagnóstico cambió a `Red del dispositivo: Sin Internet` y `Estado de la API: Sin Internet`.
- **Estado:** Aprobado.
- **Evidencia:**

![P03 — Modo avión activo con banner Sin Internet y datos guardados](evidencias/p03-modo-avion-sin-internet.jpg)

---

### P04 y P05 — Cierre completo, reapertura sin conexión y consulta offline de listados y detalles

- **Procedimiento:**
  1. Manteniendo el **modo avión activado** (sin Wi-Fi ni datos móviles), cerrar completamente **Modo Torneo** desde el selector de aplicaciones recientes del sistema.
  2. Volver a abrir **Modo Torneo** sin conexión.
  3. Navegar por **Calendario**, abrir el **Detalle del partido** (`Industrial Atlético vs Sistemas FC`, Jornada 3), consultar la **Tabla de posiciones** y revisar los eventos de **Diagnóstico**.
- **Resultado esperado:** La sesión almacenada en SecureStore con ventana offline vigente y snapshot guardado permite abrir la interfaz completa sin Internet. Los listados, el detalle del partido y la tabla coinciden exactamente con el snapshot descargado en P02 y mantienen intacta la fecha `Última actualización: 14 dic 2026, 12:58`.
- **Resultado real:**
  - La app reabrió directamente en modo offline sin depender del servidor.
  - **Calendario** mostró exactamente los mismos partidos de la **Jornada 3 de 3** (`Industrial Atlético vs Sistemas FC` y `Telecom United vs Electrónica SC`), el aviso **Sin Internet** y `Última actualización: 14 dic 2026, 12:58`.
  - **Detalle del partido** abrió `Industrial Atlético vs Sistemas FC` (`Jornada 3 · Sáb 19 dic · 15:00`, `Programado`) con la misma marca de última actualización y sin botón de edición por estar autenticado como participante.
  - **Tabla de posiciones** conservó las 4 posiciones exactas (`SIS 6`, `IND 2`, `TEL 1`, `ELE 1`) y `Última actualización: 14 dic 2026, 12:58`.
  - **Diagnóstico** registró las lecturas locales `[local-read] sqlite-query · ok` (11 ms a 74 ms) ejecutadas durante la navegación offline.
- **Estado:** Aprobado.
- **Evidencias:**

![P04 y P05 — Calendario tras cierre completo y reapertura en modo avión](evidencias/p04-p05-calendario-offline.jpg)
![P05 — Detalle del partido consultado sin conexión](evidencias/p05-detalle-partido-offline.jpg)
![P05 — Tabla de posiciones consultada sin conexión](evidencias/p05-tabla-offline.jpg)
![P05 — Diagnóstico y consultas SQLite en modo avión](evidencias/p05-diagnostico-sqlite-offline.jpg)

---

### Caso complementario RF12 — Cierre de sesión offline y aislamiento entre cuentas

- **Procedimiento:**
  1. Verificar la sesión inicial con la cuenta `organizador@modotorneo.ec` (`Organizador Demo`) y autenticar la segunda cuenta `participante@modotorneo.ec` (`Participante Demo`) comprobando su rol, datos descargados y ausencia de permisos de edición.
  2. Estando en **modo avión** (ícono de avión activo en la barra superior), acceder a **Cuenta** y pulsar **Cerrar sesión**.
  3. Confirmar que se invalidan las credenciales locales y se bloquea el acceso a las pantallas privadas, requiriendo un nuevo inicio de sesión.
- **Resultado esperado:** El cierre de sesión funciona incluso sin conexión, elimina las credenciales locales y la copia privada de la cuenta en SQLite, redirige de inmediato a **Iniciar sesión** e impide acceder a datos de otra cuenta.
- **Resultado real:** Al pulsar **Cerrar sesión** en modo avión la app redirigió inmediatamente a la pantalla **Iniciar sesión** (con modo avión aún activo), bloqueando el acceso a los datos privados. El cambio entre la cuenta `organizador@modotorneo.ec` y `participante@modotorneo.ec` mantuvo aislados los datos y permisos de cada rol.
- **Estado:** Aprobado.
- **Evidencias:**

![RF12 — Bloqueo y retorno a Iniciar sesión al cerrar sesión en modo avión](evidencias/rf12-cierre-sesion-offline.jpg)
![RF12 — Sesión independiente con la segunda cuenta (Participante Demo)](evidencias/rf12-segunda-cuenta-participante.jpg)

---

## Bloque 2: Pruebas de supervivencia P06 a P10 (Issue #19)

### P06 — Operación remota sin conexión (degradación controlada)

- **Procedimiento:**
  1. Con la cuenta `organizador@modotorneo.ec` y la copia local actualizada de **Copa Universitaria UPSE 2026** (`Industrial Atlético 1 – 0 Sistemas FC`, `Última actualización: 14 dic 2026, 13:14`), abrir **Detalle del partido → Editar marcador**.
  2. Activar el **modo avión** (sin Wi-Fi ni datos móviles), ingresar `2 – 1` y pulsar **Confirmar marcador**.
  3. Regresar al detalle del partido para comprobar que los datos locales no cambiaron.
- **Resultado esperado:** La app no comunica éxito, informa explícitamente que el resultado no se confirmó por falta de conexión, ofrece **Reintentar** y conserva intactos el marcador anterior (`1 – 0`) y la tabla local.
- **Resultado real:** Se mostró el banner **Sin Internet** junto a la alerta **Resultado no confirmado — No hay conexión a Internet. Puedes seguir consultando los datos guardados. Se conserva el resultado anterior y la tabla local. Puedes reintentar.** El detalle y la tabla locales permanecieron intactos en `1 – 0`.
- **Estado:** Aprobado.
- **Evidencias:**

![P06 — Intento de envío sin conexión sin confirmar éxito](evidencias/p06-marcador-no-confirmado-offline.jpg)
![P06 — Detalle local conservado intacto tras envío fallido](evidencias/p06-detalle-conservado-sin-cambios.jpg)

---

### Caso adicional de P06 — Conflicto de versión (`409 CONFLICTO_VERSION`)

- **Procedimiento:**
  1. Mantener abierta en el teléfono la pantalla **Registrar resultado** de `Industrial Atlético vs Sistemas FC` (`10000000-0000-4000-8000-000000000205`) cargada con `version: 2` (`1 – 0`).
  2. Desde una segunda sesión autenticada de organizador (Swagger UI en `https://3-210-113-156.sslip.io/docs`), ejecutar `PUT /api/v1/torneos/10000000-0000-4000-8000-000000000001/partidos/10000000-0000-4000-8000-000000000205/resultado` con `{"goles_local": 1, "goles_visitante": 3, "version_esperada": 2}`, obteniendo `200` (`version: 3`, `revision_torneo: 4`).
  3. Con conectividad restablecida en el teléfono, intentar enviar `2 – 0` usando la versión obsoleta (`version_esperada: 2`).
- **Resultado esperado:** Durante el envío muestra estado de progreso (`Enviando al servidor...` / botón `ENVIANDO...` deshabilitado). Al recibir `409 CONFLICTO_VERSION`, no sobrescribe el resultado remoto, refresca el detalle vigente (`1 – 3`) y avisa al organizador antes de permitir un nuevo envío.
- **Resultado real:** La app bloqueó el doble envío mientras transmitía, recibió `409 CONFLICTO_VERSION`, actualizó automáticamente la vista a `Resultado actual 1 – 3` (steppers en `1` y `3`) y mostró el aviso **El partido cambió — Otro organizador registró un resultado. Revisa el marcador vigente antes de reintentar.**
- **Estado:** Aprobado.
- **Evidencias:**

![409 — Envío en progreso con versión antigua](evidencias/p06-409-enviando-version-antigua.jpg)
![409 — Conflicto de versión detectado y detalle refrescado a 1 – 3](evidencias/p06-409-conflicto-version.jpg)

---

### P07 y P08 — Recuperación de conectividad, actualización y reflejo de cambios remotos

- **Procedimiento:**
  1. Restablecer la conectividad del dispositivo tras las pruebas en modo avión (P07).
  2. Tras el cambio remoto confirmado desde la segunda sesión (`Industrial Atlético 1 – 3 Sistemas FC`, `version: 3`, `revision_torneo: 4`), pulsar **Actualizar** desde la app (P08).
  3. Comprobar el detalle del partido y la tabla de posiciones actualizada junto a la nueva fecha de actualización.
- **Resultado esperado:** La comunicación se restablece sin errores, el snapshot se descarga y persiste en SQLite, el detalle refleja `1 – 3 (Finalizado)`, la tabla recalcula puntos/goles sin duplicar partidos y la marca de última actualización avanza.
- **Resultado real:**
  - En **Detalle del partido** se reflejó `Industrial Atlético 1 – 3 Sistemas FC (Finalizado)` con `Última actualización: 14 dic 2026, 13:20`.
  - En **Tabla de posiciones** apareció la confirmación **Datos actualizados desde el servidor.** (`Última actualización: 14 dic 2026, 13:20`) con la clasificación actualizada: `SIS` 9 pts (3 PJ, 3 PG, 8 GF, 2 GC, DG +6), `IND` 2 pts (3 PJ, 0 PG, 2 PE, 1 PP, 4 GF, 6 GC, DG -2), `TEL` 1 pt y `ELE` 1 pt.
- **Estado:** Aprobado *(el marcador `1 – 3` también permaneció visible desde SQLite ante la caída del servidor en P09)*.
- **Evidencias:**

![P08 — Detalle actualizado a 1 – 3 tras cambio desde otra sesión](evidencias/p08-detalle-actualizado-1-3.jpg)
![P07 y P08 — Tabla de posiciones actualizada desde el servidor](evidencias/p07-p08-tabla-actualizada-servidor.jpg)

---

### Casos complementarios de resiliencia (verificados en pruebas automatizadas)

Además de las pruebas en el teléfono físico, las suites automatizadas de `mobile/` (`npm run test:remote`, `npm run test:sync`, `npm run test:diagnostics`, `npm run test:results`) y `backend/` (`test_diagnostics.py`, `test_tournaments.py`, `test_results.py`) verifican con SQLite real y respuestas controladas:

- **Respuesta inválida (JSON malformado o fuera de contrato):** clasificada como `Respuesta inesperada`; conserva el snapshot anterior y su fecha sin modificar SQLite ni cerrar sesión.
- **Error del servidor (`500 ERROR_INTERNO` / `503 SERVICIO_NO_DISPONIBLE`):** clasificado como `Servidor no disponible`; conserva los datos locales, no invalida la sesión y permite reintentar.
- **Tiempo de espera agotado (timeout de 8 segundos):** aborta la solicitud, clasifica como `Servidor no disponible` (`TIEMPO_AGOTADO`), mantiene intacta la copia local y no deja estados de carga indefinidos.

---

### P09 — Indisponibilidad del backend con Internet activo

- **Procedimiento:**
  1. Manteniendo **Wi-Fi activo** en el Tecno Spark 40 Plus (sin modo avión, conectividad a Internet operativa), detener únicamente el contenedor `api` en el servidor EC2 (`docker compose -f compose.prod.yaml stop api`, mientras Caddy continúa respondiendo `502`).
  2. Desde **Calendario**, pulsar **Actualizar** y comprobar la respuesta de la interfaz y la conservación de los datos locales.
  3. Abrir **Cuenta → Diagnóstico**, pulsar **Comprobar conexión** y revisar los eventos registrados.
- **Resultado esperado:** La app diferencia este escenario de la falta de red: informa **Servidor no disponible** indicando que hay Internet pero la API no responde, conserva visibles los partidos guardados (`1 – 3`) y su fecha (`14 dic 2026, 13:20`), mantiene activa la sesión local sin invalidarla, ofrece **Reintentar** y registra los códigos HTTP/error sin exponer datos sensibles.
- **Resultado real:**
  - En **Calendario** apareció el banner **Servidor no disponible — Hay conexión a Internet, pero la API no responde. Consultando datos guardados. Última actualización: 14 dic 2026, 13:20** con botón **Reintentar**, y la confirmación *"Se conserva la última copia guardada."* Los partidos (`Industrial Atlético 1 – 3 Sistemas FC`, `Telecom United vs Electrónica SC`) siguieron visibles y navegables desde SQLite.
  - En **Cuenta → Diagnóstico** la sesión de `Organizador Demo` permaneció activa, mostrando `Red del dispositivo: Con Internet`, `Estado de la API: Servidor no disponible`, y los registros `[http] health-check · error · HTTP 502 · SERVICIO_NO_DISPONIBLE · 553ms`, `[local-read] sqlite-query · ok · 9ms`, `[sync] sync-tournament · error · 4307ms` y `[http] GET /auth/session · error · HTTP 502 · SERVICIO_NO_DISPONIBLE · 4244ms`.
- **Estado:** Aprobado.
- **Evidencias:**

![P09 — Backend detenido con Internet activo mostrando Servidor no disponible y datos guardados](evidencias/p09-backend-caido-calendario.jpg)
![P09 — Diagnóstico diferenciando Con Internet de Servidor no disponible (HTTP 502)](evidencias/p09-backend-caido-diagnostico.jpg)

---

### P10 — Recuperación del backend sin reinstalar la aplicación

- **Procedimiento:**
  1. Volver a iniciar el contenedor `api` en el servidor EC2 (`docker compose -f compose.prod.yaml start api`).
  2. Sin reinstalar ni cerrar sesión en la app, pulsar **Comprobar conexión** en **Cuenta → Diagnóstico**.
  3. Regresar a **Calendario** y pulsar **Actualizar** para verificar la recuperación de la descarga y la actualización de la fecha visible.
- **Resultado esperado:** La aplicación recupera la comunicación con FastAPI y PostgreSQL sin reinstalarse ni volver a iniciar sesión, cambia el estado a **Disponible**, registra el evento exitoso en Diagnóstico y vuelve a descargar el snapshot actualizando la fecha de última actualización.
- **Resultado real:**
  - En **Cuenta → Diagnóstico** se mostró `Red del dispositivo: Con Internet`, `Estado de la API: Disponible`, el mensaje *"La API y PostgreSQL están disponibles."* y el registro `[http] health-check · 14 dic 2026, 13:32 · ok` posterior a los registros `HTTP 502` de las `13:30`.
  - En **Calendario**, tras pulsar **Actualizar**, desapareció el banner de fallo, apareció **Datos actualizados desde el servidor.** y la fecha avanzó de `14 dic 2026, 13:20` a **`14 dic 2026, 13:32`**.
- **Estado:** Aprobado.
- **Evidencias:**

![P10 — Recuperación verificada en Diagnóstico tras restablecer FastAPI](evidencias/p10-recuperacion-diagnostico.jpg)
![P10 — Calendario sincronizado nuevamente tras recuperar el servidor](evidencias/p10-recuperacion-calendario.jpg)

---

## Revisión complementaria de v1.0.2

La versión seleccionada para la entrega pasa a ser **v1.0.2** (`versionCode: 3`), con el nuevo icono MT y el ajuste de distribución del login. Las pruebas P01–P10, RF12 y 409 documentadas arriba se realizaron con **v1.0.1**: sus resultados, fechas, checksum y capturas se conservan sin atribuirlos a la APK nueva.

### Verificaciones técnicas completadas

| Comprobación | Resultado |
| --- | --- |
| [Compilación y suites automáticas](https://github.com/DayronQV/App-Modo-Torneo/actions/runs/49441734476) | Aprobadas en GitHub Actions. |
| Versión y código fuente | `1.0.2`, `versionCode: 3`; commit `59e269cc8d200513985b2c8a5ccc5dbdbfa7d9b9`. |
| Firma | Verificada por `apksigner` en el workflow. |
| Integridad | SHA-256 del artefacto descargado coincidente con el publicado: `e62e5d5e86751d5b52678637dd3ba6eef8bdb5b76b46b3da686e41dc1be1aff6`. |
| Icono empaquetado | Recurso MT extraído de la APK e inspeccionado; no constituye todavía una prueba de visualización en el lanzador del teléfono. |
| [Descarga pública de v1.0.2](https://github.com/DayronQV/App-Modo-Torneo/releases/download/v1.0.2/modo-torneo-v1.0.2.apk) | Comprobada mediante HTTP 200 sin autenticación. |

### Revisión en Android físico — pendiente

La release permanece publicada como *prerelease*. No se ha registrado todavía el resultado de estas comprobaciones en el teléfono. Para completarlas, anota fecha, dispositivo, versión de Android, resultado real y evidencias de cada caso.

Antes de instalar esta APK, desinstala v1.0.1 porque tiene otra firma. Eso borra su sesión y copia local; inicia sesión con conexión y descarga de nuevo el torneo antes de probar el modo avión.

| Caso | Procedimiento y resultado esperado | Estado |
| --- | --- | --- |
| V02-01 — Instalación e icono | Instalar v1.0.2 y abrirla sin Expo Go. El lanzador debe mostrar el trofeo MT verde sobre fondo oscuro. | Pendiente. |
| V02-02 — Login sin teclado | Abrir el login con el teclado cerrado. La imagen y el formulario deben distribuirse según la altura disponible, sin recortes ni contenido inaccesible. | Pendiente. |
| V02-03 — Login con teclado | Enfocar correo y contraseña. La imagen debe reducirse y seguir visible; los campos, sus errores y el botón deben poder alcanzarse, desplazando el contenido si hace falta. Cerrar el teclado y comprobar que se recupera la distribución inicial. | Pendiente. |
| V02-04 — Autenticación y descarga | Iniciar sesión con una cuenta válida, descargar un torneo y consultar calendario, detalle y tabla. | Pendiente. |
| V02-05 — Reapertura offline | Sin pulsar «Cerrar sesión», cerrar completamente la app, activar modo avión y reabrirla con permiso offline vigente. Debe conservar la consulta de los datos descargados y su fecha. | Pendiente. |

No se sustituyen las evidencias de v1.0.1 por estas verificaciones técnicas. Los casos anteriores solo se marcarán aprobados cuando se realicen y se incorporen sus resultados reales.
