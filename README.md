<div align="center">

<img src="assets/icon.png" alt="Aura V3 Logo" width="84" height="84" />

# Aura V3

**Luminous Edge Glass Dynamic Island for Windows 11**

*Floating click-through desktop overlay dengan notifikasi native Windows 11, kontrol media SMTC real-time, pemantauan sistem modular, dan Privacy Shield.*

[![Platform](https://img.shields.io/badge/Platform-Windows%2011%20(x64)-0078D4?style=for-the-badge&logo=windows11&logoColor=white)](DISTRIBUTION.md)
[![Electron](https://img.shields.io/badge/Electron-35-47848F?style=for-the-badge&logo=electron&logoColor=white)](package.json)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](package.json)
[![Tests](https://img.shields.io/badge/Tests-22%2F22%20Passing-10B981?style=for-the-badge)](QA_REPORT.md)

<br />

<img src="assets/aura-v3-preview.gif" alt="Aura V3 Live Preview — Idle, Smart Message, Live Media, System State, and Luminous Stack" width="640" />

<p><sub>Rekaman langsung di Windows 11: <b>Idle Pill → Smart Message → Live Media → System State → Luminous Notification Stack</b></sub></p>

</div>

---

## Apa Itu Aura V3?

**Aura V3** mengubah tepi atas layar Windows 11 Anda menjadi **floating island interaktif** yang transparan dan *click-through*. Saat tidak disentuh, klik mouse menembus langsung ke aplikasi di belakangnya; saat notifikasi masuk, musik diputar, perangkat USB/Bluetooth terhubung, atau Anda mengarahkan kursor, Island bermorfosis secara halus dengan animasi spring *Luminous Edge Glass*.

---

## Fitur Utama

### 1. 4 Arketipe Tampilan Adaptif
| Arketipe | Fungsi |
| :--- | :--- |
| **Smart Message Island** | Menampilkan notifikasi native Windows 11 dengan 3 level pratinjau (*Signal → Snapshot → Expanded*), ikon & warna aksen aplikasi otomatis, serta tombol *Senyapkan 1 Jam* & *Tutup*. |
| **Live Media Island** | Terhubung langsung ke **Windows SMTC** (`GlobalSystemMediaTransportControlsSessionManager`) untuk Spotify, Chrome, Edge, Apple Music, dan Windows Media Player — lengkap dengan artwork album, timeline nyata, dan kontrol Play/Pause/Next/Prev/Seek. |
| **System State Island** | Menampilkan event sistem real-time: baterai & charging, volume & mute audio, perangkat Bluetooth, Wi-Fi/Ethernet, USB arrival/removal, perubahan layar, sleep/resume, dan unduhan aktif. |
| **Luminous Notification Stack** | Mengelompokkan burst notifikasi cepat secara otomatis (maks. 3 lapis visual collapsed / 5 kartu expanded scrollable) tanpa menumpuk atau merusak transisi. |

### 2. Native Windows 11 Integration (MSIX + WinRT)
- **Universal Notification Listener**: Menggunakan API resmi `Windows.UI.Notifications.Management.UserNotificationListener` melalui companion MSIX (`com.aura.v3.connector`) dengan deduplikasi, baseline anti-replay, dan auto-recovery.
- **Dynamic App Identity Resolver**: Mendeteksi aplikasi **Win32**, **UWP**, **MSIX**, dan **PWA** dari metadata Windows & AUMID secara otomatis (tanpa daftar aplikasi hardcoded), lengkap dengan ekstraksi ikon & warna dominan.
- **Intelligent Notification Router**: Mengklasifikasikan notifikasi ke 8 kategori (`communication`, `email`, `system-alert`, `security-alert`, `download-progress`, `reminder`, `calendar`, `general`), melindungi notifikasi `urgent`, serta memulihkan sesi media setelah notifikasi selesai.

### 3. Aura Privacy Shield & Notification Center
- **5 Mode Privasi**: `Full Preview`, `Sender Only`, `App Only`, `Private Mode` (redaksi konten sensitif di Main Process **sebelum** dikirim ke renderer), dan `Presentation Mode`.
- **Per-App Rules & Windows Focus**: Mendukung override privasi & pengecualian per aplikasi berbasis identitas stabil, supresi otomatis saat layar terkunci (`Win+L`), serta menghormati status `SHQueryUserNotificationState` (*Quiet Hours / Focus*).
- **Notification Center (Memory-Only)**: Dapat diakses dari **Floating Island** maupun **System Tray** dengan pencarian, filter aplikasi, kartu *expandable*, kontrol mute, dan pemisahan tegas antara tutup lokal Aura vs Windows.

### 4. Aura Studio & Connectivity Dashboard
- **Visual & Glow Engine**: 6 preset tema (*Aurora Glass*, *Deep Ocean*, *Emerald Pulse*, *Neon Violet*, *Arctic Frost*, *Solar Glow*), 6 mode animasi GPU-composited (`auto`, `breathing`, `wave`, `orbital`, `audio`, `idle`), *cursor-reactive spotlight*, dan editor JSON tema.
- **Connectivity Dashboard**: Memantau status terverifikasi secara real-time untuk Listener, Izin Notifikasi, Native Connector, Local Secure Bridge (`127.0.0.1:47821`), Media SMTC, Baterai, Jaringan, Bluetooth, serta daftar aplikasi terdeteksi.

---

## Arsitektur Singkat

```text
Windows 11 OS (WinRT Toast, SMTC, Core Audio, Bluetooth, USB, Network)
   │
   ▼  (MSIX Package Identity: com.aura.v3.connector, JSON via stdin/stdout)
Electron Main Process (Node.js)
   ├── AppIdentityResolver      (Win32 / UWP / MSIX / PWA + LRU cache)
   ├── PrivacyShield            (Pre-renderer redaction, lock/focus suppression)
   ├── SystemEventEngine        (9 independent event-driven providers)
   └── Local Secure Bridge      (127.0.0.1:47821, 16KB limit, DPAPI token, 429 rate-limit)
   │
   ▼  (Sandboxed contextBridge: window.auraAPI)
React 19 Renderer (Island Overlay 540×460 + Lazy Aura Studio)
```

---

## Mulai Cepat (Development & Build)

### Prasyarat
- **Windows 11** (`x64`)
- **Node.js** v20+
- **Windows SDK 10.0.26100.0** + `.NET Framework 4.8` (`csc.exe`, bawaan Windows) untuk membangun C# Windows Connector & MSIX.

### Instalasi & Jalankan
```powershell
git clone https://github.com/haliosiv/aura-v3.git
cd aura-v3
npm install
```

Bangun native Windows connector dan jalankan aplikasi desktop:
```powershell
npm run build:connector
npm run dev
```

*(Opsional)* Untuk mengaktifkan `UserNotificationListener` secara penuh di Windows 11 selama pengembangan, pasang paket MSIX dev dari PowerShell (**Run as Administrator** satu kali untuk trust sertifikat lokal):
```powershell
powershell -ExecutionPolicy Bypass -File scripts/install-win-connector-msix.ps1
```

### Perintah Penting
| Perintah | Keterangan |
| :--- | :--- |
| `npm run dev` | Jalankan Vite + Electron secara live dengan panel Dev Simulator |
| `npm test` | Jalankan seluruh 22 unit test di 6 suite |
| `npm run build:connector` | Kompilasi `AuraWindowsConnector.exe` & paket `AuraWindowsConnector.msix` |
| `npm run build` | Typecheck TypeScript + build produksi (`dist/` & `dist-electron/`) |
| `npm run dist:win` | Build connector, aplikasi, dan installer Windows NSIS + Portable di `release/` |

---

## Dokumentasi Teknis & Laporan
- [SECURITY.md](SECURITY.md) — Audit keamanan, sandboxing, validasi IPC, enkripsi DPAPI, dan rate limiting.
- [PERFORMANCE.md](PERFORMANCE.md) — Pengukuran aktual CPU & RAM saat idle dan burst notifikasi.
- [DISTRIBUTION.md](DISTRIBUTION.md) — Panduan packaging NSIS + MSIX, code signing, dan migrasi konfigurasi.
- [QA_REPORT.md](QA_REPORT.md) — Matriks hasil pengujian kompatibilitas Windows 11.
