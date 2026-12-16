# Compilación y distribución de la APK Android (Issue #17)

Esta guía documenta cómo generar y reproducir la APK autónoma y firmada de **Modo Torneo** (`ec.edu.upse.modotorneo`) apuntando al backend público HTTPS de la issue #16.

## Configuración de entrega

- **Nombre de la aplicación:** `Modo Torneo`
- **Paquete Android (`applicationId`):** `ec.edu.upse.modotorneo`
- **Versión:** `1.0.2` (`versionCode: 3`)
- **Origen HTTPS de la API (`EXPO_PUBLIC_API_URL`):** `https://3-210-113-156.sslip.io` *(sin `/api/v1`; el cliente HTTP añade `/api/v1` automáticamente y en modo release rechaza URLs `http://`)*

## APK publicada v1.0.2

- [Descarga directa de la APK](https://github.com/DayronQV/App-Modo-Torneo/releases/download/v1.0.2/modo-torneo-v1.0.2.apk).
- [Notas de versión y checksum](https://github.com/DayronQV/App-Modo-Torneo/releases/tag/v1.0.2).
- [Compilación verificada en GitHub Actions](https://github.com/DayronQV/App-Modo-Torneo/actions/runs/49441734476), desde el commit `59e269cc8d200513985b2c8a5ccc5dbdbfa7d9b9` y el tag `v1.0.2`.
- **SHA-256:** `e62e5d5e86751d5b52678637dd3ba6eef8bdb5b76b46b3da686e41dc1be1aff6`.

Incluye el icono MT y el login que reduce la foto del estadio al abrir el teclado. Está publicada como *prerelease*, con pruebas automáticas y firma verificadas. La revisión complementaria en Android físico está aprobada según la confirmación de Dayron registrada el 16 de diciembre de 2026 en [docs/pruebas.md](pruebas.md). Las pruebas funcionales y capturas anteriores siguen identificadas como v1.0.1.

## Opción 1: Compilación reproducible con GitHub Actions (recomendada)

El workflow [`.github/workflows/build-android-apk.yml`](../.github/workflows/build-android-apk.yml) ejecuta todas las pruebas de TypeScript y Node.js, genera el proyecto Android con Expo Prebuild, firma la APK en modo `release`, verifica la firma con `apksigner` y publica el artefacto (y opcionalmente el release en GitHub).

Para compilar el mismo código, en GitHub abre **Actions → Compilar APK Android (Modo Torneo) → Run workflow**, selecciona el tag `v1.0.2` y escribe `release_tag=v1.0.2` y `publish_release=false`. Con GitHub CLI:

```powershell
gh workflow run build-android-apk.yml `
  --ref v1.0.2 `
  -f api_url="https://3-210-113-156.sslip.io" `
  -f release_tag="v1.0.2" `
  -f publish_release=false
```

El ejemplo genera un artefacto sin reemplazar la APK ya publicada. Para una entrega posterior, actualiza `expo.version` y `android.versionCode`, compila la referencia correspondiente y usa un tag nuevo. `release_tag` solo determina el nombre del archivo: no cambia la versión interna de Android. La opción `publish_release=true` publica la release y puede sobrescribir los archivos de un tag existente; no se usa para reproducir una entrega ya publicada.

Para reutilizar un keystore fijo entre versiones, configura los secretos de repositorio `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` y `ANDROID_KEY_PASSWORD` sin guardar archivos `.keystore` en Git. Sin esos secretos el workflow crea una firma nueva en cada ejecución, por lo que recompilar el mismo código no garantiza una APK con la misma firma o el mismo checksum.

## Opción 2: Compilación con Expo EAS Build

El archivo [`mobile/eas.json`](../mobile/eas.json) define los perfiles `apk` y `production` con `buildType: "apk"` y `EXPO_PUBLIC_API_URL` apuntando al origen HTTPS de entrega:

```powershell
Set-Location mobile
npx eas-cli login
npx eas-cli build --platform android --profile production
```

## Opción 3: Compilación local con Android SDK

Requiere Node.js 24, JDK 21 y Android SDK (`ANDROID_HOME`):

```powershell
Set-Location mobile
npm ci
$env:EXPO_PUBLIC_API_URL = "https://3-210-113-156.sslip.io"
npx expo prebuild --platform android --clean
Set-Location android
.\gradlew.bat assembleRelease
```

## Verificación en un teléfono Android físico

1. Para pasar de v1.0.1 a esta v1.0.2, desinstala primero la anterior: sus firmas son diferentes. Se eliminan su sesión y sus datos locales, pero no la información del servidor.
2. Descarga [modo-torneo-v1.0.2.apk](https://github.com/DayronQV/App-Modo-Torneo/releases/download/v1.0.2/modo-torneo-v1.0.2.apk) en el dispositivo Android e instálala (permitiendo instalación desde el navegador o gestor de archivos).
3. Comprueba que la app abre y funciona **sin Expo Go** y con el entorno de desarrollo apagado.
4. Desde una red externa (por ejemplo datos móviles), inicia sesión con una cuenta de demostración y descarga el snapshot del torneo.
5. Cierra completamente la app desde aplicaciones recientes, activa el **modo avión** (sin Wi-Fi ni datos móviles), vuelve a abrir **Modo Torneo** y confirma que cargan el calendario, el detalle del partido y la tabla de posiciones desde SQLite junto a su última actualización.
6. Comprueba que el lanzador muestra el icono MT y que el login distribuye el contenido con el teclado cerrado y conserva una foto reducida al escribir. Registra el dispositivo, el resultado real y las capturas en la sección de v1.0.2 de [docs/pruebas.md](pruebas.md).
