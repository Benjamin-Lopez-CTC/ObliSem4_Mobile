# Memorias — Feature Comparison: Desktop Web (`ObliSem4Desktop`) vs. Mobile (`ObliSem4Mobile`)

> Last audited: **2026-12-12** against the current codebases of `ObliSem4Desktop` (Blazor Interactive Server + Tailwind CSS v4), `ObliSem4Mobile` (React Native / Expo SDK 58 + NativeWind), and `ObliSem4Api` (.NET 10 + MySQL).

---

## 1. High-Level Parity Matrix

| Module / Capability | Desktop Web (`ObliSem4Desktop`) | Mobile App (`ObliSem4Mobile`) | Status |
|---|---|---|---|
| **Authentication (Login / Register / Logout)** | Implemented (`Login.razor`, `Register.razor`) | Implemented (`login.tsx`, `register.tsx`) | Parity *(minor `403` diff — see §3.3)* |
| **Blocked-User Enforcement (`isBlocked`)** | Blocked by API (`403` login / `401` JWT), generic login error text | Full UI message on `403` + Admin block/unblock controls | **Mobile ahead** |
| **Dynamic API Server URL Switcher** | Static (`appsettings.json`) | Runtime editor + connection tester (`Login` & `Admin`) | **Platform-specific (Mobile)** |
| **Theme Sync (`Sistema` / `Claro` / `Oscuro`)** | Implemented (`theme.js` + `PATCH /api/users/theme`) | Implemented (`ThemeContext` + `PATCH /api/users/theme`) | Full parity |
| **Navigation Shell** | Collapsible left sidebar (`NavMenu.razor`) + narrow-screen blocker | Swipeable top-left Drawer (`AppDrawerContent.tsx`) + dynamic safe-area insets | **Platform-specific** |
| **Dashboard (`Panel`)** | 4-card row + filters + projects strip + 3-column buckets (`Vencidas` / `Hoy` / `Próximas`) | 2×2 KPI grid + filters + projects strip + segmented tabs (`Vencidas` / `Hoy` / `Próximas`) | Full parity *(adapted layout)* |
| **Tasks List (`Todas las tareas`)** | Live search, filters, `10/20/50` page size, range summary, `?projectId=` deep-link | Live search, collapsible filters, **`sortBy`/`sortDesc` ordering**, `10/20/50` page size, range summary | **Mobile ahead** *(Web missing `sortBy` — see §3.5)* |
| **Task Creation & `-T` Subtasks** | Modal with `-T` live preview, project color inheritance, 10 MB upload, `0/500` counter | Bottom sheet with `-T` live preview, project color inheritance, 10 MB upload, `0/100` & `0/500` counters, **48h email notice**, **Leaflet GPS zone picker** | **Mobile ahead + Platform-specific** |
| **Task Completion & Uncompletion** | Toggle complete/pending; blocks completing zoned tasks on web (*"Solo app móvil"*) | Toggle complete/pending; **foreground GPS check-in** on zoned tasks (`403` handling) | **Platform-specific** |
| **Attachments Preview (`AttachmentPreview`)** | Image lightbox, HTML5 `<audio>`, inline PDF `<iframe>`, archive SVG, download | Image lightbox, `expo-audio` inline player, `expo-web-browser` PDF opener, 3-band archive badge | Full parity *(native vs web viewers)* |
| **Calendar View (`Calendario`)** | 2-column side-by-side month grid + day panel, month task count badge, autofills due date | Vertical month grid + day list, pull-to-refresh, autofills due date, **continuous project span underlines + active projects strip** | **Mobile ahead** *(see §3.8)* |
| **Projects List & Detail** | **Manual** status selection/cycling, search, sort, color picker, progress bar | **Automatic** status lifecycle (`Pendiente` → `En progreso` → `Completado`), **`Vencido` badge**, **`Archivar` button** | **Divergent behavior** *(see §3.4)* |
| **User History (`Historial`)** | **Not built yet** *(approved design spec in §3.2 & `HistoryOption2_TwoPaneVertical.html`)* | Implemented (`history.tsx`): personal summary, streaks, filters, collapsible dates, single left-axis timeline | **Mobile only so far** *(see §3.2)* |
| **Trash (`Papelera`)** | `Tareas` / `Proyectos` tabs, individual & **`Restaurar todas/todos`** restore, `10/20/50` page size, `?tab=projects` | `Tareas` / `Proyectos` tabs, individual & **`Restaurar todas/todos`** restore, `10/20/50` page size, **search bar**, **read-only task detail**, **Admin permanent delete** | **Mobile ahead** *(see §3.6)* |
| **Admin Panel (`Administración`)** | Floating shield button on Dashboard links to `/admin`, **page not built yet (`404`)** | Full 5-tab panel: **Estadísticas**, **Usuarios** (block/unblock), **Tareas** (hard-delete), **Proyectos** (hard-delete), **Servidor** | **Mobile only so far** *(see §3.1)* |
| **Notifications** | In-app toasts (`ToastService`) + backend 48h high-priority email (`UTC-3`) | In-app toasts + **Firebase (FCM) + Notifee** (`fullScreenAction` on `high` priority, background/killed delivery, local 1h fallback trigger) | **Platform-specific** |

