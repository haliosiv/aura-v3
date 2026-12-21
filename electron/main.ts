import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  Tray,
} from "electron";
import path from "node:path";
import {
  CURRENT_CONFIG_VERSION,
  DEFAULT_PERSISTED_CONFIG,
  flushPendingConfigSave,
  loadAuraConfig,
  scheduleConfigSave,
} from "./config";
import { sharedWindowsAppIdentityResolver } from "./appIdentityResolver";
import {
  getBridgeStatus,
  startAuraConnect,
  stopAuraConnect,
} from "./connect";
import {
  createBatteryProvider,
  createDisplayProvider,
  createDownloadsProvider,
  createPowerSleepResumeProvider,
  createScreenLockProvider,
} from "./systemEvents/electronProviders";
import { SystemEventEngine } from "./systemEvents/engine";
import {
  checkForUpdatesManual,
  disposeAutoUpdater,
  initAutoUpdater,
} from "./updater";
import {
  getWindowsConnectorStatus,
  getWindowsConnectorTelemetry,
  reconcileWindowsNotifications,
  reconnectWindowsConnector,
  requestWindowsNotificationAccess,
  sendWindowsMediaControl,
  startWindowsConnector,
  stopWindowsConnector,
} from "./windowsConnector";
import type {
  AuraTheme,
  ConnectivitySnapshot,
  InitialConfigPayload,
  MediaControlPayload,
  NotificationCenterAction,
  NotificationHistorySnapshot,
  PrivacySyncPayload,
} from "../src/types/aura";

// Ultra-Hemat Mode: Chromium memory & background network restrictions before app.whenReady()
app.commandLine.appendSwitch("js-flags", "--max-old-space-size=64");
app.commandLine.appendSwitch("disable-background-networking");
app.commandLine.appendSwitch("disable-default-apps");
app.commandLine.appendSwitch("disable-extensions");
app.commandLine.appendSwitch("disable-sync");
app.commandLine.appendSwitch("disable-component-update");

// Security hardening: enforce Chromium sandbox globally before app.whenReady()
app.enableSandbox();

const ISLAND_WIDTH = 540;
const ISLAND_HEIGHT = 460;
const TOP_OFFSET_PX = 0;

let islandWindow: BrowserWindow | null = null;
let studioWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let presentationMode = false;
let lastIgnoreMouse = true;

let currentThemeConfig: AuraTheme = structuredClone(
  DEFAULT_PERSISTED_CONFIG.theme,
);

let currentPrivacyConfig: PrivacySyncPayload = structuredClone(
  DEFAULT_PERSISTED_CONFIG.privacy,
);

let currentBridgeToken: string | undefined;
let launchAtStartup = false;
let onboardingCompleted = false;
let isScreenLocked = false;
let lastSystemEventAt: string | null = null;
const systemEventEngine = new SystemEventEngine();

function buildConnectivitySnapshot(): ConnectivitySnapshot {
  const connector = getWindowsConnectorStatus();
  const telemetry = getWindowsConnectorTelemetry();
  const bridge = getBridgeStatus();
  const candidates = [
    telemetry.lastEventAt,
    bridge.lastEventAt,
    lastSystemEventAt,
  ].filter((x): x is string => Boolean(x));
  candidates.sort();

  return {
    connector,
    connectorProcessRunning: telemetry.processRunning,
    bridge,
    media: telemetry.media,
    providers: systemEventEngine.getAvailabilities(),
    detectedApps: sharedWindowsAppIdentityResolver.getDetectedApps(),
    lastSuccessfulEventAt:
      candidates.length > 0 ? candidates[candidates.length - 1] : null,
  };
}
let memoryNotificationHistory: NotificationHistorySnapshot = {
  notifications: [],
  mutedUntilByApp: {},
};

