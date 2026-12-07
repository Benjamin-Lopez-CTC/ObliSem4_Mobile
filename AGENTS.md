This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

# Agent Rules — Frontend (Blazor / React Native)

## 1. Source of Truth (API)
- Always read `API_CONTRACT.md` (and `ObliSem4Api/` if open in the workspace) **before** writing any HTTP call, service, model, or DTO.
- **Never guess or invent** endpoints, query parameters, JSON property names, status codes, or enum values.
- Pay strict attention to exact casing and field names documented in `API_CONTRACT.md` (e.g., `idProject` vs `projectId`, `totalPagina`, `"light"`/`"dark"`, `"low"`/`"high"`, `"Pendiente"`/`"En progreso"`/`"Completado"`/`"Archivado"`).
- Handle both API error formats: ASP.NET `ValidationProblemDetails` JSON (`400`) and plain-text Spanish error messages (`400`, `401`, `403`, `404`, `409`, `500`).
- **Never modify `ObliSem4Api` backend code** unless explicitly asked.

## 2. How to Work
- Make small, focused changes — do not rewrite entire files unless explicitly asked.
- Explain every change in plain words so we understand and can defend it.
- Do not install or add new packages without asking first.
- Never read, print, commit, or write real secrets (keys, passwords, tokens, `.env` files).
- *(Optional: uncomment the line below if you want advisor-only mode here too)*
  <!-- - NEVER modify, create, or delete files unless explicitly asked to apply an edit. -->

## 3. Language & Naming
- **UI text** (labels, buttons, notices, validation messages, toasts): **Spanish**.
- **Comments**: **Spanish**
- **Code, identifiers, and file names:** **English**.

## 4. Design & Theming
- Both **Light** and **Dark** themes are required (defaulting to device/system theme when `user.theme == null`, synced via `PATCH /api/users/theme`).
- Follow `design/DESIGN_SYSTEM.md`, `design/tokens.json`, and `design/globals.css` ("Swiss Precision") as the single source of truth so styling stays consistent between web and mobile, and across all views and routes inside each client.
- **Never use raw hex/RGB color values** inside components. Use only the semantic palette tokens from `design/tokens.json` (`canvas`, `surface`, `elevated`, `hairline`, `hairlineStrong`, `ink`, `subtext`, `mutedText`, `primaryBg`, `primaryText`, `danger`, plus the 6 `accents`) with light and dark values.
  - **Blazor:** Strictly **Tailwind CSS** (no Bootstrap) using `design/globals.css` CSS variables + `.dark` class on the root (`<html>`) element.
  - **React Native (Expo):** NativeWind config mapped from `design/tokens.json` + `dark:` variants + manual toggle (`useColorScheme()`).
- Always check text/background contrast in both themes.
- Keep the API base URL configurable in **one single place** per client.

## 5. Required Frontend Behaviors
- **Immutability:** Do **not** build general edit forms for Projects, Tasks, or Subtasks — only create, status/color change (projects), complete (tasks), toggle (subtasks), single attachment upload (tasks), soft-delete (trash), restore, and admin hard-delete.
- **Confirm password:** Validate password confirmation on the client only (do not send it to the API).
- **Task color:** If a task belongs to a project (`projectId != null`), hide the color picker and display the project's `accentColor`.
- **Subtask `-T` quick-create:** Parse `"-T"` client-side with a live preview while typing, and send the parsed `string[]` in `POST /api/tasks`.
- **Attachments:** Upload via `POST /api/tasks/{id}/attachment` (`multipart/form-data`, key `file`, max 10 MB) right after creating the task. Render/open based on `attachmentType` MIME type.
- **Session:** Store JWT securely (browser storage on web, `SecureStore` on mobile). On `401`, clear token and redirect to login. On logout, clear token (and cancel local scheduled notifications on mobile).

## 6. Platform-Specific Limits
- **Blazor (Desktop only):** On narrow/mobile viewports, hide the main UI and show a Spanish notice asking the user to use a desktop browser or the mobile app. Use a collapsible sidebar (search, views, projects) and toast notifications while open.
- **React Native (Expo Go on Android):** Local scheduled notifications and **foreground** location only (no remote push or background location). Navigation via top-left drawer matching the website's sections. Geographic zone pin-drop starts at current location; completing a zoned task sends `{ zoneLatitude, zoneLongitude }` to `PATCH /api/tasks/{id}/complete` and handles `403` when outside the radius.
- **Dropped features (do not build):** recurring tasks, task dependencies, location-triggered reminders, nearby-tasks map view, Google login, biometric unlock.