---

## 2. Intentional Platform-Specific Differences (By Design)

These differences follow `AGENTS.md` and each platform's hardware/form-factor constraints:

### 2.1 Viewport & Navigation
- **Desktop Web (`ObliSem4Desktop`):**
  - Desktop-only: below the `md` breakpoint (`< 768px`), `MainLayout.razor` hides the app and renders a Spanish notice (*"Disponible solo en escritorio"*).
  - Persistent collapsible left sidebar (`NavMenu.razor`) with main routes, live project list, and bottom-left **Usuario** popover (email, role, theme selector, logout).
  - Manual **Actualizar** buttons on `Home.razor` and `Calendar.razor`.
- **Mobile (`ObliSem4Mobile`):**
  - Top-left swipeable Drawer (`AppDrawerContent.tsx`) matching the web sidebar's sections, live projects list (refreshed on drawer open and mutations), and bottom **Usuario** menu.
  - Native **pull-to-refresh** (`RefreshControl`) on every scrollable screen.
  - Dynamic **safe-area insets** (`SafeAreaProvider` + `useSafeAreaInsets` + `navigationBarTranslucent` on modals) so bottom action bars, FABs, and toasts automatically clear both Android 3-button navigation and gesture navigation.

### 2.2 Geographic Zones & GPS Check-In
- **Mobile (`ObliSem4Mobile`):**
  - `CreateTaskModal.tsx` embeds `ZoneMapPicker.tsx` (`react-native-webview` + Leaflet + OpenStreetMap, zero API key required): centers on foreground GPS (`expo-location`), supports tap pin-drop, `100m` / `250m` / `500m` / `1000m` radius presets with live circle fitting, and reverse geocoding (`zoneAddress`).
  - `TaskDetailModal.tsx` embeds `ZoneMapPreview.tsx` (read-only non-draggable Leaflet map showing the pin and accent-colored radius circle), an **Abrir mapa** button to launch the coordinates in external Maps, and a *"Sin dirección registrada"* fallback when `zoneAddress` is empty.
  - Completing a zoned task fetches foreground GPS coordinates and sends `{ zoneLatitude, zoneLongitude }` to `PATCH /api/tasks/{id}/complete`, displaying the API's Spanish `403` error if the user is outside the radius.
- **Desktop Web (`ObliSem4Desktop`):**
  - `CreateTaskModal.razor` omits the map picker and displays a note explaining that geographic zones are mobile-only.
  - `TaskCard.razor` and `TaskDetailModal.razor` display the task's zone address and radius as read-only metadata; attempting to complete a pending zoned task shows an info toast (*"Esta tarea tiene zona geográfica y debe completarse desde la app móvil"*).
  - *Note:* Once completed, **uncompleting** (`Marcar como pendiente`) works on **both** Web and Mobile because the API skips the GPS check when clearing `CompletedAt`.