function persistCurrentConfig(): void {
  scheduleConfigSave({
    configVersion: CURRENT_CONFIG_VERSION,
    theme: currentThemeConfig,
    privacy: currentPrivacyConfig,
    launchAtStartup,
    onboardingCompleted,
    ...(currentBridgeToken ? { bridgeToken: currentBridgeToken } : {}),
  });
}

function setLaunchAtStartup(enabled: boolean): void {
  launchAtStartup = enabled;
  if (app.isPackaged && process.platform === "win32") {
    try {
      app.setLoginItemSettings({
        openAtLogin: enabled,
        path: app.getPath("exe"),
      });
    } catch {
      // Ignore login item errors in restricted environments
    }
  }
  updateTrayMenu();
  persistCurrentConfig();
}

function broadcastToOtherWindows(
  senderWebContentsId: number | null,
  channel: string,
  payload: unknown,
): void {
  const targets = [islandWindow, studioWindow];
  for (const win of targets) {
    if (!win || win.isDestroyed()) continue;
    if (
      senderWebContentsId !== null &&
      win.webContents.id === senderWebContentsId
    ) {
      continue;
    }
    win.webContents.send(channel, payload);
  }
}

function resolveAssetPath(filename: string): string {
  return path.join(app.getAppPath(), "assets", filename);
}

function positionIslandTopCenter(win: BrowserWindow): void {
  const cursorPoint = screen.getCursorScreenPoint();
  const activeDisplay =
    screen.getDisplayNearestPoint(cursorPoint) ?? screen.getPrimaryDisplay();
  const { workArea } = activeDisplay;
  const x = Math.round(workArea.x + (workArea.width - ISLAND_WIDTH) / 2);
  const y = Math.round(workArea.y + TOP_OFFSET_PX);
  win.setPosition(x, y);
}

function applyIgnoreMouseEvents(ignore: boolean): void {
  if (!islandWindow || islandWindow.isDestroyed()) return;
  if (ignore === lastIgnoreMouse) return;

  lastIgnoreMouse = ignore;
  if (ignore) {
    islandWindow.setIgnoreMouseEvents(true, { forward: true });
  } else {
    islandWindow.setIgnoreMouseEvents(false);
  }
}

function isTrustedRendererUrl(rawUrl: string): boolean {
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    return rawUrl.startsWith(devServerUrl);
  }
  return rawUrl.startsWith("file://") && rawUrl.includes("index.html");
}

function assertTrustedIpcSender(
  event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent,
): boolean {
  const senderId = event.sender.id;
  const knownWindow =
    (islandWindow && !islandWindow.isDestroyed() && islandWindow.webContents.id === senderId) ||
    (studioWindow && !studioWindow.isDestroyed() && studioWindow.webContents.id === senderId);
  if (!knownWindow) return false;
  const frameUrl = event.senderFrame?.url ?? "";
  return isTrustedRendererUrl(frameUrl);
}

function hardenWebContents(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event, targetUrl) => {
    if (!isTrustedRendererUrl(targetUrl)) {
      event.preventDefault();
    }
  });
}

function loadRendererRoute(win: BrowserWindow, hashRoute?: string): void {
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    const targetUrl = hashRoute ? `${devServerUrl}#${hashRoute}` : devServerUrl;
    void win.loadURL(targetUrl);
  } else {
    void win.loadFile(path.join(__dirname, "../dist/index.html"), {
      hash: hashRoute,
    });
  }
}

/**
 * Lazy-creates the Aura Studio window on demand from the System Tray and
 * destroys it immediately on close so no second renderer process remains in memory.
 */
