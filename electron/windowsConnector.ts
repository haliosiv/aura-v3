import { app, type BrowserWindow } from "electron";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { validateAndNormalizeNotification } from "../src/lib/notifications";
import type {
  MediaControlPayload,
  WindowsConnectorState,
  WindowsConnectorStatus,
  WindowsFocusState,
} from "../src/types/aura";
import { sharedWindowsAppIdentityResolver } from "./appIdentityResolver";
import {
  evaluatePrivacyShieldInMain,
  type PrivacyEvaluationContext,
} from "./privacyShield";
import type {
  ProviderAvailability,
  SystemEventKind,
  SystemEventPayload,
  SystemEventProviderId,
} from "./systemEvents/types";

export interface WindowsConnectorCallbacks {
  getIslandWindow: () => BrowserWindow | null;
  getPrivacyContext: () => PrivacyEvaluationContext;
  onStatusChange: (status: WindowsConnectorStatus) => void;
  onNotificationRemoved: (id: string) => void;
  onSystemEvent?: (event: SystemEventPayload) => void;
  onProvidersAvailability?: (items: ProviderAvailability[]) => void;
}

let connectorProc: ChildProcessWithoutNullStreams | null = null;
let callbacksRef: WindowsConnectorCallbacks | null = null;
let stopping = false;
let restartTimer: NodeJS.Timeout | undefined;
let consecutiveRestarts = 0;
let lastConnectorEventAt: string | null = null;
let lastMediaState: {
  connected: boolean;
  sessionsCount: number;
  sourceApp?: string;
  title?: string;
  lastEventAt: string | null;
} = {
  connected: false,
  sessionsCount: 0,
  lastEventAt: null,
};

let currentStatus: WindowsConnectorStatus = {
  state: "starting",
  packagedIdentity: false,
  message: "Menginisialisasi Windows Notification Connector...",
  updatedAt: new Date().toISOString(),
};

function fileExistsIncludingReparsePoint(filePath: string): boolean {
  try {
    fs.lstatSync(filePath);
    return true;
  } catch {
    return false;
  }
}

function resolveConnectorExecutable(): {
  exePath: string;
  packagedIdentity: boolean;
} | null {
  if (process.platform !== "win32") {
    return null;
  }

  const localAppData = process.env.LOCALAPPDATA ?? "";
  if (localAppData) {
    const msixAlias = path.join(
      localAppData,
      "Microsoft",
      "WindowsApps",
      "aura-windows-connector.exe",
    );
    if (fileExistsIncludingReparsePoint(msixAlias)) {
      return { exePath: msixAlias, packagedIdentity: true };
    }
  }

  const unpackagedPath = app.isPackaged
    ? path.join(process.resourcesPath, "connector", "AuraWindowsConnector.exe")
    : path.join(app.getAppPath(), "dist-connector", "AuraWindowsConnector.exe");

  if (fileExistsIncludingReparsePoint(unpackagedPath)) {
    return { exePath: unpackagedPath, packagedIdentity: false };
  }

  return null;
}

function updateStatus(partial: Partial<WindowsConnectorStatus>): void {
  currentStatus = {
    ...currentStatus,
    ...partial,
    updatedAt: new Date().toISOString(),
  };
  callbacksRef?.onStatusChange(currentStatus);
}

