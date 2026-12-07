# Memorias — App Móvil (`ObliSem4Mobile`)

Aplicación móvil de **Memorias** construida con **React Native**, **Expo (SDK 58)**, **Expo Router** y **NativeWind (Tailwind CSS)** siguiendo el sistema de diseño *Swiss Precision* (`../design/tokens.json`).

---

## 1. Requisitos previos

- **Node.js** (LTS / v20+)
- **Expo Go** instalado en tu teléfono Android (o Android Emulator)
- **ObliSem4Api** corriendo en tu PC (misma red Wi-Fi si probás en teléfono físico)

> No se necesita ninguna API key externa en la app móvil: los mapas usan **Leaflet + OpenStreetMap** vía `react-native-webview`, el GPS y las notificaciones son locales en el dispositivo, y Cloudinary/JWT/MySQL viven únicamente en el backend.

---

## 2. Instalación

Desde la carpeta `ObliSem4Mobile/`:

```powershell
npm install
```

Para instalar nuevos paquetes compatibles con el SDK de Expo, usar siempre:

```powershell
npx expo install <paquete>
```

---

## 3. Levantar la API para probar desde el teléfono (LAN)

Por defecto, `launchSettings.json` en .NET hace que la API escuche solo en `localhost`, lo cual no es accesible desde un celular físico. Para exponerla en tu red Wi-Fi local:

```powershell
cd ..\ObliSem4Api
$env:ASPNETCORE_ENVIRONMENT="Development"
dotnet run --no-launch-profile --urls http://0.0.0.0:5026
```

Verificá que la consola imprima:
`Now listening on: http://0.0.0.0:5026`

### Abrir el puerto 5026 en el Firewall de Windows (una sola vez)

Si desde el navegador del teléfono `http://<TU-IP>:5026/swagger` no carga, ejecutá esto en un **PowerShell como Administrador**:

```powershell
New-NetFirewallRule -DisplayName "ObliSem4Api 5026" -Direction Inbound -LocalPort 5026 -Protocol TCP -Action Allow
```

Para conocer tu IP local en Windows, ejecutá `ipconfig` y copiá la dirección **IPv4** del adaptador Wi-Fi (ej. `192.168.1.10`).

---

## 4. Configurar la URL de la API

Tenés dos formas (la URL por defecto es `http://10.0.2.2:5026` para Android Emulator):

1. **Directamente desde la app (recomendado para la defensa y cambios de Wi-Fi):**
   - En la pantalla de **Iniciar sesión**, tocá el botón del ícono de servidor (esquina superior derecha).
   - Ingresá `http://<TU-IP>:5026`, tocá **Probar** y luego **Guardar** (se persiste en `SecureStore` sin recompilar).
2. **Archivo `.env` local (opcional, nunca se commitea):**
   - Creá `ObliSem4Mobile/.env` con:
     ```env
     EXPO_PUBLIC_API_URL=http://192.168.1.10:5026
     ```

---

## 5. Ejecutar la app

Desde `ObliSem4Mobile/`:

```powershell
npx expo start
```

Escaneá el código QR con **Expo Go** en Android (o presioná `a` para abrir en Android Emulator).

### Comandos útiles

```powershell
npx tsc --noEmit     # Verificar tipos TypeScript
npm run lint         # Verificar ESLint y Prettier
npx expo-doctor      # Diagnosticar configuración y dependencias
```

---

## 6. Estructura del proyecto (`src/`)

```text
src/
├── app/                # Pantallas y layouts de Expo Router
│   ├── _layout.tsx     # Layout raíz (fuentes Inter/JetBrains Mono, Providers, guard de sesión)
│   ├── index.tsx       # Redirección inicial según sesión
│   ├── (auth)/         # Stack público: login.tsx y register.tsx
│   └── (drawer)/       # Drawer superior izquierdo: Panel, Tareas, Proyectos, Papelera, Admin
├── components/         # Componentes reutilizables (AppDrawerContent, cards, modales, mapa)
├── context/            # AuthContext (SecureStore + 401), ThemeContext, ToastContext
├── services/           # config.ts (URL dinámica), apiClient, users, tasks, projects, location, notifications
├── theme/              # tokens.ts sincronizado con design/tokens.json
├── types/              # Contratos TypeScript alineados con API_CONTRACT.md
└── utils/              # Parseo de errores API, formato de fechas y subtareas -T
```