### 2.3 Session Storage & Runtime Server Configuration
- **Mobile (`ObliSem4Mobile`):**
  - Persists JWT, expiration, user profile, and custom API URL in encrypted device storage (`expo-secure-store`), surviving app restarts.
  - Includes a runtime **Servidor API** URL editor + connectivity tester (`/swagger/index.html` ping with 5s timeout) on both the **Login** screen (top-right server icon) and the **Admin** panel (`Servidor` tab) so LAN IPs or Android Emulator `http://10.0.2.2:5026` can be switched without rebuilding.
- **Desktop Web (`ObliSem4Desktop`):**
  - Holds JWT and `UserReadDto` in scoped in-memory `SesionService` for the active Blazor Server circuit (refreshing the browser tab requires logging in again) and reads `ApiSettings:BaseUrl` from `appsettings.json`.

### 2.4 Push & Local Device Notifications
- **Mobile (`ObliSem4Mobile`) + API (`ObliSem4Api`):**
  - **Remote Push (FCM → Notifee):** On login/session restore, Mobile requests Android notification permissions, ensures the `memorias-high-priority` (`HIGH` importance) and `memorias-default` (`DEFAULT` importance) channels, and registers its FCM device token via `PATCH /api/users/fcm-token` (cleared to `null` on logout).
  - `DueTaskReminderService.cs` polls every **1 minute** and sends **data-only** high-priority FCM messages (`FcmService.cs`) for pending tasks due within `-5..+15` minutes (`DuePushSent` tracked per task). `index.js` (`setBackgroundMessageHandler`) and `onMessage` render them through Notifee even when the app is backgrounded or swiped closed.
  - High-priority tasks attach `fullScreenAction` (`USE_FULL_SCREEN_INTENT`), with an **"Alertas en pantalla completa"** shortcut in the Drawer's `Usuario` menu for Android 14+ devices.
  - **Local fallback (`scheduleTaskReminder`):** Tasks created on Mobile with a future `dueDate` also schedule a local Notifee trigger (`dueDate - 1h`, or `dueDate` if `<1h` away). `ObliSem4Api` also exposes `POST /api/users/test-push?priority=high|low`.