function handleConnectorLine(rawLine: string): void {
  const trimmed = rawLine.trim();
  if (!trimmed) return;

  let msg: Record<string, unknown>;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return;
    }
    msg = parsed as Record<string, unknown>;
  } catch {
    return;
  }

  const type = typeof msg.type === "string" ? msg.type : "";

  if (type === "status") {
    const rawState =
      typeof msg.status === "string" ? msg.status : "error";
    const allowedStates = new Set<WindowsConnectorState>([
      "starting",
      "allowed",
      "denied",
      "unspecified",
      "revoked",
      "no_package_identity",
      "requesting",
      "suspended",
      "resuming",
      "not_built",
      "unavailable",
      "error",
    ]);
    const state: WindowsConnectorState = allowedStates.has(
      rawState as WindowsConnectorState,
    )
      ? (rawState as WindowsConnectorState)
      : "error";

    if (state === "allowed") {
      consecutiveRestarts = 0;
    }

    const validFocusStates = new Set<WindowsFocusState>([
      "accepts",
      "quiet_time",
      "presentation_mode",
      "busy",
      "unsupported",
    ]);
    const focusState: WindowsFocusState | undefined =
      typeof msg.focusState === "string" &&
      validFocusStates.has(msg.focusState as WindowsFocusState)
        ? (msg.focusState as WindowsFocusState)
        : undefined;

    updateStatus({
      state,
      accessStatus:
        typeof msg.accessStatus === "string" ? msg.accessStatus : undefined,
      message:
        typeof msg.message === "string"
          ? msg.message
          : "Status connector diperbarui.",
      hresult: typeof msg.hresult === "string" ? msg.hresult : undefined,
      focusState,
      focusSupported:
        typeof msg.focusSupported === "boolean"
          ? msg.focusSupported
          : undefined,
      focusMessage:
        typeof msg.focusMessage === "string" ? msg.focusMessage : undefined,
    });
    return;
  }

  if (type === "notification_added") {
    lastConnectorEventAt = new Date().toISOString();
    const resolvedApp = sharedWindowsAppIdentityResolver.resolve(msg);
    const enrichedPayload = {
      ...msg,
      app: resolvedApp.displayName,
      appId: resolvedApp.appId,
      aumid: resolvedApp.aumid ?? msg.aumid,
      packageIdentity: resolvedApp.packageIdentity,
      appType: resolvedApp.appType,
      icon: resolvedApp.icon,
      accentColor: resolvedApp.accentColor,
    };

    const validated = validateAndNormalizeNotification(enrichedPayload, {
      defaultSource: "windows-native",
    });
    if (!validated.ok) return;

    const privacyContext = callbacksRef?.getPrivacyContext();
    const evaluated = privacyContext
      ? evaluatePrivacyShieldInMain(validated.notification, privacyContext)
      : { suppressed: false, notification: validated.notification };

    if (evaluated.suppressed) {
      return;
    }

    const win = callbacksRef?.getIslandWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send("aura:notification", evaluated.notification);
    }
    return;
  }

  if (type === "notification_removed" && typeof msg.id === "string") {
    callbacksRef?.onNotificationRemoved(msg.id);
    return;
  }

  if (type === "media_session_update") {
    const nowIso = new Date().toISOString();
    lastConnectorEventAt = nowIso;
    const connected = Boolean(msg.connected);
    const sourceAppId =
      typeof msg.sourceAppId === "string" ? msg.sourceAppId : "";
    const resolvedMediaApp = sourceAppId
      ? sharedWindowsAppIdentityResolver.resolve({
          app: sourceAppId,
          aumid: sourceAppId,
        })
      : null;

    const mediaTitle = typeof msg.title === "string" ? msg.title : "Media Aktif";
    const mediaSessionsCount =
      typeof msg.sessionsCount === "number" ? msg.sessionsCount : 0;

    lastMediaState = {
      connected,
      sessionsCount: mediaSessionsCount,
      sourceApp: resolvedMediaApp?.displayName,
      title: connected ? mediaTitle : undefined,
      lastEventAt: nowIso,
    };

    const win = callbacksRef?.getIslandWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send("aura:media-update", {
        isNativeSession: true,
        connected,
        sourceApp: resolvedMediaApp?.displayName ?? "Media",
        title: typeof msg.title === "string" ? msg.title : "Media Aktif",
        artist: typeof msg.artist === "string" ? msg.artist : "",
        playing: Boolean(msg.playing),
        elapsedSec:
          typeof msg.elapsedSec === "number" ? msg.elapsedSec : 0,
        durationSec:
          typeof msg.durationSec === "number" ? msg.durationSec : 0,
        artworkUrl:
          typeof msg.artworkUrl === "string" ? msg.artworkUrl : undefined,
        dominantColor:
          typeof msg.dominantColor === "string" ? msg.dominantColor : undefined,
        sessionsCount:
          typeof msg.sessionsCount === "number" ? msg.sessionsCount : 0,
        canPlayPause:
          typeof msg.canPlayPause === "boolean" ? msg.canPlayPause : true,
        canNext: typeof msg.canNext === "boolean" ? msg.canNext : false,
        canPrevious:
          typeof msg.canPrevious === "boolean" ? msg.canPrevious : false,
        canSeek: typeof msg.canSeek === "boolean" ? msg.canSeek : false,
      });
    }
    return;
  }

  if (type === "system_providers_status") {
    const items: ProviderAvailability[] = [
      {
        id: "audio",
        name: "Volume & Mute Audio",
        available: Boolean(msg.audio),
        mode: msg.audio ? "event-driven" : "unsupported",
        reason: msg.audio
          ? "Windows Core Audio (IAudioEndpointVolumeCallback)"
          : "Tidak ada endpoint audio default",
      },
      {
        id: "bluetooth",
        name: "Perangkat Bluetooth",
        available: Boolean(msg.bluetooth),
        mode: msg.bluetooth ? "event-driven" : "unsupported",
        reason: msg.bluetooth
          ? "WinRT Bluetooth DeviceWatcher"
          : "Adaptor Bluetooth tidak tersedia atau dinonaktifkan",
      },
      {
        id: "network",
        name: "Wi-Fi & Ethernet",
        available: Boolean(msg.network),
        mode: msg.network ? "event-driven" : "unsupported",
        reason: msg.network
          ? "NetworkChange.NetworkAvailabilityChanged"
          : "NetworkChange tidak tersedia",
      },
      {
        id: "usb",
        name: "Perangkat USB",
        available: Boolean(msg.usb),
        mode: msg.usb ? "event-driven" : "unsupported",
        reason: msg.usb
          ? "Win32 WM_DEVICECHANGE"
          : "Monitor perangkat USB tidak tersedia",
      },
    ];
    callbacksRef?.onProvidersAvailability?.(items);
    return;
  }

  if (type === "system_event") {
    lastConnectorEventAt = new Date().toISOString();
    const provider =
      typeof msg.provider === "string"
        ? (msg.provider as SystemEventProviderId)
        : "usb";
    const kind =
      typeof msg.kind === "string" ? (msg.kind as SystemEventKind) : "usb";
    callbacksRef?.onSystemEvent?.({
      provider,
      kind,
      title: typeof msg.title === "string" ? msg.title : "Status Sistem",
      subtitle: typeof msg.subtitle === "string" ? msg.subtitle : "",
      percent: typeof msg.percent === "number" ? msg.percent : undefined,
      muted: typeof msg.muted === "boolean" ? msg.muted : undefined,
    });
  }
}

