import { app, powerMonitor, screen } from "electron";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import type {
  ProviderAvailability,
  SystemEventProvider,
} from "./types";

const PARTIAL_EXT_RE = /\.(crdownload|part|tmp)$/i;

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function createBatteryProvider(
  onRawPowerState: (onAc: boolean) => void,
): SystemEventProvider {
  let onAcHandler: (() => void) | null = null;
  let onBatteryHandler: (() => void) | null = null;
  let available = false;

  const getAvailability = (): ProviderAvailability => ({
    id: "battery",
    name: "Baterai & Daya AC",
    available,
    mode: available ? "event-driven" : "unsupported",
    reason: available
      ? "Electron powerMonitor (on-ac / on-battery)"
      : "powerMonitor belum aktif",
  });

  return {
    id: "battery",
    name: "Baterai & Daya AC",
    start() {
      onAcHandler = () => onRawPowerState(true);
      onBatteryHandler = () => onRawPowerState(false);
      powerMonitor.on("on-ac", onAcHandler);
      powerMonitor.on("on-battery", onBatteryHandler);
      available = true;
    },
    stop() {
      if (onAcHandler) powerMonitor.removeListener("on-ac", onAcHandler);
      if (onBatteryHandler)
        powerMonitor.removeListener("on-battery", onBatteryHandler);
      onAcHandler = null;
      onBatteryHandler = null;
      available = false;
    },
    getAvailability,
  };
}

export function createPowerSleepResumeProvider(): SystemEventProvider {
  let onSuspend: (() => void) | null = null;
  let onResume: (() => void) | null = null;
  let available = false;

  const getAvailability = (): ProviderAvailability => ({
    id: "power",
    name: "Sleep & Resume",
    available,
    mode: available ? "event-driven" : "unsupported",
    reason: available
      ? "Electron powerMonitor (suspend / resume)"
      : "powerMonitor belum aktif",
  });

  return {
    id: "power",
    name: "Sleep & Resume",
    start(emit) {
      onSuspend = () => {
        emit({
          provider: "power",
          kind: "power",
          title: "Sistem Masuk Mode Tidur",
          subtitle: "Listener dijeda sementara",
        });
      };
      onResume = () => {
        emit({
          provider: "power",
          kind: "power",
          title: "Sistem Aktif Kembali",
          subtitle: "Koneksi & listener dipulihkan",
          autoDismissMs: 2800,
        });
      };
      powerMonitor.on("suspend", onSuspend);
      powerMonitor.on("resume", onResume);
      available = true;
    },
    stop() {
      if (onSuspend) powerMonitor.removeListener("suspend", onSuspend);
      if (onResume) powerMonitor.removeListener("resume", onResume);
      onSuspend = null;
      onResume = null;
      available = false;
    },
    getAvailability,
  };
}

export function createScreenLockProvider(
  onLockStateChange: (locked: boolean) => void,
): SystemEventProvider {
  let onLock: (() => void) | null = null;
  let onUnlock: (() => void) | null = null;
  let available = false;

  const getAvailability = (): ProviderAvailability => ({
    id: "screen_lock",
    name: "Kunci Layar",
    available,
    mode: available ? "event-driven" : "unsupported",
    reason: available
      ? "Electron powerMonitor (lock-screen / unlock-screen)"
      : "powerMonitor belum aktif",
  });

  return {
    id: "screen_lock",
    name: "Kunci Layar",
    start() {
      onLock = () => onLockStateChange(true);
      onUnlock = () => onLockStateChange(false);
      powerMonitor.on("lock-screen", onLock);
      powerMonitor.on("unlock-screen", onUnlock);
      available = true;
    },
    stop() {
      if (onLock) powerMonitor.removeListener("lock-screen", onLock);
      if (onUnlock) powerMonitor.removeListener("unlock-screen", onUnlock);
      onLock = null;
      onUnlock = null;
      available = false;
    },
    getAvailability,
  };
}

