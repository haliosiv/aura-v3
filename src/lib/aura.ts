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
} from "../types/aura";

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

export async function getWindowsConnectorStatus(): Promise<WindowsConnectorStatus | null> {
  if (!window.auraAPI?.getConnectorStatus) return null;
  try {
    return await window.auraAPI.getConnectorStatus();
  } catch {
    return null;
  }
}

export async function requestWindowsNotificationAccess(): Promise<boolean> {
  if (!window.auraAPI?.requestWindowsNotificationAccess) return false;
  try {
    return await window.auraAPI.requestWindowsNotificationAccess();
  } catch {
    return false;
  }
}

export async function reconcileWindowsNotifications(): Promise<boolean> {
  if (!window.auraAPI?.reconcileWindowsNotifications) return false;
  try {
    return await window.auraAPI.reconcileWindowsNotifications();
  } catch {
    return false;
  }
}

export function openNotificationCenter(): void {
  window.auraAPI?.openNotificationCenter?.();
}

export function sendMediaControl(payload: MediaControlPayload): void {
  window.auraAPI?.sendMediaControl?.(payload);
}

export async function getConnectivitySnapshot(): Promise<ConnectivitySnapshot | null> {
  if (!window.auraAPI?.getConnectivitySnapshot) return null;
  try {
    return await window.auraAPI.getConnectivitySnapshot();
  } catch {
    return null;
  }
}

export async function controlWindowsConnector(
  action: "connect" | "disconnect" | "reconnect",
): Promise<ConnectivitySnapshot | null> {
  if (!window.auraAPI?.controlWindowsConnector) return null;
  try {
    return await window.auraAPI.controlWindowsConnector(action);
  } catch {
    return null;
  }
}

export async function controlLocalBridge(
  action: "connect" | "disconnect",
): Promise<ConnectivitySnapshot | null> {
  if (!window.auraAPI?.controlLocalBridge) return null;
  try {
    return await window.auraAPI.controlLocalBridge(action);
  } catch {
    return null;
  }
}

export async function getNotificationHistory(): Promise<NotificationHistorySnapshot | null> {
  if (!window.auraAPI?.getNotificationHistory) return null;
  try {
    return await window.auraAPI.getNotificationHistory();
  } catch {
    return null;
  }
}

export function syncNotificationHistoryToMain(
  snapshot: NotificationHistorySnapshot,
): void {
  window.auraAPI?.syncNotificationHistory?.(snapshot);
}

export function dispatchNotificationCenterAction(
  action: NotificationCenterAction,
): void {
  window.auraAPI?.dispatchNotificationCenterAction?.(action);
}

export interface AuraEventHandlers {
  onOpenStudio?: () => void;
  onOpenNotificationCenter?: () => void;
  onConnectivityUpdated?: (snapshot: ConnectivitySnapshot) => void;
  onNotificationHistorySynced?: (
    snapshot: NotificationHistorySnapshot,
  ) => void;
  onNotificationCenterAction?: (action: NotificationCenterAction) => void;
  onPresentationMode?: (enabled: boolean) => void;
  onThemeSynced?: (theme: AuraTheme) => void;
  onPrivacySynced?: (privacy: PrivacySyncPayload) => void;
  onBurstTriggered?: () => void;
  onStylePreview?: (payload: StylePreviewPayload) => void;
  onNotification?: (payload: IncomingNotificationPayload) => void;
  onNotificationRemoved?: (payload: { id: string }) => void;
  onConnectorStatus?: (status: WindowsConnectorStatus) => void;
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
  if (handlers.onOpenNotificationCenter && api.onOpenNotificationCenter) {
    unsubscribers.push(
      api.onOpenNotificationCenter(handlers.onOpenNotificationCenter),
    );
  }
  if (handlers.onConnectivityUpdated && api.onConnectivityUpdated) {
    unsubscribers.push(
      api.onConnectivityUpdated(handlers.onConnectivityUpdated),
    );
  }
  if (
    handlers.onNotificationHistorySynced &&
    api.onNotificationHistorySynced
  ) {
    unsubscribers.push(
      api.onNotificationHistorySynced(handlers.onNotificationHistorySynced),
    );
  }
  if (
    handlers.onNotificationCenterAction &&
    api.onNotificationCenterAction
  ) {
    unsubscribers.push(
      api.onNotificationCenterAction(handlers.onNotificationCenterAction),
    );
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
  if (handlers.onNotificationRemoved) {
    unsubscribers.push(api.onNotificationRemoved(handlers.onNotificationRemoved));
  }
  if (handlers.onConnectorStatus) {
    unsubscribers.push(api.onConnectorStatus(handlers.onConnectorStatus));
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
