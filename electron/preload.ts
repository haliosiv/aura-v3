import { contextBridge, ipcRenderer } from "electron";
import type {
  AuraTheme,
  ConnectivitySnapshot,
  InitialConfigPayload,
  MediaControlPayload,
  NotificationCenterAction,
  NotificationHistorySnapshot,
  PrivacySyncPayload,
  UniversalNotification,
  WindowsConnectorStatus,
} from "../src/types/aura";

export type IncomingNotificationPayload = UniversalNotification;

export interface IncomingMediaPayload {
  title: string;
  artist?: string;
  playing?: boolean;
  progress?: number;
  elapsedSec?: number;
  durationSec?: number;
  dominantColor?: string;
  secondaryColor?: string;
  isNativeSession?: boolean;
  connected?: boolean;
  sourceApp?: string;
  artworkUrl?: string;
  sessionsCount?: number;
  canPlayPause?: boolean;
  canNext?: boolean;
  canPrevious?: boolean;
  canSeek?: boolean;
}

export interface IncomingSystemStatePayload {
  kind:
    | "charging"
    | "download"
    | "ai"
    | "success"
    | "audio"
    | "bluetooth"
    | "network"
    | "usb"
    | "display"
    | "power";
  title?: string;
  subtitle?: string;
  percent?: number;
  indeterminate?: boolean;
  muted?: boolean;
  autoDismissMs?: number;
}

export interface IncomingPowerStatePayload {
  onAc: boolean;
}

export interface StylePreviewPayload {
  presetName: string;
  animationLabel: string;
}

export interface AuraAPI {
  setIgnoreMouseEvents: (ignore: boolean) => void;
  setPresentationMode: (enabled: boolean) => void;
  getInitialConfig: () => Promise<InitialConfigPayload>;
  syncTheme: (themePayload: AuraTheme) => Promise<void>;
  syncPrivacy: (privacyPayload: PrivacySyncPayload) => Promise<void>;
  triggerBurst: () => void;
  previewStyle: (payload: StylePreviewPayload) => void;
  getConnectorStatus: () => Promise<WindowsConnectorStatus>;
  requestWindowsNotificationAccess: () => Promise<boolean>;
  reconcileWindowsNotifications: () => Promise<boolean>;
  openNotificationCenter: () => void;
  sendMediaControl: (payload: MediaControlPayload) => void;
  getConnectivitySnapshot: () => Promise<ConnectivitySnapshot>;
  controlWindowsConnector: (
    action: "connect" | "disconnect" | "reconnect",
  ) => Promise<ConnectivitySnapshot>;
  controlLocalBridge: (
    action: "connect" | "disconnect",
  ) => Promise<ConnectivitySnapshot>;
  onConnectivityUpdated: (
    callback: (snapshot: ConnectivitySnapshot) => void,
  ) => () => void;
  getNotificationHistory: () => Promise<NotificationHistorySnapshot>;
  syncNotificationHistory: (snapshot: NotificationHistorySnapshot) => void;
  dispatchNotificationCenterAction: (action: NotificationCenterAction) => void;
  onOpenStudio: (callback: () => void) => () => void;
  onOpenNotificationCenter: (callback: () => void) => () => void;
  onNotificationHistorySynced: (
    callback: (snapshot: NotificationHistorySnapshot) => void,
  ) => () => void;
  onNotificationCenterAction: (
    callback: (action: NotificationCenterAction) => void,
  ) => () => void;
  onPresentationMode: (callback: (enabled: boolean) => void) => () => void;
  onThemeSynced: (callback: (theme: AuraTheme) => void) => () => void;
  onPrivacySynced: (callback: (privacy: PrivacySyncPayload) => void) => () => void;
  onBurstTriggered: (callback: () => void) => () => void;
  onStylePreview: (callback: (payload: StylePreviewPayload) => void) => () => void;
  onNotification: (
    callback: (payload: IncomingNotificationPayload) => void,
  ) => () => void;
  onNotificationRemoved: (callback: (payload: { id: string }) => void) => () => void;
  onConnectorStatus: (callback: (status: WindowsConnectorStatus) => void) => () => void;
  onMediaUpdate: (
    callback: (payload: IncomingMediaPayload) => void,
  ) => () => void;
  onSystemState: (
    callback: (payload: IncomingSystemStatePayload) => void,
  ) => () => void;
  onPowerState: (
    callback: (payload: IncomingPowerStatePayload) => void,
  ) => () => void;
}