function openAuraStudioWindow(): void {
  if (studioWindow && !studioWindow.isDestroyed()) {
    if (studioWindow.isMinimized()) {
      studioWindow.restore();
    }
    studioWindow.show();
    studioWindow.focus();
    return;
  }

  const icon = nativeImage.createFromPath(resolveAssetPath("icon.png"));

  const win = new BrowserWindow({
    width: 820,
    height: 600,
    minWidth: 680,
    minHeight: 480,
    title: "Aura Studio",
    backgroundColor: "#080F19",
    autoHideMenuBar: true,
    show: false,
    icon: icon.isEmpty() ? undefined : icon,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: true,
      v8CacheOptions: "none",
      devTools: !app.isPackaged,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
    },
  });

  hardenWebContents(win);
  studioWindow = win;

  win.once("ready-to-show", () => {
    if (!win.isDestroyed()) {
      win.show();
      win.focus();
    }
  });

  // Destroy immediately on close so zero background renderer process lingers
  win.on("close", (event) => {
    event.preventDefault();
    if (!win.isDestroyed()) {
      win.destroy();
    }
  });

  win.on("closed", () => {
    studioWindow = null;
  });

  loadRendererRoute(win, "/studio");
}

function openNotificationCenterWindow(): void {
  const alreadyOpen = Boolean(studioWindow && !studioWindow.isDestroyed());
  openAuraStudioWindow();
  if (studioWindow && !studioWindow.isDestroyed()) {
    if (alreadyOpen) {
      studioWindow.webContents.send("aura:open-notification-center");
    } else {
      studioWindow.webContents.once("did-finish-load", () => {
        if (studioWindow && !studioWindow.isDestroyed()) {
          studioWindow.webContents.send("aura:open-notification-center");
        }
      });
    }
  }
}

