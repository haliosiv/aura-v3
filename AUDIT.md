# Technical Audit Report — Aura V3

**Audit Date:** 2026-12-21  
**Workspace:** `f:\apx\Windows`  
**Scope:** Full static codebase review across Electron main/preload, React renderer, Zustand stores, CSS/Motion engine, Aura Connect HTTP bridge, persistence, security, performance, and Windows 11 packaging.  
**Constraint:** Read-only audit; zero existing source or configuration files were modified.

---

## 1. Executive Summary

Aura V3 is a functional, well-structured Electron 35 + React 19 + TypeScript + Tailwind CSS v4 + Framer Motion desktop overlay prototype featuring transparent click-through window management, a GPU-composited "Luminous Edge Glass" UI, real-time cross-window sync with Aura Studio, atomic async configuration persistence, and Windows NSIS/Portable packaging.

However, the audit identified **2 Critical**, **5 High**, **10 Medium**, and **7 Low** severity issues. Most notably:
1. **OS-level integrations are not implemented**: Windows 11 native notifications (Action Center / WinRT) and Windows media session controls (GSMTC) are absent; without external scripts pushing to the local HTTP bridge, notifications and media playback are simulated.
2. **Localhost HTTP Bridge CSRF vulnerability**: When `bridgeToken` is unset (the default), `POST http://127.0.0.1:47821/event` accepts `text/plain` simple POST requests without enforcing `Content-Type: application/json`, exposing the overlay to cross-site spoofing from any open browser tab.
3. **Hardcoded 4-app whitelist**: The HTTP bridge rejects notifications from any app outside `WhatsApp`, `Gmail`, `Telegram`, and `Discord`.
4. **Privacy & state leaks**: `SmartMessageIsland` retains local reveal state across incoming messages in `"sender"` mode, and `LuminousStackIsland` expanded cards bypass `"sender"` masking.
5. **Packaging/Updater mismatches**: Auto-updater runs inside the Portable `.exe`, and `electron-builder.yml` points to a private GitHub repository (`haliosiv/aura-v3`) where unauthenticated auto-update fetches will fail.

---

## 2. Verified Findings vs. Assumptions

To maintain strict factual accuracy, all findings below are separated into:
- **Verified Findings**: Directly observed in the source files read during this audit (cited with exact file paths, line numbers, and symbols) or observed in prior tool outputs from this session.
- **Assumptions & Unverified Runtime Areas**: Behaviors inferred from platform mechanics or external Windows 11 runtime conditions not executed in a full end-to-end desktop test during this audit.

### Assumptions & Unverified Runtime Areas
1. **Windows 11 Multi-DPI & Full-Screen Interaction (Inferred)**: `screen.getPrimaryDisplay().workArea` and `setAlwaysOnTop(true, "screen-saver")` behavior across heterogeneous multi-monitor DPI scaling (e.g., 100% + 150%) or exclusive-fullscreen DirectX games was not interactively tested on multi-monitor hardware in this audit.
2. **Live Chromium `navigator.getBattery()` Behavior on Desktop PCs (Inferred)**: Desktop towers without batteries or systems with Chromium privacy restrictions may report static `level: 1` / `charging: true` or reject `getBattery()`.
3. **Live Download Watcher Timing with Real Browsers (Inferred)**: Behavior of `fs.watch` against Chrome/Edge `Unconfirmed *.crdownload` -> final file rename sequences was analyzed from Node.js `fs.watch` code in `electron/connect.ts` rather than benchmarked with live 1 GB browser downloads.
4. **NSIS Differential Update Execution Against Live GitHub Releases (Inferred)**: End-to-end `electron-updater` download and `.blockmap` delta application was not tested against a live remote release server because the repository is currently private and at initial version `0.1.0`.

---

## 3. Severity Classification & Verified Findings

### CRITICAL Issues

#### C-1. Zero Native Windows 11 Notification Integration
- **Area:** Windows notification integration
- **Location:** `electron/main.ts`, `electron/connect.ts`
- **Verified Finding:** There is no Windows Action Center / WinRT `UserNotificationListener` integration anywhere in the codebase. Notifications only enter the application via:
  1. HTTP `POST http://127.0.0.1:47821/event` (`electron/connect.ts:436-520`), or
  2. Simulated buttons in `DevSimulator.tsx`.
- **Impact:** Out of the box on Windows 11, real desktop notifications (Outlook, Teams, WhatsApp Desktop, Telegram Desktop, Windows System Toasts) never appear on the Island unless the user builds and runs external integration scripts.