- **Desktop Web (`ObliSem4Desktop`):**
  - Uses in-app toast notifications (`ToastService`) while open, relying on `DueTaskReminderService` for 48h high-priority email reminders (and tasks created on Web automatically trigger FCM pushes to the user's logged-in Mobile device).

### 2.5 Attachment Viewers
- **Desktop Web (`AttachmentPreview.razor`):** Inline HTML5 `<audio controls>`, inline `<iframe src="...#toolbar=0">` PDF preview + open button, full-viewport dark image lightbox, monochrome stacked archive SVG, generic download chip.
- **Mobile (`AttachmentPreview.tsx`):** Inline native audio player via `expo-audio` (`useAudioPlayer` + progress bar + play/pause), full-screen dark image lightbox `Modal`, external PDF/file viewer via `expo-web-browser`, 3-color stacked archive icon using semantic accent tokens.

### 2.6 UTC Storage vs. Local Time (`UTC-3`)
- **Backend (`ObliSem4Api`):** `AppDbContext.ConfigureConventions` applies `UtcDateTimeConverter` / `UtcNullableDateTimeConverter` so all `DateTime` values read from MySQL keep `DateTimeKind.Utc` and serialize with a trailing `Z`. `DueTaskReminderService` converts email `DueDate` values to `America/Montevideo` (`UTC-3`).
- **Mobile (`ObliSem4Mobile`):** `parseUtcDate()` in `src/utils/format.ts` normalizes ISO timestamps to UTC before calling `toLocaleString('es-UY')`, ensuring local `UTC-3` display.
- **Desktop Web (`ObliSem4Desktop`):** Because the API now emits `Z`, Razor views should ensure `.ToLocalTime()` is used wherever `DueDate`, `CreatedAt`, or `CompletedAt` are formatted.

---

## 3. Feature Divergences & Implementation Gaps Between Clients

These are concrete functional differences where Mobile currently implements features or rules that Desktop Web does not yet have:

### 3.1 Admin Panel (`/admin` vs. `src/app/(drawer)/admin.tsx`)
- **Mobile (`ObliSem4Mobile`):** Complete Admin suite accessed from the Dashboard's lower-right floating shield button (with non-admin route redirect guard) featuring **5 tabs**:
  1. **Estadísticas (`AdminStatsPanel.tsx`):**
     - Fetches `GET /api/users`, `GET /api/projects/admin`, and all pages of `GET /api/tasks/admin` (`isDeleted: false` and `isDeleted: true`, `pageSize: 100`) with zero extra backend endpoints.
     - **2×2 global KPI grid:** Total Users (`activos · bloqueados · admins`), Total Tasks (`activas · papelera`), Global Completion Rate (`%`), and On-Time `%` (matching `TasksService.GetDashboardAsync`: `completedAt <= dueDate` over completed tasks with `dueDate != null`).
     - **Task breakdown bars:** By status (`Completadas`, `Pendientes`, `Vencidas`, `En papelera`), by priority (`Alta` vs `Baja` + overdue `Alta` alert badge), and feature adoption (`Con zona GPS`, `Con adjunto`, `Con subtareas` + subtask completion `%`, `Asignadas a proyecto`).
     - **Project breakdown:** Active vs. trash counts, average active progress `%`, `Fuera de plazo` count (`endDate < today` while neither completed nor archived), and horizontal bars per status (`Pendiente`, `En progreso`, `Completado`, `Archivado`).
     - **User Activity Leaderboard:** Spotlight cards (*Más activo* & *Mejor cumplimiento*) + per-user task stats (`total`, `hechas`, `pendientes`, `vencidas`, `%` bar); tapping a user jumps to their tasks in the **Tareas** tab.
     - **Recent activity & system extras:** Created tasks/projects in the last **7 days** and **30 days**, user theme distribution (`Sistema` / `Claro` / `Oscuro`), and high-priority email reminders sent (`dueEmailSent == true`).
  2. **Usuarios:** Search by email/ID, role & `Bloqueado` badges, **Bloquear / Desbloquear** account button (`PATCH /api/users/{id}/block` with self-block protection and `ConfirmModal`), and **Ver tareas** shortcut.
  3. **Tareas:** Global task browser (`GET /api/tasks/admin`) with live search, horizontal user filter (`userId`), `Activas` / `En papelera` toggle, `creatorEmail` badge, read-only detail modal, pagination, and **`Eliminar permanente`** (`DELETE /api/tasks/{id}/hard`).
  4. **Proyectos:** Global project browser (`GET /api/projects/admin`) with name search, `Todos` / `Activos` / `En papelera` scope filter, and **`Eliminar permanente`** (`DELETE /api/projects/{id}/hard`).
  5. **Servidor:** Live API base URL editor, connection tester, and reset *(mobile-specific)*.
- **Desktop Web (`ObliSem4Desktop`):**
  - `Home.razor` renders the floating Admin shield button (`<a href="/admin">`) when `Role == "Admin"`, **but `Admin.razor` has not been created yet** (navigating to `/admin` renders `NotFound.razor`).
  - `UserReadDto.cs` and `UserApiService.cs` on Desktop do not yet include `IsBlocked` or `PATCH /api/users/{id}/block`.

### 3.2 User History View (`/history` vs. `src/app/(drawer)/history.tsx`) — *Web Design & Behavior Spec*
- **Mobile (`ObliSem4Mobile`):** Implemented in `src/app/(drawer)/history.tsx` and linked in `AppDrawerContent.tsx` (`Historial`, right below `Proyectos`).
- **Desktop Web (`ObliSem4Desktop` — Pending Implementation):**
  - **Approved Visual Reference:** See `design/reference/HistoryOption2_TwoPaneVertical.html` (**Mode A: `1 Eje Vertical` — 2-Pane Sticky Summary + Single Left-Leaning Vertical Axis**). The single left-aligned vertical spine was chosen over horizontal columns and center-alternating branches for natural mouse-wheel scrolling and clean alignment with Mobile.
  - **Route & Sidebar Placement:** `@page "/history"`, added to `NavMenu.razor` right below `Proyectos` and above `Papelera` (with a clock/history SVG icon).
  - **Data Sources (100% existing endpoints, no API changes):**
    - Active tasks across all pages: `GET /api/tasks?isDeleted=false&pageSize=100&page=1..totalPagina`
    - Active projects: `GET /api/projects?isDeleted=false`
  - **Desktop 2-Pane Grid (`grid-template-columns: 310px minmax(0, 1fr)` on `lg+`):**
    1. **Left Sticky Rail (`position: sticky; top: 24px`):**
       - **Resumen personal card:** 2×2 mini-stat grid (`Completadas`, `A tiempo %`, `Racha activa` in consecutive days ending today/yesterday + `Mejor: Xd`, and `Check-in GPS` count of completed zoned tasks) + global completion rate progress bar (`completadas / activas`).
       - **Filtrar eventos card:** Search input (filters by title, description, project name, tag) + vertical filter buttons with live event counts:
         - `Toda la actividad` (`all`)
         - `Tareas completadas` (`done` — includes regular completions and GPS check-ins)
         - `Check-ins en zona GPS` (`gps` — completed tasks with `zoneLatitude != null && zoneLongitude != null`)
         - `Tareas creadas` (`created`)
         - `Hitos de proyectos` (`project`)
    2. **Right Chronological Stream (Single Left Vertical Axis):**
       - **Bulk Collapse/Expand Action:** Top-right **`Contraer fechas` / `Expandir fechas`** button whenever more than one date group is visible, matching Mobile's behavior so busy days don't require excessive scrolling.
       - **Left Spine & Collapsible Date Nodes:** Continuous `2px` vertical spine (`--border-strong`) on the left with `12px` circular nodes (`--acc-green` for `Hoy`, `--text-ink` for earlier dates). Each date pill (`Hoy · Miércoles 9 de diciembre · 3`, `Ayer · ...`) is clickable with a chevron icon to collapse/expand that day's event cards while keeping the count badge visible.
       - **Synthesized Event Types (sorted descending by timestamp):**
         - `Completada` (green pill, at `task.CompletedAt`): shows `A tiempo` / `Completada tras vencer`, `X/Y subtareas`, and project accent chip. Clicking opens `TaskDetailModal`.
         - `Check-in GPS` (orange pill, at `task.CompletedAt` when task has zone): shows `zoneAddress` and `Radio Xm verificado`. Clicking opens `TaskDetailModal`.
         - `Tarea creada` (blue pill, at `task.CreatedAt`): shows priority (`Alta`/`Baja`), subtask count, zone/attachment indicators, and project accent chip. Clicking opens `TaskDetailModal`.
         - `Proyecto · {Status}` / `Proyecto completado` (purple pill, at `project.CreatedAt`): shows `completeTasks/tasksCount (progressPercent%)` and formatted date range. Clicking navigates to `/projects/{id}`.

### 3.3 Blocked-User Login Feedback (`POST /api/users/login` → `403`)
- **Mobile (`login.tsx`):** Displays the exact Spanish message returned by the API on `403 Forbidden` (*"Tu cuenta ha sido bloqueada por un administrador."*).
- **Desktop Web (`Login.razor`):** Only checks `HttpStatusCode.Unauthorized` (`401` → *"Credenciales inválidas."*) and falls back to generic *"Error al iniciar sesión."* on `403` instead of surfacing the API's blocked-account message.

### 3.4 Project Status Lifecycle & Overdue Project Indicator
- **Mobile (`ObliSem4Mobile` — Target Spec for Web Parity):**
  - **Creation:** Cannot freely pick any status; starts as `En progreso` if `startDate <= today` (local `YYYY-MM-DD`), otherwise `Pendiente`. Only creatable from Projects list (`projects/index.tsx` — removed from Dashboard).
  - **Automatic progression (`projectsService.ts` → `resolveEffectiveStatus` & `reconcileById`):**
    - If `status === 'Archivado'`, keep `Archivado` (never auto-changed).
    - If `tasksCount > 0 && completeTasks === tasksCount` → **`Completado`**.
    - Otherwise, if `completeTasks > 0 || (startDate && startDate <= today)` → **`En progreso`**.
    - Otherwise → **`Pendiente`** (reverts from `Completado` to `En progreso` if a task is uncompleted or added).
    - Synced automatically via `PATCH /api/projects/{id}/status` whenever projects load or a task belonging to the project is created, completed/uncompleted, or trashed/restored.
  - **Overdue project warning (`isProjectOverdue`):** If `endDate < today && status !== 'Completado' && status !== 'Archivado'`, projects do **not** autocomplete; `ProjectCard.tsx` and `projects/[id].tsx` display a red **`Vencido` / `Plazo vencido`** badge and highlight the date range in danger red.
  - **Manual Archive only:** An explicit **`Archivar` / `Desarchivar`** button sits next to the Trash button on `ProjectCard.tsx` and `projects/[id].tsx` (toggling between `Archivado` and the resolved active status). Manual status cycling on cards and free-select dropdowns are removed.
- **Desktop Web (`ObliSem4Desktop` — Pending Transfer):**
  - Still uses **manual status controls**: `Home.razor` still has a create-project button; `CreateProjectModal.razor` shows a manual `Pendiente` / `En progreso` picker; `Projects.razor` allows clicking the status badge on `ProjectCard.razor` (`AllowStatusCycle="true"`) to cycle through all 4 statuses; `ProjectDetail.razor` renders a 4-option `<select>` dropdown.
  - Does not yet compute automatic status transitions, `Vencido` badges, or the `Archivar`/`Desarchivar` button next to Trash.

### 3.5 Tasks Screen Ordering (`sortBy` & `sortDesc`)
- **Mobile (`tasks.tsx`):** Exposes an **Ordenamiento** bar connected to the API's `sortBy` (`createdAt`, `dueDate`, `priority`, `name`, `completedAt`) and `sortDesc` (`Asc` / `Desc`), plus `10/20/50` page-size selector and `"Mostrando X–Y de Z"`.
- **Desktop Web (`Tasks.razor`):** Has `10/20/50` page-size selector, `"Mostrando X–Y de Z"`, and `?projectId=` URL query deep-linking, **but does not yet expose `sortBy` / `sortDesc` controls** (`TaskFilterDto.cs` and `TaskApiService.cs` on Desktop don't pass `sortBy`/`sortDesc` yet).

### 3.6 Trash Screen (`Trash.razor` vs. `trash.tsx`)
- Both Web and Mobile now support `Tareas` / `Proyectos` tabs, individual restore, **`Restaurar todas` / `Restaurar todos`** bulk restore with `ConfirmModal`, and `10 / 20 / 50` page-size selection with `"Mostrando X–Y de Z"`.
- **Mobile (`trash.tsx`) additionally has:**
  - Unified **search bar** (debounced API `search` for trashed tasks + local name/description filter for trashed projects).
  - Tapping a trashed task opens **`TaskDetailModal` in read-only mode** to inspect subtasks/attachments before restoring.
  - Admin-only **`Eliminar definitivo` (hard-delete)** buttons (with `ConfirmModal`) directly inside Trash for both tasks and projects.
- **Desktop Web (`Trash.razor`) additionally has:** `?tab=projects` URL query deep-link support.

### 3.7 Minor Form & Housekeeping Differences
- **High-priority 48h email notice:** Mobile `CreateTaskModal.tsx` displays an orange notice under the priority selector when `Alta` is chosen, reminding the user that an email will be sent 48h before `dueDate` to their login email. Web `CreateTaskModal.razor` does not show this notice.
- **Title/Name character counter (`0 / 100`):** Mobile shows live counters on both Title/Name (`0 / 100`) and Description (`0 / 500`); Web currently shows the counter on Description (`0 / 500`) only.
- **Starter template leftovers on Web:** `ObliSem4Desktop` still has unused template files (`Counter.razor`, `Weather.razor`, and `wwwroot/lib/bootstrap/`—not referenced by `App.razor`, which uses Tailwind CSS v4).

### 3.8 Calendar Project Span Underlines (`Calendar.razor` vs. `calendar.tsx`)
- **Mobile (`calendar.tsx`):**
  - Renders **continuous `1.5px` accent-colored span lines** under each 7-column week row (`Lun`–`Dom`) for active (non-archived) projects that have a `startDate`, packed into **max 2 lanes per week** (with a `+N más` overflow label if more overlap).
  - **Visual endpoints & week wrapping:** Real `startDate` and `endDate` columns render a crisp vertical **`1.5px × 5px` end-lip** (`|━━━━━|`). When a project spans across Sunday into Monday, the edge renders **3 trailing dashes** (`- -`) to show continuation without crowding.
  - **Open-ended projects (`endDate == null`):** Render the start lip followed by a **smooth 3-day `linear-gradient` fade-out** (`alpha 1 → 0`), wrapping across week boundaries if needed.
  - **Selected-day strip:** Tapping any day displays a horizontal **`Proyectos activos (N)`** strip of clickable project pills (accent dot, name, date range / `Sin fin`) that navigate directly to `projects/[id]`.
- **Desktop Web (`Calendar.razor`):**
  - Currently displays task dots/badges by `dueDate` only — does **not** yet render project span underlines or an active-projects strip per day.

---

## 4. Remaining Roadmap

1. **Mobile (`ObliSem4Mobile` — Feature-Complete):**
   - All screens, animations, `ZoneMapPreview`, Calendar project timelines, Firebase (FCM) + Notifee push/local notifications, UTC-3 formatting, and EAS config (`eas.json`, `.easignore`, `app.json`) are implemented and verified on device (`development` build).
   - **Final release step:** Run `npx eas-cli build --profile preview --platform android` to produce the standalone `.apk` for final submission/demo.
2. **Desktop Web Parity Catch-Up (`ObliSem4Desktop`):**
   - **Project Status Lifecycle (§3.4):** Port `resolveEffectiveStatus` + `reconcileById` + `isProjectOverdue` (`Vencido` / `Plazo vencido` badge) + `Archivar`/`Desarchivar` button next to Trash; remove manual status cycling (`AllowStatusCycle`), 4-status dropdown, and Dashboard `+ Nuevo proyecto` button.
   - **User History (§3.2):** Implement `History.razor` (`/history`) following §3.2 and `design/reference/HistoryOption2_TwoPaneVertical.html` (`1 Eje Vertical`).
   - **Admin Panel (§3.1):** Implement `Admin.razor` (`/admin`) (`Estadísticas`, `Usuarios` block/unblock, `Tareas` & `Proyectos` permanent delete).
   - **Calendar Project Underlines (§3.8):** Add project span underlines + `Proyectos activos` day strip to `Calendar.razor`.
   - **Tasks & Login Polish (§3.3, §3.5, §3.7):** Add `sortBy` / `sortDesc` controls to `Tasks.razor`, surface the API's `403` blocked-user message in `Login.razor`, ensure `.ToLocalTime()` on displayed UTC timestamps (§2.6), and optionally add Trash search/detail/Admin hard-delete (§3.6).
