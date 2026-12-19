import type {
  AuraTheme,
  InitialConfigPayload,
  PrivacySyncPayload,
} from "../types/aura";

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

declare global {
  interface Window {
    auraAPI?: AuraAPI;
  }
}

const activeHoverZones = new Set<string>();

export function setZoneHovered(zoneId: string, hovered: boolean): void {
  if (hovered) {
    activeHoverZones.add(zoneId);
  } else {
    activeHoverZones.delete(zoneId);
  }
  window.auraAPI?.setIgnoreMouseEvents(activeHoverZones.size === 0);
}

export function resetHoverZones(): void {
  activeHoverZones.clear();
  window.auraAPI?.setIgnoreMouseEvents(true);
}

export function setIgnoreMouseEvents(ignore: boolean): void {
  if (ignore) {
    resetHoverZones();
  } else {
    window.auraAPI?.setIgnoreMouseEvents(false);
  }
}

export function syncPresentationModeToMain(enabled: boolean): void {
  window.auraAPI?.setPresentationMode(enabled);
}

export async function getInitialConfig(): Promise<InitialConfigPayload | null> {
  if (!window.auraAPI?.getInitialConfig) return null;
  try {
    return await window.auraAPI.getInitialConfig();
  } catch {
    return null;
  }
}

export function syncThemeToMain(themePayload: AuraTheme): void {
  if (!window.auraAPI?.syncTheme) return;
  void window.auraAPI.syncTheme(themePayload).catch(() => {});
}

export function syncPrivacyToMain(privacyPayload: PrivacySyncPayload): void {
  if (!window.auraAPI?.syncPrivacy) return;
  void window.auraAPI.syncPrivacy(privacyPayload).catch(() => {});
}

export function triggerIslandBurst(): void {
  window.auraAPI?.triggerBurst();
}

export function triggerIslandStylePreview(payload: StylePreviewPayload): void {
  window.auraAPI?.previewStyle(payload);
}

export interface AuraEventHandlers {
  onOpenStudio?: () => void;
  onPresentationMode?: (enabled: boolean) => void;
  onThemeSynced?: (theme: AuraTheme) => void;
  onPrivacySynced?: (privacy: PrivacySyncPayload) => void;
  onBurstTriggered?: () => void;
  onStylePreview?: (payload: StylePreviewPayload) => void;
  onNotification?: (payload: IncomingNotificationPayload) => void;
  onMediaUpdate?: (payload: IncomingMediaPayload) => void;
  onSystemState?: (payload: IncomingSystemStatePayload) => void;
  onPowerState?: (payload: IncomingPowerStatePayload) => void;
}

export function subscribeAuraEvents(handlers: AuraEventHandlers): () => void {
  const api = window.auraAPI;
  if (!api) {
    return () => {};
  }

  const unsubscribers: Array<() => void> = [];

  if (handlers.onOpenStudio) {
    unsubscribers.push(api.onOpenStudio(handlers.onOpenStudio));
  }
  if (handlers.onPresentationMode) {
    unsubscribers.push(api.onPresentationMode(handlers.onPresentationMode));
  }
  if (handlers.onThemeSynced) {
    unsubscribers.push(api.onThemeSynced(handlers.onThemeSynced));
  }
  if (handlers.onPrivacySynced) {
    unsubscribers.push(api.onPrivacySynced(handlers.onPrivacySynced));
  }
  if (handlers.onBurstTriggered) {
    unsubscribers.push(api.onBurstTriggered(handlers.onBurstTriggered));
  }
  if (handlers.onStylePreview) {
    unsubscribers.push(api.onStylePreview(handlers.onStylePreview));
  }
  if (handlers.onNotification) {
    unsubscribers.push(api.onNotification(handlers.onNotification));
  }
  if (handlers.onMediaUpdate) {
    unsubscribers.push(api.onMediaUpdate(handlers.onMediaUpdate));
  }
  if (handlers.onSystemState) {
    unsubscribers.push(api.onSystemState(handlers.onSystemState));
  }
  if (handlers.onPowerState) {
    unsubscribers.push(api.onPowerState(handlers.onPowerState));
  }

  return () => {
    for (const unsub of unsubscribers) {
      unsub();
    }
  };
}