#### C-2. Media Playback Integration is Simulated & Read-Only
- **Area:** Media playback integration
- **Location:** `src/store/useAuraStore.ts:79-106, 455-528`, `src/components/archetypes/LiveMediaIsland.tsx:48-54, 120-189`
- **Verified Finding:**
  - `LiveMediaIsland` uses a hardcoded 3-track array `SAMPLE_TRACKS` (`"Midnight Resonance"`, `"Amber Horizon"`, `"Emerald Rain"`) and advances `elapsedSec` via `window.setInterval(..., 1000)` (`LiveMediaIsland.tsx:48-54`).
  - Transport controls (`Prev`, `Play/Pause`, `Next`, `seekMedia`) only mutate local Zustand state (`useAuraStore.ts:481-528`). There is no outbound IPC or Windows Global System Media Transport Controls (GSMTC) command to control Spotify, Chrome, YouTube, or Apple Music, and no inbound OS media session listener.

---

### HIGH Issues

#### H-1. Drive-By Localhost CSRF & Unauthenticated HTTP Bridge by Default
- **Area:** Security vulnerabilities, Aura Connect HTTP bridge
- **Location:** `electron/connect.ts:398-520`, `electron/config.ts:10-37`
- **Verified Finding:**
  1. `DEFAULT_PERSISTED_CONFIG` leaves `bridgeToken` undefined (`electron/config.ts:10-37`). When `bridgeToken` is unset, `electron/connect.ts:439-456` skips token authentication on `POST /event`.
  2. `setupLocalEventBridge` never verifies `req.headers["content-type"]` includes `application/json` (`electron/connect.ts:436-520`).
  3. Any external website (`https://evil.example`) can issue a CORS-simple `fetch("http://127.0.0.1:47821/event", { method: "POST", mode: "no-cors", body: '{"type":"notification",...}' })` or `<form enctype="text/plain">`, bypassing `OPTIONS` preflight, and `JSON.parse` on `req.on("end")` will parse the body and trigger arbitrary overlays on the user's screen.
  4. Even with CORS headers, `setCorsHeaders` trusts any `http://localhost:*` or `http://127.0.0.1:*` origin (`electron/connect.ts:402-405`).

#### H-2. Hardcoded 4-App Whitelist Blocks All Other Applications
- **Area:** Hardcoded application names, Notification payloads and application routing
- **Location:** `electron/connect.ts:12-19, 66-85`, `src/store/useAuraStore.ts:15, 29-48`, `src/components/archetypes/SmartMessageIsland.tsx:37-43`
- **Verified Finding:**
  - `isValidMessageApp()` (`electron/connect.ts:66-76`) strictly rejects any `app` value not matching `whatsapp|wa|gmail|mail|telegram|tg|discord` with HTTP `400`.
  - `MessageSourceApp` (`useAuraStore.ts:15`), `MESSAGE_APP_ACCENTS` (`useAuraStore.ts:29-48`), and `AppBadge` (`SmartMessageIsland.tsx:37-43`) only handle those 4 hardcoded apps. Real desktop apps (Slack, Teams, Outlook, Signal, VS Code, Chrome, Steam, etc.) cannot be routed through Aura Connect.

#### H-3. Missing IPC Schema Validation Before Persistence & Broadcast
- **Area:** Electron main process & security
- **Location:** `electron/main.ts:388-431`, `electron/config.ts:50-108`
- **Verified Finding:**
  - `ipcMain.handle("aura:sync-theme")` and `ipcMain.handle("aura:sync-privacy")` only verify `typeof payload === "object"` (`electron/main.ts:390, 403`). They do not validate fields, hex colors, numeric bounds, or allowed enum values before overwriting `currentThemeConfig` / `currentPrivacyConfig`, persisting to `aura-config.json`, and broadcasting to the other window.
  - `mergeWithDefaults` in `electron/config.ts:80-89` spreads `...rawBorder` and `...rawGlow` directly from disk JSON without validating field types or ranges.

