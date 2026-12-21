# Prioritized Implementation Plan — Aura V3

**Basis:** Findings verified in [`AUDIT.md`](file:///f:/apx/Windows/AUDIT.md)  
**Status:** Proposed plan awaiting user approval. No source files have been modified.

---

## Priority Overview

- **Phase 1 (P0 — Security, Privacy Leaks, & Correctness Bugs):** Fix localhost CSRF vulnerability, main-process IPC validation, Privacy Shield leaks, click-through safety, and remove fake startup notifications.
- **Phase 2 (P1 — Real Windows 11 Integrations & Generic App Routing):** Replace simulated notifications/media with real Windows 11 Notification & GSMTC integrations (via a lightweight pure-Windows PowerShell/WinRT companion or optional native helper—no VS/C++ build tools required), and generalize app routing beyond the 4 hardcoded apps.
- **Phase 3 (P2 — Stability, Bridge Hardening, & Performance Polish):** Fix Downloads watcher throttling/renames, remove persistent SVG filter layer, add `will-navigate`/popup guards, rate limiting, and `aura-config.json` retry/token UI.
- **Phase 4 (P3 — Packaging, Auto-Updater Safety, & Code Deduplication):** Guard Portable builds from `electron-updater`, handle repo visibility/signing guidance, deduplicate shared types/defaults, and add multi-monitor display selection.

---

## Phase 1: P0 — Security, Privacy & Core Correctness (Critical/High)

### 1.1 Mitigate Localhost Bridge CSRF & Enforce Token by Default
- **Addresses:** `H-1`, `M-3`, `M-9`, `M-10`
- **Target Files:** `electron/connect.ts`, `electron/config.ts`, `electron/main.ts`, `src/studio/AuraStudioApp.tsx`
- **Changes:**
  1. Require `Content-Type` header to start with `application/json` on `POST /event` (reject `text/plain` / `application/x-www-form-urlencoded` with HTTP `415 Unsupported Media Type`) to block cross-origin `<form>` and `no-cors` CSRF attacks.
  2. Auto-generate a random 32-byte hex `bridgeToken` on first run in `electron/config.ts` (`crypto.randomBytes(32).toString("hex")`) and enforce `X-Aura-Token` on `POST /event` by default (with an explicit config opt-out only if user disables auth in Studio).
  3. Add a **Local Bridge Token** section in Aura Studio (copy token, regenerate token, toggle token enforcement).
  4. Validate `dominantColor` and `secondaryColor` in `handleBridgeEvent` against `HEX_COLOR_RE` and cap individual string field lengths (e.g., `title`/`sender` ≤ 120 chars, `body` ≤ 2000 chars).
  5. Configure explicit `server.requestTimeout = 5000`, `server.headersTimeout = 3000`, and a sliding-window rate limiter (e.g., max 20 events/sec).
- **Acceptance Criteria:** `POST /event` with `text/plain` returns `415`; missing/invalid `X-Aura-Token` returns `401`; malformed hex colors return `400`.

### 1.2 Validate IPC Payloads in Main Process & Harden WebContents
- **Addresses:** `H-3`, `M-2`
- **Target Files:** `electron/main.ts`, `electron/config.ts`, `src/store/useThemeStore.ts`
- **Changes:**
  1. Extract `validateAuraTheme()` and a new `validatePrivacyPayload()` into a shared module `src/types/validators.ts` (or `src/lib/validators.ts`) usable by both main and renderer.
  2. Enforce `validateAuraTheme` and `validatePrivacyPayload` inside `ipcMain.handle("aura:sync-theme")`, `ipcMain.handle("aura:sync-privacy")`, and `mergeWithDefaults()` in `electron/config.ts`.
  3. Add `win.webContents.on("will-navigate", ...)` and `win.webContents.setWindowOpenHandler(() => ({ action: "deny" }))` on both `islandWindow` and `studioWindow`, restricting navigation strictly to `VITE_DEV_SERVER_URL` (in dev) or local `file://` `dist/index.html`.
- **Acceptance Criteria:** Invalid theme/privacy IPC payloads are rejected without mutating state or writing `aura-config.json`; external navigation or `window.open()` is denied.

### 1.3 Fix Privacy Shield Leaks & Remove Fake Startup Notifications
- **Addresses:** `H-5`, `M-5`, `L-5`
- **Target Files:** `src/components/archetypes/SmartMessageIsland.tsx`, `src/components/archetypes/LuminousStackIsland.tsx`, `src/store/useAuraStore.ts`, `src/store/usePrivacyStore.ts`
- **Changes:**
  1. Key reveal state in `SmartMessageIsland` on `activeMessage.id` (e.g., reset `hoveredReveal` and `clickedReveal` via `useEffect([activeMessage.id])`) so revealing one message in `"sender"` mode never leaks subsequent messages.
  2. Apply `"sender"` masking consistently to `LuminousStackIsland` expanded cards (require per-card hover/click to reveal `item.preview` in `"sender"` mode).
  3. Initialize `notifications: []` in `useAuraStore.ts` instead of `INITIAL_NOTIFICATIONS` (move sample seeding strictly to `DevSimulator.tsx` for DEV testing).
  4. When an app is added to `excludedApps`, purge matching queued items from `notifications` and dismiss `activeMessage` if it belongs to the excluded app.
- **Acceptance Criteria:** Clean production boot starts with 0 notifications; switching messages resets `"sender"` reveal state; expanded Stack respects `"sender"` and `"private"` modes.

### 1.4 Harden Click-Through Recovery & Deduplicate Presentation Sync
- **Addresses:** `M-1`, `M-8`
- **Target Files:** `src/components/IslandPill.tsx`, `src/lib/aura.ts`, `electron/main.ts`, `src/store/useAuraStore.ts`
- **Changes:**
  1. Add a `window.addEventListener("blur", resetHoverZones)` and `pointercancel` safety handler in `IslandPill.tsx`, plus verify on `activeMode` transitions that hover zones reset if the pointer is no longer over the smaller element (or trigger `resetHoverZones()` when returning to `idle` on auto-dismiss).
  2. Deduplicate presentation mode IPC by consolidating `aura:presentation-mode` into `aura:privacy-synced` (or guarding duplicate calls in `IslandPill.tsx`).
  3. In `previewStyleNotification` (`useAuraStore.ts`), preserve `returnModeAfterDismiss` (e.g., if `Live Media` was active) instead of discarding it, or pause preview when an active download/alert is in progress.
- **Acceptance Criteria:** Auto-dismissing a wide notification card under a stationary cursor never leaves the `540×460` overlay blocking desktop clicks.

---

## Phase 2: P1 — Real Windows 11 Integrations & Generic App Routing (Critical/High)

### 2.1 Generalize Notification Routing Beyond 4 Hardcoded Apps
- **Addresses:** `H-2`, `M-6`
- **Target Files:** `electron/connect.ts`, `src/store/useAuraStore.ts`, `src/components/archetypes/SmartMessageIsland.tsx`, `src/components/archetypes/LuminousStackIsland.tsx`
- **Changes:**
  1. Change `MessageSourceApp` from a closed 4-literal union to `string`, with `KNOWN_APP_ACCENTS` providing curated brand colors/icons for popular apps (`WhatsApp`, `Gmail`, `Telegram`, `Discord`, `Slack`, `Teams`, `Outlook`, `Signal`, `Chrome`, `System`) and a clean deterministic fallback accent/icon (`Bell` / `MessageSquare`) for any Windows application name.
  2. Update `electron/connect.ts` `isValidMessageApp` to accept any non-empty string (`<= 64` chars), preserving optional `accentColor` / `appIcon` metadata in the payload.
  3. Persist `mutedApps` (`Record<string, number>`) into `aura-config.json` (pruning expired timestamps on load) so `"Senyapkan 1 Jam"` survives restarts.
  4. Update `openConversation()` / `muteMessageApp()` to clear `returnModeAfterDismiss` appropriately or allow configuring an optional `launchUri` / `appUserModelId` on incoming notifications so `"Buka Percakapan"` can invoke `shell.openExternal` (strictly allowlisted protocols like `mailto:`, `tg://`, `discord://`, `whatsapp://`) or focus the app safely.
- **Acceptance Criteria:** `POST /event` with `"app": "Slack"` or `"app": "Microsoft Teams"` succeeds with HTTP `200` and renders cleanly with appropriate styling.

### 2.2 Native Windows 11 Notification & Media (GSMTC) Bridge (Zero Build-Tools Strategy)
- **Addresses:** `C-1`, `C-2`
- **Target Files:** New `electron/winBridge.ts` (or PowerShell WinRT worker spawned optionally by main), `electron/main.ts`, `electron/preload.ts`, `src/components/archetypes/LiveMediaIsland.tsx`, `src/studio/AuraStudioApp.tsx`
- **Design Decision (Requires User Confirmation Before Phase 2):**
  Because the project intentionally avoids Visual Studio Build Tools / C++ `node-gyp` addons, there are two clean ways to capture real Windows 11 notifications (Action Center) and control real Windows 11 media (GSMTC):
  - **Option A (Recommended — Zero Build Tools, Pure Windows 11 Built-in):** Spawn a single low-memory `powershell.exe` background script (or precompiled tiny C#/.NET `csc.exe` helper built into `assets/` using Windows built-in .NET Framework / WinRT projections, or PowerShell `Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager` + `UserNotificationListener`) communicating over `stdin`/`stdout` JSON lines with `electron/main.ts`. Requires **no** Visual Studio, **no** SDK install on developer or user machines, and supports real GSMTC Play/Pause/Next/Prev + real Windows toast capture (note: Windows `UserNotificationListener` requires user permission in *Windows Settings → Privacy & security → Notifications* and an AppUserModelId/packaged identity or fallback UIAutomation notification reader).
  - **Option B (Optional Companion / Node Prebuilt Binary):** Use an existing prebuilt npm package if available without `node-gyp` (often fragile across Electron ABI bumps).
- **Changes:**
  1. Implement GSMTC listener & transport command bridge (`play`, `pause`, `next`, `previous`, `seek`) so `LiveMediaIsland` reflects and controls Spotify, Chrome, Edge, YouTube, etc.
  2. Implement Windows Notification Listener bridge feeding real desktop notifications into `routeIncomingNotification` (respecting Privacy Shield & `excludedApps`).
  3. Keep `SAMPLE_TRACKS` strictly for Dev Simulator testing rather than production default state.
- **Acceptance Criteria:** Playing/pausing Spotify or YouTube updates `LiveMediaIsland` in real time, and clicking Play/Pause/Next on the Island controls the active Windows media session; real Windows notifications appear in `SmartMessageIsland` / `LuminousStackIsland`.

---

## Phase 3: P2 — Downloads Watcher, Rendering Performance, & Config Robustness (Medium)

### 3.1 Fix Downloads Watcher Accuracy, Rename Handling, & Event Throttling
- **Addresses:** `M-4`, `L-2`
- **Target Files:** `electron/connect.ts`
- **Changes:**
  1. Query `powerMonitor.isOnBatteryPower()` once at startup in `setupPowerMonitor` to emit initial power state.
  2. Throttle `fs.watch` download progress IPC updates to at most once every `250ms` per active file.
  3. Handle Chrome/Edge `Unconfirmed *.crdownload` temporary files cleanly (delay creating an active UI entry by ~400ms or ignore `^Unconfirmed \d+\.crdownload$` until renamed, and detect completion using file-size stabilization / `.crdownload` disappearance matching).
  4. Replace static `+14%` progress step with an indeterminate/bytes-transferred indicator (`subtitle: "${formatBytes(stats.size)} diunduh"`) rather than a fabricated percentage when total size is unknown.
- **Acceptance Criteria:** Large downloads emit smooth throttled updates without IPC flooding, never leave orphaned `Unconfirmed` entries, and reliably trigger `"Unduhan Selesai"`.

### 3.2 Unmount Inactive SVG Gooey Filter & Pause Studio Preview When Hidden
- **Addresses:** `M-7`, `L-7`
- **Target Files:** `src/components/IslandPill.tsx`, `src/studio/AuraStudioApp.tsx`
- **Changes:**
  1. Automatically unmount the `<div style={{ filter: "url(#aura-liquid-goo)" }}>` droplet node after the 460ms liquid transition completes (`onAnimationComplete`) so zero SVG filter layer persists in GPU memory while idle.
  2. Add `visibilitychange` pause handling to `AuraStudioApp` miniature preview.
  3. Evaluate `--max-old-space-size=96` vs `64` under sustained Stress/Dev usage and document measured RAM ceiling.
- **Acceptance Criteria:** After the 460ms droplet animation finishes, Chrome DevTools Layers / DOM shows no active `url(#aura-liquid-goo)` node.

### 3.3 Atomic Config Retry & Custom Script Dirty Indicator
- **Addresses:** `M-10`, `M-8` (Studio UX)
- **Target Files:** `electron/config.ts`, `src/studio/AuraStudioApp.tsx`
- **Changes:**
  1. Add a brief bounded async retry (up to 3 attempts, 50ms backoff) on `EPERM` / `EBUSY` inside `atomicWriteConfig` (`fs.rename`) for Windows AV lock resilience.
  2. Show a clear `"Belum diterapkan (unsaved edits)"` badge in the **Custom Script** tab whenever `jsonDirty === true`.
- **Acceptance Criteria:** Rapid slider drags never drop or fail `aura-config.json` writes on Windows; Studio clearly indicates uncommitted JSON edits.

---

## Phase 4: P3 — Packaging, Auto-Updater Safety, & Code Cleanup (Low)

### 4.1 Guard Portable `.exe` & Private Repo Auto-Update Behavior
- **Addresses:** `H-4`, `L-6`
- **Target Files:** `electron/updater.ts`, `electron-builder.yml`
- **Changes:**
  1. Skip `autoUpdater` startup checks (and disable/inform cleanly on `"Cek Pembaruan"`) when running as Portable (`Boolean(process.env.PORTABLE_EXECUTABLE_FILE)`) or when `app-update.yml` does not exist in `process.resourcesPath`.
  2. Remove dead `allowInsecureFeed` / `crossOriginHeaders` compat shim in `electron/updater.ts` (unsupported in `electron-updater@6.8.11`).
  3. Document in `README.md` how to publish public GitHub Releases (or switch `publish` to generic HTTPS / set `GH_TOKEN`) and sign binaries before external distribution.
- **Acceptance Criteria:** Running `Aura-V3-Portable-0.1.0.exe` never throws updater errors; `Aura-V3-Setup-0.1.0.exe` checks `app-update.yml` cleanly.

### 4.2 Deduplicate Shared Types/Defaults, Multi-Monitor Choice, & Clean Dependencies
- **Addresses:** `L-1`, `L-3`, `L-4`
- **Target Files:** `src/types/aura.ts`, `electron/preload.ts`, `src/lib/aura.ts`, `electron/config.ts`, `src/store/useThemeStore.ts`, `electron/main.ts`, `package.json`, `electron-builder.yml`
- **Changes:**
  1. Move `AuraAPI`, `Incoming*Payload`, `StylePreviewPayload`, and `DEFAULT_THEME` into `src/types/aura.ts` (and `src/shared/defaults.ts`) and import everywhere.
  2. Add optional `displayId` persistence in `aura-config.json` + monitor selector in Aura Studio (falling back to `screen.getPrimaryDisplay()` if disconnected).
  3. Remove unused `cross-env` from `package.json` `devDependencies` and configure `asarUnpack: ["assets/**"]` in `electron-builder.yml` so native Windows `Tray` icons load from real disk paths outside `app.asar`.
- **Acceptance Criteria:** `npm run build` and `npm run dist:win` succeed cleanly with zero duplicated IPC/theme type definitions.

---

## Suggested Execution Order
1. **Approve & Execute Phase 1 (P0)** first—this resolves the localhost CSRF vulnerability, Privacy Shield leaks, IPC validation, fake startup items, and click-through edge case with minimal risk.
2. **Confirm Windows Integration Approach (Option A vs. external bridge) & Execute Phase 2 (P1)** to deliver real Windows 11 notifications, real GSMTC media control, and multi-app support.
3. **Execute Phases 3 & 4 (P2/P3)** to polish performance, packaging, updater safety, and code hygiene.
