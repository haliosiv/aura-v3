# Aura V3

Aplikasi desktop Windows 11 floating island overlay (*Luminous Edge Glass*) berbasis **Electron**, **React**, **TypeScript**, **Tailwind CSS v4**, **Framer Motion**, dan **Zustand**.

## Fitur Utama
- **Floating Overlay Click-Through**: Jendela transparan `540×460` di top-center layar (`setIgnoreMouseEvents(true, { forward: true })`) dan System Tray (`Buka Aura Studio`, `Presentation Mode`, `Cek Pembaruan`, `Keluar`).
- **Luminous Edge Glass & Motion Glow Engine**: 6 preset visual, 6 mode animasi GPU-composited (`auto`, `breathing`, `wave`, `orbital`, `audio`, `idle`), *cursor-reactive glow*, dan animasi *liquid morph* dari tepi atas.
- **4 Arketipe Tampilan**:
  - Smart Message Island (`WhatsApp`, `Gmail`, `Telegram`, `Discord` dengan 3 level preview)
  - Live Media Island (Compact & Expanded player)
  - Progress & System States (`charging`, `download`, `ai`, `success`)
  - Aura Luminous Notification Stack
- **Aura Connect**: Pemantauan baterai/charging (`powerMonitor` + `navigator.getBattery()`), folder Downloads (`fs.watch`), dan Local Event Bridge (`http://127.0.0.1:47821/event`).
- **Aura Studio & Privacy Shield**: Pengaturan real-time antar jendela, validasi JSON tema, persistensi lokal `aura-config.json`, serta dukungan auto-update (`electron-updater`).

## Menjalankan di Komputer Lain

### Prasyarat
- **Node.js** v20+ (tidak memerlukan Rust, Visual Studio Build Tools, maupun Windows SDK).

### Langkah Setup
```bash
git clone https://github.com/haliosiv/aura-v3.git
cd aura-v3
npm install
```

### Perintah Pengembangan & Build
- Mode pengembangan (hot-reload + panel Dev Sim):
  ```bash
  npm run dev
  ```
- Typecheck & build produksi (`dist/` + `dist-electron/`):
  ```bash
  npm run build
  ```
- Packaging installer Windows NSIS & Portable `.exe` ke folder `release/`:
  ```bash
  npm run dist:win
  ```