function updateTrayMenu(): void {
  if (!tray) return;

  const contextMenu = Menu.buildFromTemplate([
    {
      label: "Pusat Notifikasi",
      click: () => {
        openNotificationCenterWindow();
      },
    },
    {
      label: "Buka Aura Studio",
      click: () => {
        if (presentationMode) {
          setPresentationMode(false);
        } else if (islandWindow && !islandWindow.isDestroyed()) {
          positionIslandTopCenter(islandWindow);
          islandWindow.showInactive();
          islandWindow.setAlwaysOnTop(true, "screen-saver");
        }
        islandWindow?.webContents.send("aura:open-studio");
        openAuraStudioWindow();
      },
    },
    {
      label: "Presentation Mode",
      type: "checkbox",
      checked: presentationMode,
      click: (menuItem) => {
        setPresentationMode(menuItem.checked);
      },
    },
    {
      label: "Jalankan saat Windows Mulai",
      type: "checkbox",
      checked: launchAtStartup,
      click: (menuItem) => {
        setLaunchAtStartup(menuItem.checked);
      },
    },
    {
      label: "Cek Pembaruan",
      click: () => {
        if (presentationMode) {
          setPresentationMode(false);
        } else if (islandWindow && !islandWindow.isDestroyed()) {
          positionIslandTopCenter(islandWindow);
          islandWindow.showInactive();
          islandWindow.setAlwaysOnTop(true, "screen-saver");
        }
        checkForUpdatesManual(() => islandWindow);
      },
    },
    { type: "separator" },
    {
      label: "Keluar",
      click: () => {
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
}

function setPresentationMode(enabled: boolean): void {
  presentationMode = enabled;
  updateTrayMenu();

  currentPrivacyConfig = {
    ...currentPrivacyConfig,
    mode: enabled
      ? "presentation"
      : currentPrivacyConfig.mode === "presentation"
        ? currentPrivacyConfig.previousNonPresentationMode
        : currentPrivacyConfig.mode,
  };

  if (islandWindow && !islandWindow.isDestroyed()) {
    if (enabled) {
      applyIgnoreMouseEvents(true);
      islandWindow.hide();
    } else {
      positionIslandTopCenter(islandWindow);
      islandWindow.showInactive();
      islandWindow.setAlwaysOnTop(true, "screen-saver");
      applyIgnoreMouseEvents(true);
    }
    islandWindow.webContents.send("aura:presentation-mode", enabled);
  }

  broadcastToOtherWindows(null, "aura:privacy-synced", currentPrivacyConfig);
  persistCurrentConfig();
}

function createIslandWindow(): BrowserWindow {
  const icon = nativeImage.createFromPath(resolveAssetPath("icon.png"));

  const win = new BrowserWindow({
    width: ISLAND_WIDTH,
    height: ISLAND_HEIGHT,
    title: "",
    type: "toolbar",
    frame: false,
    thickFrame: false,
    roundedCorners: false,
    autoHideMenuBar: true,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    backgroundColor: "#00000000",
    show: false,
    icon: icon.isEmpty() ? undefined : icon,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: true,
      v8CacheOptions: "none",
      devTools: !app.isPackaged,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
    },
  });

  hardenWebContents(win);
  positionIslandTopCenter(win);
  win.setAlwaysOnTop(true, "screen-saver");
  win.setIgnoreMouseEvents(true, { forward: true });
  lastIgnoreMouse = true;

  let hasPresentedFirstFrame = false;
  win.once("ready-to-show", () => {
    hasPresentedFirstFrame = true;
    win.setTitle("");
    if (!presentationMode) {
      positionIslandTopCenter(win);
      win.showInactive();
      win.setAlwaysOnTop(true, "screen-saver");
    }
  });

  win.webContents.once("did-finish-load", () => {
    if (!hasPresentedFirstFrame && !win.isDestroyed() && !presentationMode) {
      positionIslandTopCenter(win);
      win.showInactive();
      win.setAlwaysOnTop(true, "screen-saver");
    }
  });

  win.on("closed", () => {
    islandWindow = null;
  });

  loadRendererRoute(win);

  return win;
}

function createTray(): void {
  const iconPath = resolveAssetPath(
    process.platform === "win32" ? "icon.ico" : "32x32.png",
  );
  let trayIcon = nativeImage.createFromPath(iconPath);
  if (trayIcon.isEmpty()) {
    trayIcon = nativeImage.createFromPath(resolveAssetPath("icon.png"));
  }

  tray = new Tray(trayIcon);
  tray.setToolTip("Aura V3");
  updateTrayMenu();

  tray.on("click", () => {
    if (!presentationMode && islandWindow && !islandWindow.isDestroyed()) {
      positionIslandTopCenter(islandWindow);
      islandWindow.showInactive();
      islandWindow.setAlwaysOnTop(true, "screen-saver");
    }
  });
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!presentationMode && islandWindow && !islandWindow.isDestroyed()) {
      positionIslandTopCenter(islandWindow);
      islandWindow.showInactive();
      islandWindow.setAlwaysOnTop(true, "screen-saver");
    }
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);

    const loaded = await loadAuraConfig();
    currentThemeConfig = loaded.theme;
    currentPrivacyConfig = loaded.privacy;
    currentBridgeToken = loaded.bridgeToken;
    launchAtStartup = Boolean(loaded.launchAtStartup);
    onboardingCompleted = Boolean(loaded.onboardingCompleted);
    presentationMode = loaded.privacy.mode === "presentation";

    ipcMain.on("aura:ignore-mouse", (event, ignore: boolean) => {
      if (!assertTrustedIpcSender(event)) return;
      if (presentationMode) {
        applyIgnoreMouseEvents(true);
        return;
      }
      applyIgnoreMouseEvents(Boolean(ignore));
    });

    ipcMain.on("aura:set-presentation-mode", (event, enabled: boolean) => {
      if (!assertTrustedIpcSender(event)) return;
      setPresentationMode(Boolean(enabled));
    });

    ipcMain.handle(
      "aura:get-initial-config",
      (event): InitialConfigPayload => {
        if (!assertTrustedIpcSender(event)) {
          return {
            theme: currentThemeConfig,
            privacy: currentPrivacyConfig,
          };
        }
        return {
          theme: currentThemeConfig,
          privacy: currentPrivacyConfig,
        };
      },
    );

    ipcMain.handle(
      "aura:sync-theme",
      (event, themePayload: AuraTheme): void => {
        if (!assertTrustedIpcSender(event)) return;
        if (!themePayload || typeof themePayload !== "object") return;
        currentThemeConfig = themePayload;
        persistCurrentConfig();
        broadcastToOtherWindows(
          event.sender.id,
          "aura:theme-synced",
          currentThemeConfig,
        );
      },
    );

    ipcMain.handle(
      "aura:sync-privacy",
      (event, privacyPayload: PrivacySyncPayload): void => {
        if (!assertTrustedIpcSender(event)) return;
        if (!privacyPayload || typeof privacyPayload !== "object") return;
        currentPrivacyConfig = privacyPayload;
        persistCurrentConfig();

        const wantsPresentation = privacyPayload.mode === "presentation";
        if (wantsPresentation !== presentationMode) {
          presentationMode = wantsPresentation;
          updateTrayMenu();

          if (islandWindow && !islandWindow.isDestroyed()) {
            if (wantsPresentation) {
              applyIgnoreMouseEvents(true);
              islandWindow.hide();
            } else {
              positionIslandTopCenter(islandWindow);
              islandWindow.showInactive();
              islandWindow.setAlwaysOnTop(true, "screen-saver");
              applyIgnoreMouseEvents(true);
            }
            islandWindow.webContents.send(
              "aura:presentation-mode",
              wantsPresentation,
            );
          }
        }

        broadcastToOtherWindows(
          event.sender.id,
          "aura:privacy-synced",
          currentPrivacyConfig,
        );
      },
    );

    ipcMain.on("aura:trigger-burst", (event) => {
      broadcastToOtherWindows(event.sender.id, "aura:trigger-burst", null);
    });

    ipcMain.on("aura:preview-style", (event, payload: unknown) => {
      if (presentationMode) return;
      if (islandWindow && !islandWindow.isDestroyed()) {
        positionIslandTopCenter(islandWindow);
        islandWindow.showInactive();
        islandWindow.setAlwaysOnTop(true, "screen-saver");
      }
      broadcastToOtherWindows(event.sender.id, "aura:preview-style", payload);
    });

    ipcMain.handle("aura:get-connector-status", () =>
      getWindowsConnectorStatus(),
    );
    ipcMain.handle("aura:request-win-access", () =>
      requestWindowsNotificationAccess(),
    );
    ipcMain.handle("aura:reconcile-win-notifications", () =>
      reconcileWindowsNotifications(),
    );

    ipcMain.on("aura:open-notification-center", () => {
      openNotificationCenterWindow();
    });

    ipcMain.handle("aura:get-notification-history", () => {
      return memoryNotificationHistory;
    });

    ipcMain.on(
      "aura:sync-notification-history",
      (event, snapshot: NotificationHistorySnapshot) => {
        if (!snapshot || !Array.isArray(snapshot.notifications)) return;
        memoryNotificationHistory = {
          notifications: snapshot.notifications.slice(0, 50),
          mutedUntilByApp: snapshot.mutedUntilByApp ?? {},
        };
        broadcastToOtherWindows(
          event.sender.id,
          "aura:notification-history-synced",
          memoryNotificationHistory,
        );
      },
    );

    ipcMain.on(
      "aura:notification-center-action",
      (_event, action: NotificationCenterAction) => {
        if (islandWindow && !islandWindow.isDestroyed()) {
          islandWindow.webContents.send(
            "aura:notification-center-action",
            action,
          );
        }
      },
    );

    ipcMain.on("aura:media-control", (_event, payload: MediaControlPayload) => {
      sendWindowsMediaControl(payload);
    });

    ipcMain.handle("aura:get-connectivity-snapshot", () =>
      buildConnectivitySnapshot(),
    );

    ipcMain.handle(
      "aura:connector-control",
      (_event, action: "connect" | "disconnect" | "reconnect") => {
        if (action === "disconnect") {
          stopWindowsConnector();
        } else if (action === "reconnect") {
          reconnectWindowsConnector();
        } else if (action === "connect") {
          reconnectWindowsConnector();
        }
        const snap = buildConnectivitySnapshot();
        broadcastToOtherWindows(null, "aura:connectivity-updated", snap);
        return snap;
      },
    );

    ipcMain.handle(
      "aura:bridge-control",
      (_event, action: "connect" | "disconnect") => {
        if (action === "disconnect") {
          stopAuraConnect();
        } else {
          startAuraConnect(
            () => islandWindow,
            () => currentBridgeToken,
            getPrivacyContext,
          );
        }
        const snap = buildConnectivitySnapshot();
        broadcastToOtherWindows(null, "aura:connectivity-updated", snap);
        return snap;
      },
    );

    const getPrivacyContext = () => ({
      privacy: currentPrivacyConfig,
      isScreenLocked,
      windowsFocusState: getWindowsConnectorStatus().focusState,
    });

    islandWindow = createIslandWindow();
    createTray();

    if (app.isPackaged && !onboardingCompleted) {
      onboardingCompleted = true;
      persistCurrentConfig();
      setTimeout(() => {
        openAuraStudioWindow();
      }, 900);
    }
    startAuraConnect(
      () => islandWindow,
      () => currentBridgeToken,
      getPrivacyContext,
    );
    systemEventEngine.register(
      createBatteryProvider((onAc) => {
        if (isScreenLocked || presentationMode) return;
        if (islandWindow && !islandWindow.isDestroyed()) {
          islandWindow.webContents.send("aura:power-state", { onAc });
        }
      }),
    );
    systemEventEngine.register(createPowerSleepResumeProvider());
    systemEventEngine.register(
      createScreenLockProvider((locked) => {
        isScreenLocked = locked;
        if (locked) {
          if (islandWindow && !islandWindow.isDestroyed()) {
            applyIgnoreMouseEvents(true);
            islandWindow.hide();
            islandWindow.webContents.send("aura:presentation-mode", true);
          }
        } else {
          if (islandWindow && !islandWindow.isDestroyed() && !presentationMode) {
            positionIslandTopCenter(islandWindow);
            islandWindow.showInactive();
            islandWindow.setAlwaysOnTop(true, "screen-saver");
            applyIgnoreMouseEvents(true);
            islandWindow.webContents.send("aura:presentation-mode", false);
          }
          void reconcileWindowsNotifications();
        }
      }),
    );
    systemEventEngine.register(createDisplayProvider());
    systemEventEngine.register(createDownloadsProvider());
    systemEventEngine.start((evt) => {
      lastSystemEventAt = new Date().toISOString();
      if (isScreenLocked || presentationMode) return;
      if (islandWindow && !islandWindow.isDestroyed()) {
        islandWindow.webContents.send("aura:system-state", evt);
      }
    });

    startWindowsConnector({
      getIslandWindow: () => islandWindow,
      getPrivacyContext,
      onStatusChange: (status) => {
        broadcastToOtherWindows(null, "aura:connector-status", status);
      },
      onNotificationRemoved: (id) => {
        if (islandWindow && !islandWindow.isDestroyed()) {
          islandWindow.webContents.send("aura:notification-removed", { id });
        }
      },
      onSystemEvent: (evt) => {
        systemEventEngine.emitExternalEvent(evt);
      },
      onProvidersAvailability: (items) => {
        for (const item of items) {
          systemEventEngine.updateExternalAvailability(item);
        }
      },
    });
    initAutoUpdater(() => islandWindow);

    screen.on("display-metrics-changed", () => {
      if (islandWindow && !islandWindow.isDestroyed()) {
        positionIslandTopCenter(islandWindow);
      }
    });
  });

  let isFlushingBeforeQuit = false;
  app.on("will-quit", (event) => {
    disposeAutoUpdater();
    systemEventEngine.stop();
    stopWindowsConnector();
    stopAuraConnect();
    if (!isFlushingBeforeQuit) {
      event.preventDefault();
      isFlushingBeforeQuit = true;
      void flushPendingConfigSave().finally(() => {
        app.quit();
      });
    }
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}
