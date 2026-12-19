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
  DEFAULT_PERSISTED_CONFIG,
  flushPendingConfigSave,
  loadAuraConfig,
  scheduleConfigSave,
} from "./config";
import { startAuraConnect, stopAuraConnect } from "./connect";
import {
  checkForUpdatesManual,
  disposeAutoUpdater,
  initAutoUpdater,
} from "./updater";
import type {
  AuraTheme,
  InitialConfigPayload,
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
const TOP_OFFSET_PX = 12;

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

function persistCurrentConfig(): void {
  scheduleConfigSave({
    theme: currentThemeConfig,
    privacy: currentPrivacyConfig,
    ...(currentBridgeToken ? { bridgeToken: currentBridgeToken } : {}),
  });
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
  const { workArea } = screen.getPrimaryDisplay();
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
    },
  });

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

function updateTrayMenu(): void {
  if (!tray) return;

  const contextMenu = Menu.buildFromTemplate([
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
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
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
    },
  });

  positionIslandTopCenter(win);
  win.setAlwaysOnTop(true, "screen-saver");
  win.setIgnoreMouseEvents(true, { forward: true });
  lastIgnoreMouse = true;

  win.once("ready-to-show", () => {
    if (!presentationMode) {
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
    presentationMode = loaded.privacy.mode === "presentation";

    ipcMain.on("aura:ignore-mouse", (_event, ignore: boolean) => {
      if (presentationMode) {
        applyIgnoreMouseEvents(true);
        return;
      }
      applyIgnoreMouseEvents(Boolean(ignore));
    });

    ipcMain.on("aura:set-presentation-mode", (_event, enabled: boolean) => {
      setPresentationMode(Boolean(enabled));
    });

    ipcMain.handle(
      "aura:get-initial-config",
      (): InitialConfigPayload => ({
        theme: currentThemeConfig,
        privacy: currentPrivacyConfig,
      }),
    );

    ipcMain.handle(
      "aura:sync-theme",
      (event, themePayload: AuraTheme): void => {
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

    islandWindow = createIslandWindow();
    createTray();
    startAuraConnect(
      () => islandWindow,
      () => currentBridgeToken,
    );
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
