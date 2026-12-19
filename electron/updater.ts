import { app, type BrowserWindow } from "electron";
import electronUpdater, { type AppUpdater } from "electron-updater";

const { autoUpdater } = electronUpdater;

const STARTUP_UPDATE_DELAY_MS = 10_000;

let startupTimer: NodeJS.Timeout | undefined;
let isManualCheck = false;
let isInitialized = false;

function sendUpdaterState(
  getWindow: () => BrowserWindow | null,
  payload: {
    kind: "download" | "success" | "ai";
    title: string;
    subtitle: string;
    percent?: number;
  },
): void {
  const win = getWindow();
  if (!win || win.isDestroyed()) return;
  win.webContents.send("aura:system-state", payload);
}

function configureUpdaterCompat(updater: AppUpdater): void {
  const compat = updater as AppUpdater & {
    allowInsecureFeed?: boolean;
    crossOriginHeaders?: () => unknown[];
  };
  if ("allowInsecureFeed" in compat) {
    compat.allowInsecureFeed = !app.isPackaged;
  }
  if ("crossOriginHeaders" in compat) {
    compat.crossOriginHeaders = () => [];
  }
}

export function initAutoUpdater(getWindow: () => BrowserWindow | null): void {
  if (isInitialized) return;
  isInitialized = true;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.disableDifferentialDownload = false;
  configureUpdaterCompat(autoUpdater);

  autoUpdater.on("update-available", (info) => {
    isManualCheck = false;
    sendUpdaterState(getWindow, {
      kind: "download",
      title: "Pembaruan Tersedia",
      subtitle: `Mengunduh v${info.version} (differential)...`,
      percent: 12,
    });
  });

  autoUpdater.on("download-progress", (progress) => {
    const pct = Math.max(0, Math.min(100, Math.round(progress.percent)));
    sendUpdaterState(getWindow, {
      kind: "download",
      title: "Mengunduh Pembaruan",
      subtitle: `${pct}% selesai`,
      percent: pct,
    });
  });

  autoUpdater.on("update-downloaded", (event) => {
    isManualCheck = false;
    sendUpdaterState(getWindow, {
      kind: "success",
      title: "Pembaruan Siap",
      subtitle: `v${event.version} akan dipasang saat aplikasi ditutup`,
      percent: 100,
    });
  });

  autoUpdater.on("update-not-available", () => {
    if (!isManualCheck) return;
    isManualCheck = false;
    sendUpdaterState(getWindow, {
      kind: "success",
      title: "Aura V3 Terbaru",
      subtitle: `Versi ${app.getVersion()} sudah paling mutakhir`,
      percent: 100,
    });
  });

  autoUpdater.on("error", () => {
    if (!isManualCheck) return;
    isManualCheck = false;
    sendUpdaterState(getWindow, {
      kind: "ai",
      title: "Gagal Cek Pembaruan",
      subtitle: "Periksa koneksi internet atau URL rilis",
    });
  });

  // Only schedule background update check in packaged builds after 10s idle delay
  if (app.isPackaged) {
    startupTimer = setTimeout(() => {
      startupTimer = undefined;
      void autoUpdater.checkForUpdates().catch(() => {
        // Handled safely by autoUpdater 'error' listener
      });
    }, STARTUP_UPDATE_DELAY_MS);
  }
}

export function checkForUpdatesManual(
  getWindow: () => BrowserWindow | null,
): void {
  if (!app.isPackaged) {
    sendUpdaterState(getWindow, {
      kind: "success",
      title: "Mode Pengembangan",
      subtitle: "Auto-update aktif pada build packaged (.exe)",
      percent: 100,
    });
    return;
  }

  isManualCheck = true;
  sendUpdaterState(getWindow, {
    kind: "ai",
    title: "Memeriksa Pembaruan",
    subtitle: "Menghubungi server rilis...",
  });

  void autoUpdater.checkForUpdates().catch(() => {
    // Handled safely by autoUpdater 'error' listener
  });
}

export function disposeAutoUpdater(): void {
  if (startupTimer !== undefined) {
    clearTimeout(startupTimer);
    startupTimer = undefined;
  }
  autoUpdater.removeAllListeners();
  isInitialized = false;
}
