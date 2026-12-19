import { contextBridge, ipcRenderer } from "electron";
import type {
  AuraTheme,
  InitialConfigPayload,
  PrivacySyncPayload,
} from "../src/types/aura";

export interface IncomingNotificationPayload {
  app: "WhatsApp" | "Gmail" | "Telegram" | "Discord";
  sender: string;
  subject?: string;
  preview?: string;
  body: string;
  timestamp?: string;
}

export interface IncomingMediaPayload {
  title: string;
  artist?: string;
  playing?: boolean;
  progress?: number;
  durationSec?: number;
  dominantColor?: string;
  secondaryColor?: string;
}

export interface IncomingSystemStatePayload {
  kind: "charging" | "download" | "ai" | "success";
  title?: string;
  subtitle?: string;
  percent?: number;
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
  onOpenStudio: (callback: () => void) => () => void;
  onPresentationMode: (callback: (enabled: boolean) => void) => () => void;
  onThemeSynced: (callback: (theme: AuraTheme) => void) => () => void;
  onPrivacySynced: (callback: (privacy: PrivacySyncPayload) => void) => () => void;
  onBurstTriggered: (callback: () => void) => () => void;
  onStylePreview: (callback: (payload: StylePreviewPayload) => void) => () => void;
  onNotification: (
    callback: (payload: IncomingNotificationPayload) => void,
  ) => () => void;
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
  onOpenStudio: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on("aura:open-studio", listener);
    return () => {
      ipcRenderer.removeListener("aura:open-studio", listener);
    };
  },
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
  onMediaUpdate: (callback) =>
    subscribeChannel<IncomingMediaPayload>("aura:media-update", callback),
  onSystemState: (callback) =>
    subscribeChannel<IncomingSystemStatePayload>("aura:system-state", callback),
  onPowerState: (callback) =>
    subscribeChannel<IncomingPowerStatePayload>("aura:power-state", callback),
};

contextBridge.exposeInMainWorld("auraAPI", auraAPI);