#### H-4. Auto-Updater Runs Inside Portable `.exe` & Targets Private GitHub Repo
- **Area:** Windows 11 packaging and deployment
- **Location:** `electron/updater.ts:103-110`, `electron-builder.yml:22-32`
- **Verified Finding:**
  - `initAutoUpdater` schedules `autoUpdater.checkForUpdates()` whenever `app.isPackaged === true` (`electron/updater.ts:103`), without checking if the app is running as a Portable executable (`process.env.PORTABLE_EXECUTABLE_FILE`), where NSIS differential updates are unsupported.
  - `electron-builder.yml:29-32` configures `provider: github`, `owner: haliosiv`, `repo: aura-v3`. Because `haliosiv/aura-v3` was created as `private: true`, unauthenticated `electron-updater` requests for `latest.yml` will fail with HTTP 404/401 unless the repo is made public or an auth header is supplied.
  - Both `Aura-V3-Setup-0.1.0.exe` and `Aura-V3-Portable-0.1.0.exe` are unsigned (`no code signing certificate configured`), which triggers Windows SmartScreen warnings.

#### H-5. Privacy Shield Leak Across Sequential Messages & Expanded Stack
- **Area:** Privacy Shield
- **Location:** `src/components/archetypes/SmartMessageIsland.tsx:71-72`, `src/components/archetypes/LuminousStackIsland.tsx:167-169`
- **Verified Finding:**
  1. `SmartMessageIsland` stores `hoveredReveal` and `clickedReveal` in local component `useState` (`SmartMessageIsland.tsx:71-72`). When `activeMode` stays `"message"` and a second incoming message replaces `activeMessage` (without unmounting `SmartMessageIsland`), `clickedReveal` remains `true`, exposing the new message's body in `"sender"` mode without user consent.
  2. In `LuminousStackIsland.tsx:167-169` (expanded Stack view), `item.preview` is rendered unmasked even when `privacyMode === "sender"`.

---

### MEDIUM Issues

#### M-1. Click-Through Recovery Risk When Island Shrinks Under Stationary Cursor
- **Area:** Electron main process / Click-through UX
- **Location:** `src/lib/aura.ts:71-90`, `src/components/IslandPill.tsx:261-269`, `electron/main.ts:91-101`
- **Verified Finding:** `setIgnoreMouseEvents(false)` is triggered by `onMouseEnter` and restored by `onMouseLeave`. If the Island shrinks during auto-dismiss or switches from an expanded card (`384px` / `412px`) back to the compact pill while the cursor remains stationary inside the previously occupied region, Chromium may not fire `onMouseLeave` until the cursor moves, leaving `activeHoverZones` containing `"island"` and blocking clicks on the underlying desktop. There is also no `window` `blur` reset handler.

#### M-2. Missing `will-navigate` & `setWindowOpenHandler` Guards
- **Area:** Security vulnerabilities
- **Location:** `electron/main.ts:130-180, 270-322`
- **Verified Finding:** Neither `islandWindow` nor `studioWindow` registers `win.webContents.on("will-navigate", ...)` or `win.webContents.setWindowOpenHandler(...)` to explicitly block unexpected external navigation or popup windows.

#### M-3. Unvalidated CSS Color Injection from HTTP Bridge Media Events
- **Area:** Aura Connect HTTP bridge / Renderer
- **Location:** `electron/connect.ts:258-263`, `src/components/archetypes/LiveMediaIsland.tsx:78, 108, 140`, `src/components/IslandPill.tsx:314-316`
- **Verified Finding:** `dominantColor` and `secondaryColor` accepted by `/event` (`type: "media"`) only check `isNonEmptyString` (no hex regex validation) before being passed to React `style` gradients and CSS variables `--glow-color` / `--glow-secondary`.

#### M-4. Downloads Watcher Simulates Progress, Misses Browser Temp-Rename, & Lacks Throttling
- **Area:** System event monitoring, simulated functionality
- **Location:** `electron/connect.ts:106-184`
- **Verified Finding:**
  1. Download percentage is fabricated (`percent + 14` capped at `96%`) rather than actual progress.
  2. Chrome/Edge initially create `Unconfirmed <digits>.crdownload` before renaming to `<filename>.crdownload` and then `<filename>`. Because `activeDownloads` keys by `baseName`, `Unconfirmed <digits>` becomes an orphaned entry for 15s and completion matching (`filename === baseName`) can miss when the final name differs from the initial `Unconfirmed` prefix.
  3. High-speed writes fire `fs.watch` continuously without debounce/throttling, flooding IPC `aura:system-state`.
  4. `fs.existsSync` is called inside `setupDownloadsWatcher` (`electron/connect.ts:110, 171`).