export function createDisplayProvider(): SystemEventProvider {
  let onAdded: (() => void) | null = null;
  let onRemoved: (() => void) | null = null;
  let onMetrics: (() => void) | null = null;
  let available = false;
  let lastKey = "";

  const getAvailability = (): ProviderAvailability => ({
    id: "display",
    name: "Konfigurasi Layar",
    available,
    mode: available ? "event-driven" : "unsupported",
    reason: available
      ? "Electron screen (display-added / removed / metrics)"
      : "screen API belum aktif",
  });

  return {
    id: "display",
    name: "Konfigurasi Layar",
    start(emit) {
      const emitCurrentDisplays = (label: string) => {
        const displays = screen.getAllDisplays();
        const primary = screen.getPrimaryDisplay();
        const summary = `${displays.length} layar • Utama ${primary.size.width}×${primary.size.height}`;
        const key = `${label}|${summary}`;
        if (key === lastKey) return;
        lastKey = key;
        emit({
          provider: "display",
          kind: "display",
          title: label,
          subtitle: summary,
          autoDismissMs: 3000,
        });
      };

      onAdded = () => emitCurrentDisplays("Layar Eksternal Terhubung");
      onRemoved = () => emitCurrentDisplays("Layar Dilepas");
      onMetrics = () => emitCurrentDisplays("Konfigurasi Layar Diperbarui");

      screen.on("display-added", onAdded);
      screen.on("display-removed", onRemoved);
      screen.on("display-metrics-changed", onMetrics);
      available = true;
    },
    stop() {
      if (onAdded) screen.removeListener("display-added", onAdded);
      if (onRemoved) screen.removeListener("display-removed", onRemoved);
      if (onMetrics) screen.removeListener("display-metrics-changed", onMetrics);
      onAdded = null;
      onRemoved = null;
      onMetrics = null;
      available = false;
    },
    getAvailability,
  };
}

export function createDownloadsProvider(): SystemEventProvider {
  let watcher: fs.FSWatcher | null = null;
  const active = new Map<
    string,
    { filename: string; timer?: NodeJS.Timeout }
  >();
  let available = false;

  const getAvailability = (): ProviderAvailability => ({
    id: "downloads",
    name: "Folder Unduhan",
    available,
    mode: available ? "event-driven" : "unsupported",
    reason: available
      ? "Node fs.watch pada folder Downloads (tanpa persentase fiktif)"
      : "Folder Downloads tidak dapat dipantau",
  });

  return {
    id: "downloads",
    name: "Folder Unduhan",
    start(emit) {
      try {
        const downloadsDir = app.getPath("downloads");
        if (!fs.existsSync(downloadsDir)) {
          available = false;
          return;
        }

        watcher = fs.watch(downloadsDir, (_eventType, rawName) => {
          if (!rawName) return;
          const filename = String(rawName);
          const fullPath = path.join(downloadsDir, filename);

          if (PARTIAL_EXT_RE.test(filename)) {
            const baseKey = filename.replace(PARTIAL_EXT_RE, "").toLowerCase();
            const existing = active.get(baseKey);
            if (existing?.timer) clearTimeout(existing.timer);
            const timer = setTimeout(() => {
              active.delete(baseKey);
            }, 90_000);
            active.set(baseKey, { filename, timer });

            void fsp
              .stat(fullPath)
              .then((st) => {
                emit({
                  provider: "downloads",
                  kind: "download",
                  title: "Mengunduh File",
                  subtitle: `${filename} (${formatBytes(st.size)})`,
                  indeterminate: true,
                });
              })
              .catch(() => {});
            return;
          }

          const completedKey = filename.toLowerCase();
          const entry = active.get(completedKey);
          if (entry && fs.existsSync(fullPath)) {
            if (entry.timer) clearTimeout(entry.timer);
            active.delete(completedKey);
            emit({
              provider: "downloads",
              kind: "success",
              title: "Unduhan Selesai",
              subtitle: filename,
              percent: 100,
              autoDismissMs: 3000,
            });
          }
        });

        watcher.on("error", () => {});
        available = true;
      } catch {
        available = false;
      }
    },
    stop() {
      if (watcher) {
        watcher.close();
        watcher = null;
      }
      for (const item of active.values()) {
        if (item.timer) clearTimeout(item.timer);
      }
      active.clear();
      available = false;
    },
    getAvailability,
  };
}