function subscribeChannel<T>(
  channel: string,
  callback: (payload: T) => void,
): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T) =>
    callback(payload);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const auraAPI: AuraAPI = {
  setIgnoreMouseEvents: (ignore: boolean) => {
    ipcRenderer.send("aura:ignore-mouse", ignore);
  },
  setPresentationMode: (enabled: boolean) => {
    ipcRenderer.send("aura:set-presentation-mode", enabled);
  },
  getInitialConfig: () => ipcRenderer.invoke("aura:get-initial-config"),
  syncTheme: (themePayload: AuraTheme) =>
    ipcRenderer.invoke("aura:sync-theme", themePayload),
  syncPrivacy: (privacyPayload: PrivacySyncPayload) =>
    ipcRenderer.invoke("aura:sync-privacy", privacyPayload),
  triggerBurst: () => {
    ipcRenderer.send("aura:trigger-burst");
  },
  previewStyle: (payload: StylePreviewPayload) => {
    ipcRenderer.send("aura:preview-style", payload);
  },
  getConnectorStatus: () => ipcRenderer.invoke("aura:get-connector-status"),
  requestWindowsNotificationAccess: () =>
    ipcRenderer.invoke("aura:request-win-access"),
  reconcileWindowsNotifications: () =>
    ipcRenderer.invoke("aura:reconcile-win-notifications"),
  openNotificationCenter: () => {
    ipcRenderer.send("aura:open-notification-center");
  },
  sendMediaControl: (payload) => {
    ipcRenderer.send("aura:media-control", payload);
  },
  getConnectivitySnapshot: () =>
    ipcRenderer.invoke("aura:get-connectivity-snapshot"),
  controlWindowsConnector: (action) =>
    ipcRenderer.invoke("aura:connector-control", action),
  controlLocalBridge: (action) =>
    ipcRenderer.invoke("aura:bridge-control", action),
  onConnectivityUpdated: (callback) =>
    subscribeChannel<ConnectivitySnapshot>(
      "aura:connectivity-updated",
      callback,
    ),
  getNotificationHistory: () =>
    ipcRenderer.invoke("aura:get-notification-history"),
  syncNotificationHistory: (snapshot) => {
    ipcRenderer.send("aura:sync-notification-history", snapshot);
  },
  dispatchNotificationCenterAction: (action) => {
    ipcRenderer.send("aura:notification-center-action", action);
  },
  onOpenStudio: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on("aura:open-studio", listener);
    return () => {
      ipcRenderer.removeListener("aura:open-studio", listener);
    };
  },
  onOpenNotificationCenter: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on("aura:open-notification-center", listener);
    return () => {
      ipcRenderer.removeListener("aura:open-notification-center", listener);
    };
  },
  onNotificationHistorySynced: (callback) =>
    subscribeChannel<NotificationHistorySnapshot>(
      "aura:notification-history-synced",
      callback,
    ),
  onNotificationCenterAction: (callback) =>
    subscribeChannel<NotificationCenterAction>(
      "aura:notification-center-action",
      callback,
    ),
  onPresentationMode: (callback) =>
    subscribeChannel<boolean>("aura:presentation-mode", callback),
  onThemeSynced: (callback) =>
    subscribeChannel<AuraTheme>("aura:theme-synced", callback),
  onPrivacySynced: (callback) =>
    subscribeChannel<PrivacySyncPayload>("aura:privacy-synced", callback),
  onBurstTriggered: (callback) => {
    const listener = () => callback();
    ipcRenderer.on("aura:trigger-burst", listener);
    return () => {
      ipcRenderer.removeListener("aura:trigger-burst", listener);
    };
  },
  onStylePreview: (callback) =>
    subscribeChannel<StylePreviewPayload>("aura:preview-style", callback),
  onNotification: (callback) =>
    subscribeChannel<IncomingNotificationPayload>("aura:notification", callback),
  onNotificationRemoved: (callback) =>
    subscribeChannel<{ id: string }>("aura:notification-removed", callback),
  onConnectorStatus: (callback) =>
    subscribeChannel<WindowsConnectorStatus>("aura:connector-status", callback),
  onMediaUpdate: (callback) =>
    subscribeChannel<IncomingMediaPayload>("aura:media-update", callback),
  onSystemState: (callback) =>
    subscribeChannel<IncomingSystemStatePayload>("aura:system-state", callback),
  onPowerState: (callback) =>
    subscribeChannel<IncomingPowerStatePayload>("aura:power-state", callback),
};

contextBridge.exposeInMainWorld("auraAPI", auraAPI);