#### M-5. Fake Initial Notification Queue & Pre-Populated Mocks in Production Store
- **Area:** Notification grouping and history, simulated functionality
- **Location:** `src/store/useAuraStore.ts:148-153, 253`
- **Verified Finding:** `notifications` initializes with `INITIAL_NOTIFICATIONS` (4 hardcoded fake items from WhatsApp, Gmail, Telegram, Discord). On a clean production launch, opening Stack mode shows fake messages, and the first real burst message displays `+4 lainnya` instead of `+1 lainnya`.

#### M-6. Simulated Actions in `SmartMessageIsland` (`openConversation` & Ephemeral Mute)
- **Area:** Incomplete implementations, simulated functionality
- **Location:** `src/store/useAuraStore.ts:375-417`
- **Verified Finding:**
  - `openConversation()` does not focus or launch any target Windows app; it only switches to a simulated `"Membuka <app>"` `success` banner.
  - `muteMessageApp()` stores `mutedUntilByApp` only in volatile renderer RAM; muting is lost on restart and is disconnected from `usePrivacyStore.excludedApps`.
  - If compact `Live Media` was interrupted (`returnModeAfterDismiss === "media"`), `openConversation()` and `muteMessageApp()` trigger a `success` toast whose auto-dismiss unexpectedly returns to `Live Media` instead of clearing `returnModeAfterDismiss`.

#### M-7. Persistent SVG Gooey Filter Layer & Unpaused Studio Miniature Preview
- **Area:** Memory usage and rendering performance
- **Location:** `src/components/IslandPill.tsx:397-436`, `src/studio/AuraStudioApp.tsx:222-265`
- **Verified Finding:**
  1. `{!gpuSuspended && liquidPulseId > 0}` keeps the `<div style={{ filter: "url(#aura-liquid-goo)" }}>` wrapper mounted indefinitely after the first notification (`liquidPulseId` never resets and the droplet stays mounted at `opacity: 0`), retaining an extra filtered compositing layer in Chromium's compositor.
  2. `AuraStudioApp` header preview runs CSS glow animations continuously without an idle/sleeping pause check.

#### M-8. Style Preview Notification Overwrites Active Island Content & Dual IPC on Presentation Toggle
- **Area:** React renderer and Zustand state management
- **Location:** `src/studio/AuraStudioApp.tsx:143-170`, `src/store/useAuraStore.ts:345-368`, `electron/main.ts:226-254`
- **Verified Finding:**
  - Clicking any preset or animation in Aura Studio calls `previewStyleNotification`, which unconditionally sets `activeMode = "message"` and `returnModeAfterDismiss = null`, discarding any active media player, download status, or real message stack.
  - `setPresentationMode` in `electron/main.ts:249-253` emits both `"aura:presentation-mode"` and `"aura:privacy-synced"`, causing duplicate store updates in `IslandPill`.

#### M-9. HTTP Server Missing Request/Header Timeouts & Rate Limiting
- **Area:** Aura Connect HTTP bridge, security
- **Location:** `electron/connect.ts:413`
- **Verified Finding:** `http.createServer` uses default Node server timeouts without an explicit `requestTimeout`, `headersTimeout`, or per-second event rate limit against local process flooding.

#### M-10. `bridgeToken` Management Missing & `atomicWriteConfig` No Windows `EPERM` Retry
- **Area:** Persistence & deployment
- **Location:** `electron/config.ts:124-131`
- **Verified Finding:**
  - There is no UI or helper in Aura Studio to view, generate, or rotate `bridgeToken` in `aura-config.json`.
  - `fs.rename(tmpPath, configPath)` has no retry for transient Windows `EPERM`/`EBUSY` locks (e.g., Windows Defender scanning `.tmp` during rapid saves).

---

### LOW Issues

#### L-1. Duplicated Type Definitions & Default Theme Objects
- **Area:** Duplicated code
- **Location:** `electron/preload.ts:7-63` vs `src/lib/aura.ts:7-62`; `electron/config.ts:10-33` vs `src/store/useThemeStore.ts:76-97`
- **Verified Finding:** Payload interfaces (`AuraAPI`, `Incoming*Payload`, `StylePreviewPayload`) and `DEFAULT_THEME` are duplicated across files instead of being imported from `src/types/aura.ts` / shared constants.

#### L-2. `powerMonitor.isOnBatteryPower()` Not Queried at Startup
- **Area:** System event monitoring
- **Location:** `electron/connect.ts:90-104`
- **Verified Finding:** `setupPowerMonitor` attaches `on-ac` and `on-battery` listeners for future transitions but does not send initial AC/battery status to `island` on boot.

