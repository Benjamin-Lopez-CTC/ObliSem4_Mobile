# Memorias — App Móvil (`ObliSem4Mobile` · Rama Firebase + Notifee)

Aplicación móvil de **Memorias** para Android construida con **React Native**, **Expo (SDK 58)**, **Expo Router**, **NativeWind (Tailwind CSS)**, **Firebase Cloud Messaging (`@react-native-firebase/messaging`)** y **Notifee (`@notifee/react-native`)** siguiendo el sistema de diseño *Swiss Precision* (modo claro y oscuro sincronizado con la API).

> **Importante — Esta rama NO funciona en Expo Go:**
> Al incluir módulos nativos personalizados (**Firebase Messaging** y **Notifee**), **Expo Go no puede ejecutar esta rama**. Se debe usar el **Development Build (`.apk` de desarrollo)** con `npx expo start --dev-client`, o generar el **APK standalone (`preview`)** vía EAS Build.

---

## 1. Requisitos previos

- **Node.js** (LTS v20+ con `npm`)
- **Development Build / APK de Memorias** instalado en un teléfono Android físico o Emulador Android *(generado con EAS Build — ver sección 5)*
- **`ObliSem4Api`** corriendo en la misma PC (y misma red Wi-Fi si se prueba desde un teléfono físico)
- **`google-services.json`** en la raíz de `ObliSem4Mobile/` *(solo si vas a compilar un nuevo APK; no es necesario si instalás un `.apk` ya compilado)*

> Los mapas interactivos y de solo lectura (`ZoneMapPicker` y `ZoneMapPreview`) usan **Leaflet + OpenStreetMap** vía `react-native-webview` (sin API key), el GPS usa `expo-location` y Cloudinary/JWT/MySQL/Firebase Admin viven en el backend.

---

## 2. Instalación de paquetes

Cloná el repositorio e instalá las dependencias desde `ObliSem4Mobile/`:

```powershell
git clone <URL_DEL_REPOSITORIO_MOBILE>
cd ObliSem4Mobile
npm install
```

> **Nota para Windows PowerShell:** Si PowerShell bloquea `npm` o `npx` con el error *"running scripts is disabled on this system"*, usá CMD/Git Bash o habilitá scripts para tu usuario con:
> ```powershell
> Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
> ```

*(Si en algún momento necesitás agregar un paquete nuevo compatible con el SDK de Expo, usá siempre `npx expo install <paquete>`).*

---

## 3. Levantar la API para conexión móvil (LAN / Emulador)

Por defecto, `launchSettings.json` en .NET escucha únicamente en `localhost`, lo cual no es accesible desde un teléfono físico, y el perfil `https` redirige a un certificado autofirmado local.

Para levantar `ObliSem4Api` lista para dispositivos móviles, entrá a la **subcarpeta interna** `ObliSem4Api/ObliSem4Api/` (donde están `ObliSem4Api.csproj` y `.env`) y ejecutá:

- **PowerShell (Windows):**
  ```powershell
  cd ..\ObliSem4Api\ObliSem4Api
  $env:ASPNETCORE_ENVIRONMENT="Development"
  dotnet run --no-launch-profile --urls "http://0.0.0.0:5026"
  ```
- **CMD (Windows):**
  ```cmd
  cd ..\ObliSem4Api\ObliSem4Api
  set ASPNETCORE_ENVIRONMENT=Development && dotnet run --no-launch-profile --urls "http://0.0.0.0:5026"
  ```
- **Bash (macOS / Linux / Git Bash):**
  ```bash
  cd ../ObliSem4Api/ObliSem4Api
  ASPNETCORE_ENVIRONMENT=Development dotnet run --no-launch-profile --urls "http://0.0.0.0:5026"
  ```

Verificá que la consola imprima:
`Now listening on: http://0.0.0.0:5026`

### Abrir el puerto 5026 en el Firewall de Windows (una sola vez)

Si desde el navegador del teléfono `http://<TU-IP-LOCAL>:5026/swagger` no carga, ejecutá en **PowerShell como Administrador**:

```powershell
New-NetFirewallRule -DisplayName "ObliSem4Api 5026" -Direction Inbound -LocalPort 5026 -Protocol TCP -Action Allow
```

Para conocer la IP Wi-Fi de tu PC en Windows, ejecutá `ipconfig` y copiá la **Dirección IPv4** del adaptador Wi-Fi (ej. `192.168.1.10`).

---

## 4. Configurar la URL de la API en la App

La URL por defecto es `http://10.0.2.2:5026` (que funciona automáticamente en **Android Studio Emulator**). Para un teléfono físico tenés dos opciones:

1. **Directamente desde la interfaz de la app (recomendado, funciona también en el APK):**
   - En la pantalla de **Iniciar sesión**, tocá el botón con el **ícono de servidor** (esquina superior derecha).
   - Ingresá `http://<TU-IP-LOCAL>:5026` (ej. `http://192.168.1.10:5026`), tocá **Probar** y luego **Guardar**. La URL queda guardada en `SecureStore` sin necesidad de recompilar.
   - *(Los administradores también pueden cambiarla desde **Administración → Servidor**).*
2. **Archivo `.env` local (opcional en desarrollo, ignorado por Git):**
   - Creá `ObliSem4Mobile/.env` con:
     ```env
     EXPO_PUBLIC_API_URL=http://192.168.1.10:5026
     ```

---

## 5. Ejecutar y compilar la App (`expo-dev-client` y EAS Build)

### Opción A — Desarrollo con recarga en vivo (requiere el APK `development` instalado)

Desde `ObliSem4Mobile/`:

```powershell
npx expo start --dev-client
```

- **Por Wi-Fi:** Abrí la app **Memorias** (Development Build) instalada en tu teléfono y conectate al servidor Metro que aparece en pantalla (o escaneá el QR).
- **Por USB (opcional):** Ejecutá primero `adb reverse tcp:8081 tcp:8081` antes de abrir la app.
- Todos los cambios en TypeScript/JS se reflejan al instante sin volver a compilar el APK (solo hace falta recompilar si cambiás `app.json` o agregás/quitás paquetes nativos).

### Opción B — Compilar APK en la nube con EAS Build

> **Nota para Windows:** Si tu carpeta tiene caracteres no ASCII (como `ñ`) o rutas largas, compilá en la nube con **EAS Build** (usa servidores Linux). El proyecto ya incluye `eas.json`, `.easignore` (para subir `google-services.json` aunque esté ignorado en Git) y `.npmrc` (`legacy-peer-deps=true` para `npm ci`).

```powershell
# 1. APK de desarrollo (con hot-reload vía --dev-client)
npx eas-cli build --profile development --platform android

# 2. APK standalone final (para entrega/demo sin PC ni Metro)
npx eas-cli build --profile preview --platform android
```

### Notificaciones Push y Pantalla Completa (Android 14+)

- Al iniciar sesión, la app registra automáticamente el token FCM en `PATCH /api/users/fcm-token` (y lo limpia al cerrar sesión).
- Las tareas de **prioridad alta** usan el canal `memorias-high-priority` con `fullScreenAction` (`USE_FULL_SCREEN_INTENT`), y las de **prioridad baja** usan `memorias-default` (además de un recordatorio local de respaldo 1 hora antes).
- En **Android 14+**, el permiso de **Alertas en pantalla completa** viene desactivado por defecto: abrí el Drawer lateral → **Usuario** → **Alertas en pantalla completa** para habilitarlo en los ajustes del sistema (se muestran en pantalla completa cuando la pantalla está bloqueada).

### Comandos de verificación

```powershell
npx tsc --noEmit     # Verificar tipos TypeScript
npm run lint         # Verificar ESLint y Prettier
```

---

## 6. Cuentas de prueba precargadas (Seed)

Tras ejecutar `dotnet ef database update` en la API, podés iniciar sesión directamente con:

| Email | Contraseña | Rol | Tema inicial |
|---|---|---|---|
| `usuario1@email.com` | `Usuario123` | `User` | Claro (`light`) |
| `usuario2@email.com` | `Usuario123` | `User` | Oscuro (`dark`) |
| `admin1@email.com` | `Admin1234` | `Admin` | Claro (`light`) |

---

## 7. Estructura del proyecto (`src/`)

```text
src/
├── app/                # Pantallas y layouts de Expo Router
│   ├── _layout.tsx     # Layout raíz (SafeAreaProvider, fuentes Inter/JetBrains Mono, Providers)
│   ├── index.tsx       # Redirección inicial según sesión
│   ├── (auth)/         # Stack público: login.tsx (con selector de servidor) y register.tsx
│   └── (drawer)/       # Drawer lateral: Panel, Tareas, Calendario, Proyectos, Historial, Papelera, Admin
├── components/         # Cards, modales, selector y vista previa de mapa Leaflet, panel de estadísticas Admin
├── context/            # AuthContext (SecureStore + 401), ThemeContext, ToastContext
├── services/           # config.ts (URL dinámica), apiClient, users, tasks, projects, location, notifications (FCM + Notifee)
├── theme/              # tokens.ts sincronizado con design/tokens.json
├── types/              # Contratos TypeScript alineados con API_CONTRACT.md
└── utils/              # Parseo de errores API, formato UTC→local de fechas y subtareas -T
```
