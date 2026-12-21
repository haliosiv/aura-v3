# Aura V3 — Performance & Resource Report

## 1. Architecture Optimizations
- **Ultra-Hemat Chromium Flags (`electron/main.ts`)**: `--js-flags=--max-old-space-size=64`, `disable-background-networking`, `disable-default-apps`, `disable-extensions`, `disable-sync`, `disable-component-update`.
- **Lazy Studio Window**: `studioWindow` is created only on demand from the System Tray or Island and immediately `destroy()`-ed on close so no second renderer process lingers in background RAM.
- **Sleeping Island & GPU Throttling (`IslandPill.tsx`)**: When idle for >30 seconds or in Presentation Mode, CSS animations are paused (`animation-play-state: paused`) and `backdrop-filter` is suspended.
- **Burst Protection & Bounded State**:
  - `NotificationRouterEngine` coalesces rapid bursts (`burstProtectionMs = 250 ms`) without re-triggering Framer Motion spring pulses on every packet.
  - `MAX_NOTIFICATION_HISTORY = 25`, `NotificationDeduplicator` bounded to 100 entries, `WindowsAppIdentityResolver` bounded to 200 entries (30-min TTL), and C# `_appVisualCache` / `_mediaArtworkCache` bounded to 150 / 60 entries.
- **Event-Driven Native Connector (`windows-connector/Program.cs`)**: Uses WinRT `NotificationChanged`, `GlobalSystemMediaTransportControlsSessionManager`, `DeviceWatcher`, `NetworkChange`, `IAudioEndpointVolumeCallback`, and `WM_DEVICECHANGE` instead of aggressive polling. Sleep/resume (`PowerModes.Suspend` / `Resume`) pauses and restores reconciliation cleanly.

## 2. Reproducible Measurements (Windows 11 x64)

### A. Native Windows Connector (`aura-windows-connector.exe`)
Measured via PowerShell `Get-Process` before and after a 10-toast live Windows notification burst (`ToastNotificationManager.CreateToastNotifier`):

| Condition | Working Set (RAM) | CPU Time | Notes |
| --- | --- | --- | --- |
| Idle (3s after startup) | `49.09 MB` | `0.2188 s` | WinRT + SMTC + system providers active |
| 10-Toast Live Burst (4s settle) | `53.10 MB` (+4.01 MB) | `0.3125 s` (+0.0937 s) | `10/10` live toasts captured |

### B. Electron Desktop Shell (`scripts/run-electron.mjs`)
Measured across 4 Electron processes (`procCount = 4`) before and after a 30-notification burst via `POST http://127.0.0.1:47821/event`:

| Condition | Combined Working Set (RAM) | Combined CPU Time | Notes |
| --- | --- | --- | --- |
| Idle (4s after startup) | `346.75 MB` | `4.1094 s` | Island overlay + Main + GPU + Utility |
| 30-Notification HTTP Burst | `369.36 MB` (+22.61 MB) | `6.1094 s` (+2.0000 s) | `30/30` HTTP 200 OK |

### Reproducing the Measurements
1. Build production artifacts:
   ```powershell
   npm test
   npm run build
   ```
2. Run the connector burst measurement with `ToastNotificationManager` against `aura-windows-connector.exe`, or run `node scripts/run-electron.mjs` and send `POST http://127.0.0.1:47821/event` requests while sampling `Get-Process`.
