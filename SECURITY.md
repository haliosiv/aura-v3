# Aura V3 — Security Hardening Report

## 1. Electron Sandboxing & Context Isolation
- **App-wide Sandbox**: `app.enableSandbox()` is invoked in `electron/main.ts` before `app.whenReady()`.
- **Window Isolation**: Both `islandWindow` and `studioWindow` enforce:
  - `contextIsolation: true`
  - `nodeIntegration: false`
  - `sandbox: true`
  - `webSecurity: true`
  - `allowRunningInsecureContent: false`
  - `webviewTag: false`
- **Preload Surface**: `electron/preload.ts` exposes a narrow `window.auraAPI` bridge via `contextBridge.exposeInMainWorld` with no raw `ipcRenderer` or Node.js primitives exposed to the renderer.

## 2. IPC Sender Validation & Navigation Restrictions
- **Sender Validation**: `assertTrustedIpcSender(event)` in `electron/main.ts` verifies that incoming IPC messages/invocations originate from `islandWindow` or `studioWindow` and that `event.senderFrame.url` matches the trusted renderer origin (`http://localhost:1420` in dev or `file://...index.html` in production).
- **Navigation & Window-Open Blocking**: `hardenWebContents(win)` denies all `window.open()` calls (`setWindowOpenHandler(() => ({ action: "deny" }))`) and cancels `will-navigate` events targeting any untrusted URL.
- **Application Menu**: `Menu.setApplicationMenu(null)` disables default Electron menus.

## 3. Local Bridge Security (`electron/connect.ts`)
- **Loopback Binding Only**: HTTP server binds strictly to `127.0.0.1:47821` (`BRIDGE_HOST = "127.0.0.1"`), with CORS restricted to `localhost` / `127.0.0.1`.
- **Optional Token Authentication**: When `bridgeToken` is configured, `POST /event` requires header `X-Aura-Token` verified with `crypto.timingSafeEqual` (HTTP `401` on mismatch/missing).
- **Request Size Limit**: Requests exceeding `16 KB` (`16 * 1024` bytes) are terminated immediately with HTTP `413` (`Connection: close`).
- **Rate Limiting**: `SlidingWindowRateLimiter` limits `POST /event` to 60 requests per 10 seconds, returning HTTP `429` (`Retry-After: 10`) when exceeded.
- **Live Verification Results**:
  - `POST /event` with >16 KB payload returned **HTTP 413**.
  - `POST /event` exceeding 60 requests / 10s returned **HTTP 429**.

## 4. Credential Storage & Pre-Renderer Privacy Redaction
- **DPAPI Credential Encryption (`electron/config.ts`)**: When `safeStorage.isEncryptionAvailable()` is true on Windows, `bridgeToken` is encrypted via `safeStorage.encryptString()` and stored as `bridgeTokenEncrypted` in `%APPDATA%\Aura V3\aura-config.json` rather than plaintext.
- **Pre-Renderer Privacy Redaction (`electron/privacyShield.ts`)**: In `private` and `app` modes, sensitive notification fields (`title`, `body`, `preview`, `sender`, `subject`, `image`) are redacted in the Main process **before** IPC transmission to the renderer. Notifications are suppressed entirely in Main during `presentation` mode, `screen_locked`, `windows_focus_dnd`, or app exclusion.
- **No Sensitive Logging**: Notification titles, bodies, and sender strings are not written to disk logs.

## 5. Payload Sanitization & Command Safety
- **Media & Icon URL Sanitization**: `src/lib/notifications.ts` and `electron/appIdentityResolver.ts` allow only `https://`, `http://`, or safe `data:image/(png|jpeg|jpg|webp|gif);base64,...` strings, rejecting `javascript:`, `file://`, and `data:text/html`.
- **No Arbitrary Execution**: AUMIDs, URLs, and paths from notification payloads are never executed or passed to shell/spawn APIs.
- **Automated Security Tests**: `npm test` runs `tests/security.test.ts` and `tests/privacyShield.test.ts` (22/22 tests passing across 6 suites).