function spawnConnectorProcess(requestAccessOnStart = false): void {
  if (stopping || connectorProc) return;

  const resolved = resolveConnectorExecutable();
  if (!resolved) {
    updateStatus({
      state: "not_built",
      packagedIdentity: false,
      message:
        "Connector C# belum tersedia. Jalankan `npm run build:connector` untuk membangun AuraWindowsConnector.exe & MSIX.",
    });
    return;
  }

  updateStatus({
    state: "starting",
    packagedIdentity: resolved.packagedIdentity,
    message: resolved.packagedIdentity
      ? "Menjalankan Windows Connector (MSIX Package Identity aktif)..."
      : "Menjalankan Windows Connector (mode unpackaged — MSIX belum terpasang)...",
  });

  const args = requestAccessOnStart ? ["--request-access"] : [];
  const child = spawn(resolved.exePath, args, {
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });

  connectorProc = child;

  let stdoutBuffer = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    stdoutBuffer += chunk;
    let nlIndex = stdoutBuffer.indexOf("\n");
    while (nlIndex !== -1) {
      const line = stdoutBuffer.slice(0, nlIndex);
      stdoutBuffer = stdoutBuffer.slice(nlIndex + 1);
      handleConnectorLine(line);
      nlIndex = stdoutBuffer.indexOf("\n");
    }
  });

  child.on("error", (err) => {
    connectorProc = null;
    updateStatus({
      state: "error",
      message: `Gagal menjalankan Windows Connector: ${err.message}`,
    });
  });

  child.on("exit", (code) => {
    connectorProc = null;
    if (stopping) return;

    if (consecutiveRestarts < 5) {
      consecutiveRestarts += 1;
      const delayMs = Math.min(10_000, consecutiveRestarts * 2000);
      updateStatus({
        state: "error",
        message: `Connector berhenti (kode ${code ?? "null"}). Mencoba pulihkan dalam ${Math.round(delayMs / 1000)} detik...`,
      });
      restartTimer = setTimeout(() => {
        restartTimer = undefined;
        spawnConnectorProcess(false);
      }, delayMs);
    } else {
      updateStatus({
        state: "error",
        message:
          "Windows Connector berhenti berulang kali. Periksa instalasi MSIX dan izin notifikasi Windows.",
      });
    }
  });
}

export function startWindowsConnector(
  callbacks: WindowsConnectorCallbacks,
): void {
  callbacksRef = callbacks;
  stopping = false;
  consecutiveRestarts = 0;
  spawnConnectorProcess(false);
}

export function stopWindowsConnector(): void {
  stopping = true;
  if (restartTimer !== undefined) {
    clearTimeout(restartTimer);
    restartTimer = undefined;
  }
  if (connectorProc) {
    try {
      connectorProc.stdin.write("quit\n");
    } catch {}
    const proc = connectorProc;
    connectorProc = null;
    setTimeout(() => {
      if (!proc.killed) {
        try {
          proc.kill();
        } catch {}
      }
    }, 300);
  }
}

export function getWindowsConnectorStatus(): WindowsConnectorStatus {
  return currentStatus;
}

export function getWindowsConnectorTelemetry() {
  return {
    processRunning: Boolean(connectorProc && !connectorProc.killed),
    lastEventAt: lastConnectorEventAt,
    media: lastMediaState,
  };
}

export function reconnectWindowsConnector(): void {
  stopWindowsConnector();
  if (!callbacksRef) return;
  setTimeout(() => {
    if (!callbacksRef) return;
    stopping = false;
    consecutiveRestarts = 0;
    spawnConnectorProcess(false);
  }, 350);
}

export function requestWindowsNotificationAccess(): boolean {
  if (connectorProc && !connectorProc.killed) {
    try {
      connectorProc.stdin.write("request_access\n");
      return true;
    } catch {
      return false;
    }
  }
  stopping = false;
  consecutiveRestarts = 0;
  spawnConnectorProcess(true);
  return true;
}

export function reconcileWindowsNotifications(): boolean {
  if (connectorProc && !connectorProc.killed) {
    try {
      connectorProc.stdin.write("reconcile\n");
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function sendWindowsMediaControl(payload: MediaControlPayload): boolean {
  if (!payload || typeof payload.command !== "string") return false;
  if (connectorProc && !connectorProc.killed) {
    try {
      connectorProc.stdin.write(
        `${JSON.stringify({ cmd: "media_control", ...payload })}\n`,
      );
      return true;
    } catch {
      return false;
    }
  }
  return false;
}
