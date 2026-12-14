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
| **Fecha de ejecución (P01–P05 y RF12)** | 14 de diciembre de 2026 |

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
| **P06–P10** | Escritura confirmada, conflicto de versión, refresco remoto y caída/recuperación del backend | Pendiente (Issue #19) | Se registrará en la issue #19 |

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

*Pendiente de ejecución y documentación en la issue #19 (intento de registro de marcador sin red, conflicto de versión `409 CONFLICTO_VERSION`, actualización tras cambio desde otra sesión, caída del backend con Internet activo y recuperación sin reinstalar).*
