# Aura V3 — Windows 11 Packaging & Distribution Guide

## 1. Integrated Deployment Architecture (Electron + MSIX Connector)
Windows 11 `UserNotificationListener` requires **MSIX Package Identity** (`uap3:Capability Name="userNotificationListener"`). Aura V3 uses a clean two-part architecture that avoids breaking Electron transparent/click-through overlays:
1. **Electron Shell (`Aura V3`)**: Packaged with `electron-builder` into NSIS (`Aura-V3-Setup-<version>.exe` + `.blockmap` + `app-update.yml`) and Portable (`Aura-V3-Portable-<version>.exe`).
2. **Native Windows Connector (`com.aura.v3.connector`)**: Packaged as `AuraWindowsConnector.msix` and bundled into `resources/connector/` via `extraResources` in `electron-builder.yml`.
   - When `com.aura.v3.connector` is installed, Electron spawns `%LOCALAPPDATA%\Microsoft\WindowsApps\aura-windows-connector.exe` (with full MSIX Package Identity).
   - If the MSIX is not yet installed, Electron falls back to `resources/connector/AuraWindowsConnector.exe` for SMTC media and system providers while clearly reporting `no_package_identity` / `denied` for `UserNotificationListener`.

## 2. Code Signing & Windows Trust Requirements
- **Production Releases**: Sign both `Aura-V3-Setup-*.exe` / `Aura-V3-Portable-*.exe` AND `AuraWindowsConnector.msix` using an Authenticode code-signing certificate issued by a trusted CA (EV/OV or Azure Trusted Signing) whose publisher matches `AppxManifest.xml` (`Publisher="CN=..."`).
- **Development / Internal Sideloading**: `scripts/install-win-connector-msix.ps1` signs `AuraWindowsConnector.msix` with a `CN=AuraV3Dev` self-signed certificate and requires importing it into `Cert:\LocalMachine\TrustedPeople` as Administrator (Windows trust requirements are never bypassed).

## 3. Architectures (x64 & ARM64)
- **x64 (Verified)**: `electron-builder.yml` targets `x64` (`nsis` + `portable`) and `scripts/build-win-connector.mjs` compiles `/platform:x64` against Windows SDK `10.0.26100.0`.
- **ARM64 (Not Built/Tested on this Host)**: Building native ARM64 requires targeting `arch: [arm64]` in `electron-builder.yml`, compiling `Program.cs` with `/platform:arm64` (or `AnyCPU` with `ProcessorArchitecture="arm64"` in `AppxManifest.xml`), and testing on Windows 11 ARM64 hardware.

## 4. Lifecycle, Onboarding, Startup & Upgrades
- **First-Run Onboarding**: On first packaged launch (`onboardingCompleted === false`), Aura automatically opens Aura Studio so users can review permissions and trigger `Minta Izin Notifikasi` from a foreground UI.
- **Optional Startup with Windows**: Managed via System Tray → **Jalankan saat Windows Mulai** (`app.setLoginItemSettings`), persisted as `launchAtStartup` in `%APPDATA%\Aura V3\aura-config.json`.
- **Configuration Migration**: `electron/config.ts` stamps `configVersion: 2` and merges previous v1 user preferences (`theme`, `privacy`, `excludedApps`, `appModeOverrides`, `bridgeToken` / DPAPI `bridgeTokenEncrypted`) without data loss.
- **Updates & Rollback**: NSIS uses `differentialPackage: store-asar` with `.blockmap` and `electron-updater` (`app-update.yml`) for delta updates.
- **Clean Uninstallation**:
  - Uninstall **Aura V3** via Windows Settings → Installed Apps (or NSIS uninstaller).
  - Uninstall the companion connector via `powershell -ExecutionPolicy Bypass -File scripts/install-win-connector-msix.ps1 -Uninstall` (or `Get-AppxPackage com.aura.v3.connector | Remove-AppxPackage`).