#### L-3. Unused Dependency `cross-env` & Duplicate `react-dom` Reference
- **Area:** Packaging & dependencies
- **Location:** `package.json:27`, `electron-builder` log output
- **Verified Finding:** `cross-env` is listed in `devDependencies` but unused in `scripts`. `electron-builder` also logged `duplicate dependency references dependencies=["react-dom@19.3.1"]` during packaging.

#### L-4. Single-Monitor Hardcoding & No Drag/Position Persistence for Island
- **Area:** Compatibility limitations
- **Location:** `electron/main.ts:84-89`
- **Verified Finding:** `positionIslandTopCenter` hardcodes `screen.getPrimaryDisplay().workArea`. Users with multi-monitor setups cannot choose a target display.

#### L-5. `excludedApps` Does Not Purge Already-Queued Items or Non-Message Events
- **Area:** Privacy Shield
- **Location:** `src/store/usePrivacyStore.ts:42-86`, `src/store/useAuraStore.ts:285-290`
- **Verified Finding:** Adding an app to `excludedApps` stops future notifications from that app, but existing notifications from that app remain in `notifications` Stack and `activeMessage`.

#### L-6. No Offline/Unpackaged Distinction for `electron-updater` Config & No `dev-app-update.yml`
- **Area:** Windows 11 packaging and deployment
- **Location:** `electron/updater.ts:31-41`
- **Verified Finding:** `electron-updater@6.8.11` removed `allowInsecureFeed` and `crossOriginHeaders` from `AppUpdater` (verified in `node_modules/electron-updater/out/AppUpdater.d.ts`). `configureUpdaterCompat` guards them safely, so those lines are dead compatibility no-ops on `6.8.11`.

#### L-7. Tight `64 MB` V8 Heap Limit Under Extended Studio/JSON Usage
- **Area:** Memory usage and rendering performance
- **Location:** `electron/main.ts:24`
- **Verified Finding:** `--js-flags=--max-old-space-size=64` constrains all renderer V8 heaps; combined with React 19, Framer Motion, and large JSON drafts or dev mode tools, heavy animation/history growth could hit V8 GC pressure or OOM if memory leaks occur.

---

## 4. Summary Table of Hardcoded, Simulated, Duplicated, & Incomplete Items

| Category | Verified Item | Location |
|---|---|---|
| **Hardcoded App Names** | Only `WhatsApp`, `Gmail`, `Telegram`, `Discord` allowed & styled | `electron/connect.ts:66-85`, `useAuraStore.ts:15, 29-48`, `SmartMessageIsland.tsx:37-43` |
| **Simulated Functionality** | `SAMPLE_TRACKS` & `setInterval` playback; non-functional Prev/Play/Next on OS media | `useAuraStore.ts:79-106`, `LiveMediaIsland.tsx:48-54` |
| **Simulated Functionality** | `SAMPLE_MESSAGES` & `INITIAL_NOTIFICATIONS` (4 fake items loaded on startup) | `useAuraStore.ts:108-153` |
| **Simulated Functionality** | `openConversation()` shows fake `"Membuka ..."` toast instead of launching app | `useAuraStore.ts:396-409` |
| **Simulated Functionality** | Downloads watcher fabricates `%` (`+14%` steps) | `electron/connect.ts:135-139` |
| **Duplicated Code** | `AuraAPI` & IPC payload types duplicated between `preload.ts` and `src/lib/aura.ts` | `electron/preload.ts:7-63`, `src/lib/aura.ts:7-62` |
| **Duplicated Code** | `DEFAULT_THEME` duplicated between `config.ts` and `useThemeStore.ts` | `electron/config.ts:10-33`, `useThemeStore.ts:76-97` |
| **Incomplete Implementation** | No native Windows 11 notification capture (WinRT / Action Center) | Architecture gap |
| **Incomplete Implementation** | No Windows GSMTC media control / track reader | Architecture gap |
| **Incomplete Implementation** | `bridgeToken` exists in `config.ts` & `connect.ts`, no UI to generate/manage it | `AuraStudioApp.tsx`, `config.ts` |
| **Compatibility Limitation** | `electron-updater` runs in Portable `.exe` & fails against private GitHub repo | `updater.ts:103`, `electron-builder.yml:29-32` |
| **Compatibility Limitation** | Primary display only; unsigned `.exe` triggers SmartScreen | `electron/main.ts:84`, `electron-builder.yml` |
