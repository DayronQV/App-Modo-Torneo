# Compilación y distribución de la APK Android (Issue #17)

Esta guía documenta cómo generar y reproducir la APK autónoma y firmada de **Modo Torneo** (`ec.edu.upse.modotorneo`) apuntando al backend público HTTPS de la issue #16.

## Configuración de entrega

- **Nombre de la aplicación:** `Modo Torneo`
- **Paquete Android (`applicationId`):** `ec.edu.upse.modotorneo`
- **Versión:** `1.0.1` (`versionCode: 2`)
- **Origen HTTPS de la API (`EXPO_PUBLIC_API_URL`):** `https://3-210-113-156.sslip.io` *(sin `/api/v1`; el cliente HTTP añade `/api/v1` automáticamente y en modo release rechaza URLs `http://`)*

## Opción 1: Compilación reproducible con GitHub Actions (recomendada)

El workflow [`.github/workflows/build-android-apk.yml`](../.github/workflows/build-android-apk.yml) ejecuta todas las pruebas de TypeScript y Node.js, genera el proyecto Android con Expo Prebuild, firma la APK en modo `release`, verifica la firma con `apksigner` y publica el artefacto (y opcionalmente el release en GitHub).

Desde GitHub (pestaña **Actions → Compilar APK Android (Modo Torneo) → Run workflow**) o con GitHub CLI:

```powershell
gh workflow run build-android-apk.yml `
  -f api_url="https://3-210-113-156.sslip.io" `
  -f release_tag="v1.0.1" `
  -f publish_release=false
```

Para publicar directamente en **GitHub Releases**, cambia `publish_release=true` (o sube la APK descargada y verificada con `gh release create v1.0.0 ...`).

Si se desea reutilizar un keystore fijo entre versiones, configura los secretos de repositorio `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` y `ANDROID_KEY_PASSWORD` sin guardar archivos `.keystore` en Git.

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

1. Si tenías una versión anterior instalada con un keystore distinto (por ejemplo `v1.0.0`), desinstálala primero en el teléfono.
2. Descarga `modo-torneo-v1.0.1.apk` en el dispositivo Android e instálala (permitiendo instalación desde el navegador o gestor de archivos).
3. Comprueba que la app abre y funciona **sin Expo Go** y con el entorno de desarrollo apagado.
4. Desde una red externa (por ejemplo datos móviles), inicia sesión con una cuenta de demostración y descarga el snapshot del torneo.
5. Cierra completamente la app desde aplicaciones recientes, activa el **modo avión** (sin Wi-Fi ni datos móviles), vuelve a abrir **Modo Torneo** y confirma que cargan el calendario, el detalle del partido y la tabla de posiciones desde SQLite junto a su última actualización.
