# Aura V3 — Final QA & Windows 11 Compatibility Report

- **Date**: 2026-12-21
- **Environment**: Windows 11 (`os=10.0.26300`, `x64`), Windows SDK `10.0.26100.0`, Electron `35.7.5`, Node.js `v26.13.1`
- **Automated Suite**: `npm test` — **22/22 tests passed** across 6 suites (`tests/notifications.test.ts`, `tests/appIdentityResolver.test.ts`, `tests/notificationRouter.test.ts`, `tests/privacyShield.test.ts`, `tests/security.test.ts`, `tests/systemEventEngine.test.ts`)
- **TypeScript & Build**: `npm run build` (`tsc`, `tsc -p tsconfig.electron.json`, `scripts/build-electron.mjs`, `vite build`) — **PASS**

---

## Compatibility & QA Matrix

| Test Scenario | Expected Result | Actual Result | Status | Known Limitations |
| --- | --- | --- | --- | --- |
| Automated unit tests & TypeScript validation | All 6 suites pass; `tsc` and `vite build` exit 0 | `22/22` tests passed; `tsc`, `tsc -p tsconfig.electron.json`, `vite build` exited 0 | **PASS** | Unit tests validate logic/resolvers/redaction in Node rather than live Electron GUI |
| Windows 11 native notification permission (`Allowed`) | MSIX connector `aura-windows-connector.exe` obtains `Allowed` status | Returned `status: "allowed"`, `accessStatus: "Allowed"` with MSIX `com.aura.v3.connector_0.1.0.0_x64__4mfjpwr3a1f02` | **PASS** | Requires MSIX signing cert trusted in `Cert:\LocalMachine\TrustedPeople` (Admin) |
| Unpackaged permission handling | Connector reports `denied` / `no_package_identity` without crashing | Earlier unpackaged run returned `status: "denied"` (`Denied`); post-MSIX unpackaged run returned `status: "error"` (`0x80070490` on `GetAccessStatus`) | **PASS** | Unpackaged `AuraWindowsConnector.exe` cannot use `UserNotificationListener`; MSIX is mandatory |
| Permission revoked via Windows Settings | Listener stops, clears caches, emits `revoked` | Code implemented in `Program.cs`, not triggered interactively in Windows Settings | **NOT TESTED** | Interactive revocation in Settings UI not executed in this session |
| Third-party app notifications (WhatsApp, Telegram, Discord, Outlook, Teams, Slack, Chrome, Edge, Steam, Store, Windows Security) | Real toasts from each app captured and resolved | Not triggered on this host (no live notifications from those apps during QA run) | **NOT TESTED** | Verified live via `WindowsPowerShell` WinRT toast notifier; third-party apps unverified live |
| Unknown notification sources | Arbitrary app names & AUMIDs normalized without hardcoded list | Verified in unit tests (`Linear 🚀`, `UnknownTool`) and live `WindowsPowerShell` AUMID toast | **PASS** | Display name falls back to humanized AUMID if `DisplayInfo.DisplayName` is absent |
| Duplicate notifications | Identical ID or short-window content suppressed | Verified in `NotificationDeduplicator` unit tests and live 10-toast capture without duplicates | **PASS** | `NotificationDeduplicator` bounds memory to 100 entries (60s ID / 5s fingerprint) |
| Title-only notifications | Accepted without inventing body or sender | Verified in unit tests and live toast (`"QA Title Only Alert"`, `body: ""`) | **PASS** | `sender` field falls back to `title` for display compatibility while `hasExplicitSender` is `false` |
| Unicode and emoji | Multibyte Unicode & emoji preserved cleanly | Verified in unit tests (`日本語`, `🚀`, `🔥`) and live toast (`win-toast-62038`) | **PASS** | PowerShell 5.1 `Get-Content` without `-Encoding UTF8` renders redirected UTF-8 as Windows-1252 in console output |
| Long notification content | Layout does not break; full 240+ char payload captured | Verified live (`win-toast-62040`, 252-char body) and CSS `break-words` / `line-clamp-2` in UI | **PASS** | Very long bodies are truncated in collapsed cards until expanded |
| Rapid notification bursts | Burst captured without crash; burst protection prevents animation overlap | Verified 10-toast live Windows burst (`10/10` captured, `53.10 MB` RAM) + 30-request HTTP burst (`30/30` HTTP 200) | **PASS** | Burst >60 req/10s on HTTP bridge is intentionally throttled with HTTP `429` |
| Privacy modes (`full`, `sender`, `app`, `private`, `presentation`) | Redaction in Main before IPC; no leak across sequential notifications | Verified in `tests/privacyShield.test.ts` (Main redaction, exclusion, Focus/DND, screen lock) | **PASS** | Interactive visual inspection of all 5 modes in live overlay not captured in screenshots |
| Notification history | Memory-only by default; local dismiss distinct from Windows | Verified `useAuraStore` removes fictional prod data and syncs memory-only history | **PASS** | History is cleared when Aura restarts (by design, memory-only) |
| Media playback (`SMTC`) | Active session discovery, artwork, timeline, transport controls | `aura-windows-connector.exe` initialized SMTC and reported `connected: false, sessionsCount: 0` (no player running) | **NOT TESTED** | SMTC initialization verified; active playback with Spotify/Chrome/Apple Music not tested live |
| Multiple monitors | `SystemEventEngine` `display` provider detects monitor changes | Implemented via Electron `screen` events; not tested on multi-monitor hardware | **NOT TESTED** | Single-display environment during QA |
| DPI scaling | Island remains crisp and centered across DPI changes | `positionIslandTopCenter` uses `workArea`; DPI scaling changes not tested live | **NOT TESTED** | Requires testing at 125%/150%/200% scaling |
| Sleep and resume | Listener pauses on suspend and reconciles on resume | Implemented in `Program.cs` (`PowerModes`) and `electronProviders.ts`; physical sleep not triggered | **NOT TESTED** | Cannot physically suspend host during automated session |
| Screen lock | Island hides and suppresses notifications while locked | Implemented via `powerMonitor` (`createScreenLockProvider`); physical lock not triggered | **NOT TESTED** | Physical `Win+L` lock/unlock not tested interactively |
| Application restart | Persisted `aura-config.json` (theme, privacy, DPAPI token) restored | `electron/config.ts` tested across builds; interactive restart check not re-run after v2 schema | **NOT TESTED** | `safeStorage` DPAPI encryption requires running inside Electron app context |
| Connector crash and recovery | Main process auto-restarts connector up to 5 times | Tested live on packaged `Aura V3.exe`: killed `AuraWindowsConnector.exe` (`PID 27868`), auto-recovered as `PID 2668` within 4s (`recovered=True`) | **PASS** | Capped at 5 consecutive restarts with exponential backoff |
| Packaged app launch & local bridge | `release\win-unpacked\Aura V3.exe` starts Island + Studio + Bridge | Launched packaged `Aura V3.exe`; spawned `AuraWindowsConnector.exe` and `http://127.0.0.1:47821/health` returned `200 OK` | **PASS** | Requires `ELECTRON_RUN_AS_NODE` unset (normal Windows launch) |
| Installation, upgrade, and uninstallation | NSIS (`Aura-V3-Setup-0.1.0.exe`), Portable, and MSIX build cleanly | Built `Aura-V3-Setup-0.1.0.exe` (`x64`), `Aura-V3-Portable-0.1.0.exe` (`x64`), and installed `AuraWindowsConnector.msix` | **NOT TESTED** | Packaging & MSIX install **PASS**; interactive NSIS wizard install/upgrade/uninstall not executed |

---

## Release Recommendation
**Recommendation: HOLD FOR PRODUCTION RELEASE (Staging / Developer Preview Ready Only)**

### Blocking Items Before Public Production Release
1. **Code Signing Certificates**: `Aura-V3-Setup-0.1.0.exe` and `Aura-V3-Portable-0.1.0.exe` are currently **unsigned**, and `AuraWindowsConnector.msix` is signed with a development self-signed certificate (`CN=AuraV3Dev`). Public distribution requires a trusted Authenticode CA certificate for both the Electron installers and the MSIX connector.
2. **Untested Live Hardware/App Scenarios**: Multi-monitor, DPI scaling, physical sleep/resume, screen lock, active SMTC media playback, third-party app toasts (WhatsApp, Discord, Teams, Outlook, browsers), and interactive NSIS upgrade/uninstall flows remain `NOT TESTED` and should be verified on a physical Windows 11 test matrix prior to general release.
