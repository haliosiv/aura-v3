import { create } from "zustand";
import {
  sendMediaControl,
  type IncomingMediaPayload,
  type IncomingSystemStatePayload,
} from "../lib/aura";
import {
  insertBoundedNotification,
  NotificationDeduplicator,
  resolveAppVisualIdentity,
  validateAndNormalizeNotification,
} from "../lib/notifications";
import {
  DEFAULT_ROUTING_POLICY,
  resolveNotificationRoute,
  type RoutingPolicy,
} from "../lib/notificationRouter";
import type {
  IncomingNotificationInput,
  UniversalNotification,
} from "../types/aura";
import { usePrivacyStore } from "./usePrivacyStore";
import { triggerGlowBurst } from "./useThemeStore";

export type AuraDisplayMode =
  | "idle"
  | "message"
  | "media"
  | "system"
  | "stack";

export type MessageSourceApp = string;

export type MessagePreviewLevel = 1 | 2 | 3;

export type SystemStateKind =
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

export type AuraMessageItem = UniversalNotification;

export interface MediaTrack {
  id: string;
  title: string;
  artist: string;
  durationSec: number;
  dominantColor: string;
  secondaryColor: string;
}

export interface MediaState extends MediaTrack {
  trackIndex: number;
  isPlaying: boolean;
  elapsedSec: number;
  expanded: boolean;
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

export interface SystemState {
  kind: SystemStateKind;
  title: string;
  subtitle: string;
  percent: number;
  indeterminate?: boolean;
  muted?: boolean;
}

export const SAMPLE_TRACKS: MediaTrack[] = [
  {
    id: "track-1",
    title: "Midnight Resonance",
    artist: "Klangwerk & Solis",
    durationSec: 214,
    dominantColor: "#38BDF8",
    secondaryColor: "#818CF8",
  },
  {
    id: "track-2",
    title: "Amber Horizon",
    artist: "Nadia Vale",
    durationSec: 188,
    dominantColor: "#F59E0B",
    secondaryColor: "#FB7185",
  },
  {
    id: "track-3",
    title: "Emerald Rain",
    artist: "Lumen Drift",
    durationSec: 242,
    dominantColor: "#10B981",
    secondaryColor: "#06B6D4",
  },
];

export const MAX_NOTIFICATION_HISTORY = 25;

const notificationDeduplicator = new NotificationDeduplicator({
  idTtlMs: 60_000,
  fingerprintTtlMs: 5_000,
  maxEntries: 100,
});

let autoDismissTimer: number | undefined;
let notificationCounter = 10;

function clearManagedTimer(): void {
  if (autoDismissTimer !== undefined) {
    window.clearTimeout(autoDismissTimer);
    autoDismissTimer = undefined;
  }
}

export function getAppAccent(appName: string) {
  return resolveAppVisualIdentity(appName);
}

interface AuraStoreState {
  activeMode: AuraDisplayMode;
  liquidPulseId: number;
  returnModeAfterDismiss: "media" | null;
  lastMessageAt: number;
  lastTransitionAt: number;
  routingPolicy: RoutingPolicy;
  presentationMode: boolean;
  studioNotice: boolean;

  activeMessage: AuraMessageItem | null;
  messageLevel: MessagePreviewLevel;
  mutedUntilByApp: Record<string, number>;

  notifications: AuraMessageItem[];
  stackExpanded: boolean;
  stackHoverPaused: boolean;
  autoDismissPendingMs: number | null;

  media: MediaState;
  systemState: SystemState;
  batteryPercent: number;

  setPresentationMode: (enabled: boolean) => void;
  setStudioNotice: (visible: boolean) => void;
  setActiveMode: (mode: AuraDisplayMode) => void;
  setRoutingPolicy: (patch: Partial<RoutingPolicy>) => void;
  returnToIdle: () => void;

  routeIncomingNotification: (
    rawInput: IncomingNotificationInput | UniversalNotification,
    level?: MessagePreviewLevel,
  ) => boolean;
  pushMessage: (
    app: string,
    level?: MessagePreviewLevel,
  ) => void;
  previewStyleNotification: (presetName: string, animationLabel: string) => void;
  setMessageLevel: (level: MessagePreviewLevel) => void;
  advanceMessageLevel: () => void;
  muteMessageApp: (app: string) => void;
  unmuteMessageApp: (app: string) => void;
  openConversation: () => void;
  dismissMessage: () => void;

  showMedia: (expanded?: boolean) => void;
  receiveBridgeMedia: (payload: IncomingMediaPayload) => void;
  toggleMediaPlay: () => void;
  toggleMediaExpanded: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  tickMediaProgress: () => void;
  seekMedia: (percent: number) => void;

  showSystemState: (
    kind: SystemStateKind,
    percent?: number,
    customTitle?: string,
    customSubtitle?: string,
    options?: {
      indeterminate?: boolean;
      muted?: boolean;
      autoDismissMs?: number;
    },
  ) => void;
  receiveBridgeSystemState: (payload: IncomingSystemStatePayload) => void;
  updateBatteryStatus: (
    percent: number,
    chargingChanged?: boolean,
    isCharging?: boolean,
  ) => void;
  setDownloadProgress: (percent: number) => void;

  showStack: (expanded?: boolean) => void;
  toggleStackExpanded: () => void;
  pushStackNotification: (app?: string) => void;
  dismissStackItem: (id: string) => void;
  removeNotificationById: (id: string) => void;
  clearStack: () => void;
  setStackHoverPaused: (paused: boolean) => void;
  setMessageHoverPaused: (paused: boolean) => void;

  scheduleAutoDismiss: (delayMs: number) => void;
  cleanupTimers: () => void;
}

function buildTrackMediaState(
  trackIndex: number,
  isPlaying: boolean,
  expanded: boolean,
): MediaState {
  const safeIndex =
    ((trackIndex % SAMPLE_TRACKS.length) + SAMPLE_TRACKS.length) %
    SAMPLE_TRACKS.length;
  const track = SAMPLE_TRACKS[safeIndex];
  return {
    ...track,
    trackIndex: safeIndex,
    isPlaying,
    elapsedSec: 36,
    expanded,
  };
}

export const useAuraStore = create<AuraStoreState>((set, get) => ({
  activeMode: "idle",
  liquidPulseId: 0,
  returnModeAfterDismiss: null,
  lastMessageAt: 0,
  lastTransitionAt: 0,
  routingPolicy: DEFAULT_ROUTING_POLICY,
  presentationMode: false,
  studioNotice: false,

  activeMessage: null,
  messageLevel: 1,
  mutedUntilByApp: {},

  notifications: [],
  stackExpanded: false,
  stackHoverPaused: false,
  autoDismissPendingMs: null,

  media: buildTrackMediaState(0, true, false),
  systemState: {
    kind: "charging",
    title: "Mengisi Daya",
    subtitle: "Fast Charge • AC Terhubung",
    percent: 84,
  },
  batteryPercent: 84,

  setPresentationMode: (enabled) => {
    if (enabled) {
      clearManagedTimer();
    }
    set({
      presentationMode: enabled,
      stackHoverPaused: false,
    });
  },

  setStudioNotice: (visible) => set({ studioNotice: visible }),

  setActiveMode: (mode) => {
    clearManagedTimer();
    set({
      activeMode: mode,
      returnModeAfterDismiss: null,
      autoDismissPendingMs: null,
      stackHoverPaused: false,
    });
  },

  setRoutingPolicy: (patch) =>
    set((state) => ({
      routingPolicy: {
        ...state.routingPolicy,
        ...patch,
        autoDismissByCategory: {
          ...state.routingPolicy.autoDismissByCategory,
          ...patch.autoDismissByCategory,
        },
        priorityMultiplier: {
          ...state.routingPolicy.priorityMultiplier,
          ...patch.priorityMultiplier,
        },
      },
    })),

  returnToIdle: () => {
    clearManagedTimer();
    const restoreMode = get().returnModeAfterDismiss;
    set({
      activeMode: restoreMode === "media" ? "media" : "idle",
      returnModeAfterDismiss: null,
      stackExpanded: false,
      stackHoverPaused: false,
      autoDismissPendingMs: null,
    });
  },

  routeIncomingNotification: (rawInput, level = 1) => {
    const validated = validateAndNormalizeNotification(rawInput, {
      defaultSource: "internal",
    });
    if (!validated.ok) {
      return false;
    }

    const notification = validated.notification;
    const privacy = usePrivacyStore.getState();

    if (
      privacy.isAppExcluded(notification.app) ||
      (notification.aumid && privacy.isAppExcluded(notification.aumid))
    ) {
      return false;
    }
    if (privacy.mode === "presentation" || get().presentationMode) {
      return false;
    }

    const mutedUntil = get().mutedUntilByApp[notification.app.toLowerCase()];
    if (mutedUntil && mutedUntil > Date.now()) {
      return false;
    }

    if (notificationDeduplicator.isDuplicate(notification)) {
      return false;
    }

    const now = Date.now();
    const state = get();
    const decision = resolveNotificationRoute(
      notification,
      {
        activeMode: state.activeMode,
        mediaExpanded: state.media.expanded,
        activeMessage: state.activeMessage,
        notifications: state.notifications,
        lastMessageAt: state.lastMessageAt,
        lastTransitionAt: state.lastTransitionAt,
        returnModeAfterDismiss: state.returnModeAfterDismiss,
      },
      {
        level,
        now,
        policy: state.routingPolicy,
      },
    );

    if (decision.deferredToQueue) {
      set({
        notifications: decision.nextNotifications,
        returnModeAfterDismiss: decision.returnModeAfterDismiss,
      });
      return true;
    }

    if (decision.targetArchetype === "system" && notification.progress) {
      const maxVal =
        notification.progress.max && notification.progress.max > 0
          ? notification.progress.max
          : 100;
      const pct = Math.max(
        0,
        Math.min(100, Math.round((notification.progress.value / maxVal) * 100)),
      );
      set((prev) => ({
        activeMode: "system",
        liquidPulseId: decision.shouldPulseAnimation
          ? prev.liquidPulseId + 1
          : prev.liquidPulseId,
        lastMessageAt: now,
        lastTransitionAt: decision.shouldPulseAnimation
          ? now
          : prev.lastTransitionAt,
        returnModeAfterDismiss: decision.returnModeAfterDismiss,
        notifications: decision.nextNotifications,
        systemState: {
          kind: "download",
          title: notification.title,
          subtitle:
            notification.progress?.status ??
            (notification.body || notification.app),
          percent: pct,
        },
      }));
      if (decision.shouldTriggerGlowBurst) {
        triggerGlowBurst();
      }
      if (decision.autoDismissMs !== null) {
        get().scheduleAutoDismiss(decision.autoDismissMs);
      }
      return true;
    }

    if (decision.targetArchetype === "stack") {
      set((prev) => ({
        activeMode: "stack",
        liquidPulseId: decision.shouldPulseAnimation
          ? prev.liquidPulseId + 1
          : prev.liquidPulseId,
        activeMessage: notification,
        lastMessageAt: now,
        lastTransitionAt: decision.shouldPulseAnimation
          ? now
          : prev.lastTransitionAt,
        returnModeAfterDismiss: decision.returnModeAfterDismiss,
        stackExpanded: false,
        notifications: decision.nextNotifications,
      }));
      if (decision.shouldTriggerGlowBurst) {
        triggerGlowBurst();
      }
      if (!get().stackHoverPaused && decision.autoDismissMs !== null) {
        get().scheduleAutoDismiss(decision.autoDismissMs);
      }
      return true;
    }

    set((prev) => ({
      activeMode: "message",
      liquidPulseId: decision.shouldPulseAnimation
        ? prev.liquidPulseId + 1
        : prev.liquidPulseId,
      activeMessage: notification,
      messageLevel: level,
      lastMessageAt: now,
      lastTransitionAt: decision.shouldPulseAnimation
        ? now
        : prev.lastTransitionAt,
      returnModeAfterDismiss: decision.returnModeAfterDismiss,
      notifications: decision.nextNotifications,
    }));

    if (decision.shouldTriggerGlowBurst) {
      triggerGlowBurst();
    }

    if (decision.autoDismissMs !== null) {
      get().scheduleAutoDismiss(decision.autoDismissMs);
    } else {
      clearManagedTimer();
      set({ autoDismissPendingMs: null });
    }
    return true;
  },

  pushMessage: (app, level = 1) => {
    if (!import.meta.env.DEV) return;
    notificationCounter += 1;
    get().routeIncomingNotification(
      {
        id: `sim-${Date.now()}-${notificationCounter}`,
        app,
        sender: app,
        title: `Simulasi Dev: ${app}`,
        body: `Notifikasi simulasi development untuk ${app}.`,
        source: "dev-simulator",
      },
      level,
    );
  },

  previewStyleNotification: (presetName, animationLabel) => {
    if (get().presentationMode) return;
    clearManagedTimer();
    notificationCounter += 1;
    const previewRes = validateAndNormalizeNotification(
      {
        id: `style-preview-${notificationCounter}`,
        app: "Aura Studio",
        sender: presetName,
        title: "Aura Studio • Live Preview",
        subject: "Aura Studio • Live Preview",
        preview: `Mode animasi ${animationLabel} aktif — transisi liquid Dynamic Island dari tepi atas.`,
        body: `Mode animasi ${animationLabel} aktif pada preset ${presetName}. Perubahan warna, blur, dan glow langsung tersinkronisasi.`,
        timestamp: "Live",
        category: "system",
        source: "internal",
      },
      { defaultSource: "internal" },
    );

    if (!previewRes.ok) return;

    const item: UniversalNotification = {
      ...previewRes.notification,
      isStylePreview: true,
    };

    set((prev) => ({
      activeMode: "message",
      liquidPulseId: prev.liquidPulseId + 1,
      activeMessage: item,
      messageLevel: 2,
      returnModeAfterDismiss: null,
    }));

    triggerGlowBurst();
    get().scheduleAutoDismiss(3400);
  },

  setMessageLevel: (level) => {
    set({ messageLevel: level });
    if (level === 3) {
      clearManagedTimer();
      set({ autoDismissPendingMs: null });
    } else {
      get().scheduleAutoDismiss(9000);
    }
  },

  advanceMessageLevel: () => {
    const current = get().messageLevel;
    const next: MessagePreviewLevel = current === 1 ? 2 : 3;
    get().setMessageLevel(next);
  },

  muteMessageApp: (app) => {
    const oneHourMs = 60 * 60 * 1000;
    const key = app.trim().toLowerCase();
    clearManagedTimer();
    set((state) => ({
      mutedUntilByApp: {
        ...state.mutedUntilByApp,
        [key]: Date.now() + oneHourMs,
      },
      notifications: state.notifications.filter(
        (n) => n.app.toLowerCase() !== key,
      ),
      activeMode: "system",
      returnModeAfterDismiss: null,
      systemState: {
        kind: "success",
        title: `${app} Disenyapkan`,
        subtitle: "Notifikasi dijeda selama 1 jam",
        percent: 100,
      },
      autoDismissPendingMs: null,
    }));
    triggerGlowBurst();
    get().scheduleAutoDismiss(2600);
  },

  unmuteMessageApp: (app) => {
    const key = app.trim().toLowerCase();
    set((state) => {
      const next = { ...state.mutedUntilByApp };
      delete next[key];
      return { mutedUntilByApp: next };
    });
  },

  openConversation: () => {
    const msg = get().activeMessage;
    clearManagedTimer();
    set({
      activeMode: "system",
      returnModeAfterDismiss: null,
      systemState: {
        kind: "success",
        title: msg ? `Membuka ${msg.app}` : "Membuka Percakapan",
        subtitle: msg ? `Percakapan dengan ${msg.sender}` : "Dialihkan ke aplikasi",
        percent: 100,
      },
      autoDismissPendingMs: null,
    });
    triggerGlowBurst();
    get().scheduleAutoDismiss(2400);
  },

  dismissMessage: () => {
    get().returnToIdle();
  },

  showMedia: (expanded = false) => {
    clearManagedTimer();
    set((state) => ({
      activeMode: "media",
      returnModeAfterDismiss: null,
      media: {
        ...state.media,
        expanded,
      },
      autoDismissPendingMs: null,
    }));
  },

  receiveBridgeMedia: (payload) => {
    const privacy = usePrivacyStore.getState();
    if (privacy.mode === "presentation" || get().presentationMode) return;

    if (payload.connected === false) {
      set((state) => ({
        activeMode:
          state.activeMode === "media" && state.media.isNativeSession
            ? "idle"
            : state.activeMode,
        media: {
          ...state.media,
          connected: false,
          isPlaying: false,
          sessionsCount: payload.sessionsCount ?? 0,
        },
      }));
      return;
    }

    clearManagedTimer();
    set((state) => {
      const durationSec = payload.durationSec ?? state.media.durationSec;
      const elapsedSec =
        typeof payload.elapsedSec === "number"
          ? Math.max(0, payload.elapsedSec)
          : typeof payload.progress === "number"
            ? Math.round(
                (Math.max(0, Math.min(100, payload.progress)) / 100) *
                  durationSec,
              )
            : state.media.elapsedSec;

      return {
        activeMode: "media",
        returnModeAfterDismiss: null,
        media: {
          ...state.media,
          title: payload.title,
          artist: payload.artist ?? state.media.artist,
          isPlaying: payload.playing ?? true,
          durationSec,
          elapsedSec,
          dominantColor: payload.dominantColor ?? state.media.dominantColor,
          secondaryColor: payload.secondaryColor ?? state.media.secondaryColor,
          isNativeSession: payload.isNativeSession ?? state.media.isNativeSession,
          connected: payload.connected ?? true,
          sourceApp: payload.sourceApp ?? state.media.sourceApp,
          artworkUrl: payload.artworkUrl,
          sessionsCount: payload.sessionsCount ?? state.media.sessionsCount,
          canPlayPause: payload.canPlayPause ?? state.media.canPlayPause,
          canNext: payload.canNext ?? state.media.canNext,
          canPrevious: payload.canPrevious ?? state.media.canPrevious,
          canSeek: payload.canSeek ?? state.media.canSeek,
        },
        autoDismissPendingMs: null,
      };
    });
  },

  toggleMediaPlay: () => {
    const current = get().media;
    if (current.isNativeSession) {
      if (current.canPlayPause === false) return;
      sendMediaControl({ command: "play_pause" });
      return;
    }
    if (!import.meta.env.DEV) return;
    set((state) => ({
      media: {
        ...state.media,
        isPlaying: !state.media.isPlaying,
      },
    }));
  },

  toggleMediaExpanded: () =>
    set((state) => ({
      media: {
        ...state.media,
        expanded: !state.media.expanded,
      },
    })),

  nextTrack: () => {
    const current = get().media;
    if (current.isNativeSession) {
      if (current.canNext === false) return;
      sendMediaControl({ command: "next" });
      triggerGlowBurst();
      return;
    }
    if (!import.meta.env.DEV) return;
    set((state) => ({
      media: buildTrackMediaState(
        state.media.trackIndex + 1,
        true,
        state.media.expanded,
      ),
    }));
    triggerGlowBurst();
  },

  prevTrack: () => {
    const current = get().media;
    if (current.isNativeSession) {
      if (current.canPrevious === false) return;
      sendMediaControl({ command: "previous" });
      triggerGlowBurst();
      return;
    }
    if (!import.meta.env.DEV) return;
    set((state) => ({
      media: buildTrackMediaState(
        state.media.trackIndex - 1,
        true,
        state.media.expanded,
      ),
    }));
    triggerGlowBurst();
  },

  tickMediaProgress: () =>
    set((state) => {
      if (
        state.activeMode !== "media" ||
        !state.media.isPlaying ||
        state.presentationMode
      ) {
        return state;
      }
      if (!state.media.isNativeSession && !import.meta.env.DEV) {
        return state;
      }
      const nextElapsed = state.media.elapsedSec + 1;
      if (state.media.isNativeSession) {
        const clamped =
          state.media.durationSec > 0
            ? Math.min(state.media.durationSec, nextElapsed)
            : nextElapsed;
        return {
          media: {
            ...state.media,
            elapsedSec: clamped,
          },
        };
      }
      if (nextElapsed >= state.media.durationSec) {
        return {
          media: buildTrackMediaState(
            state.media.trackIndex + 1,
            true,
            state.media.expanded,
          ),
        };
      }
      return {
        media: {
          ...state.media,
          elapsedSec: nextElapsed,
        },
      };
    }),

  seekMedia: (percent) => {
    const current = get().media;
    const clamped = Math.max(0, Math.min(100, percent));
    if (current.isNativeSession) {
      if (current.canSeek === false || current.durationSec <= 0) return;
      const targetSec = Math.round((clamped / 100) * current.durationSec);
      sendMediaControl({ command: "seek", positionSec: targetSec });
      return;
    }
    if (!import.meta.env.DEV) return;
    set((state) => ({
      media: {
        ...state.media,
        elapsedSec: Math.round((clamped / 100) * state.media.durationSec),
      },
    }));
  },

  showSystemState: (kind, percent, customTitle, customSubtitle, options) => {
    const privacy = usePrivacyStore.getState();
    if (privacy.mode === "presentation" || get().presentationMode) return;

    clearManagedTimer();
    const currentBattery = get().batteryPercent;
    const presets: Record<SystemStateKind, SystemState> = {
      charging: {
        kind: "charging",
        title: customTitle ?? "Mengisi Daya",
        subtitle: customSubtitle ?? "AC Terhubung • Status Baterai Asli",
        percent: percent ?? currentBattery,
      },
      download: {
        kind: "download",
        title: customTitle ?? "Mengunduh File",
        subtitle: customSubtitle ?? "Unduhan aktif",
        percent: percent ?? 0,
        indeterminate: options?.indeterminate ?? percent === undefined,
      },
      ai: {
        kind: "ai",
        title: customTitle ?? "Aura AI Berpikir",
        subtitle: customSubtitle ?? "Menganalisis konteks layar...",
        percent: 100,
      },
      success: {
        kind: "success",
        title: customTitle ?? "Tersinkronisasi",
        subtitle: customSubtitle ?? "Konfigurasi Aura V3 diperbarui",
        percent: 100,
      },
      audio: {
        kind: "audio",
        title: customTitle ?? (options?.muted ? "Audio Dibisukan" : "Volume"),
        subtitle: customSubtitle ?? "Output Audio Windows",
        percent: percent ?? 0,
        muted: options?.muted,
      },
      bluetooth: {
        kind: "bluetooth",
        title: customTitle ?? "Bluetooth",
        subtitle: customSubtitle ?? "Perangkat Bluetooth",
        percent: 100,
      },
      network: {
        kind: "network",
        title: customTitle ?? "Jaringan",
        subtitle: customSubtitle ?? "Status koneksi Windows",
        percent: 100,
      },
      usb: {
        kind: "usb",
        title: customTitle ?? "Perangkat USB",
        subtitle: customSubtitle ?? "Perubahan perangkat terdeteksi",
        percent: 100,
      },
      display: {
        kind: "display",
        title: customTitle ?? "Layar Diperbarui",
        subtitle: customSubtitle ?? "Konfigurasi tampilan Windows",
        percent: 100,
      },
      power: {
        kind: "power",
        title: customTitle ?? "Status Daya",
        subtitle: customSubtitle ?? "Transisi daya sistem",
        percent: 100,
      },
    };

    set({
      activeMode: "system",
      systemState: presets[kind],
      autoDismissPendingMs: null,
    });

    const transientKinds = new Set<SystemStateKind>([
      "success",
      "audio",
      "bluetooth",
      "network",
      "usb",
      "display",
      "power",
    ]);
    if (options?.autoDismissMs) {
      if (kind === "success") triggerGlowBurst();
      get().scheduleAutoDismiss(options.autoDismissMs);
    } else if (transientKinds.has(kind)) {
      if (kind === "success") triggerGlowBurst();
      get().scheduleAutoDismiss(kind === "audio" ? 2200 : 3200);
    }
  },

  receiveBridgeSystemState: (payload) => {
    get().showSystemState(
      payload.kind,
      payload.percent,
      payload.title,
      payload.subtitle,
      {
        indeterminate: payload.indeterminate,
        muted: payload.muted,
        autoDismissMs: payload.autoDismissMs,
      },
    );
  },

  updateBatteryStatus: (percent, chargingChanged = false, isCharging) => {
    const safePercent = Math.max(0, Math.min(100, Math.round(percent)));
    set({ batteryPercent: safePercent });

    const state = get();
    if (state.activeMode === "system" && state.systemState.kind === "charging") {
      set({
        systemState: {
          ...state.systemState,
          percent: safePercent,
        },
      });
    }

    if (chargingChanged) {
      if (isCharging) {
        get().showSystemState(
          "charging",
          safePercent,
          "Mengisi Daya",
          "AC Terhubung • Baterai Real-Time",
        );
        get().scheduleAutoDismiss(5000);
      } else if (
        state.activeMode === "system" &&
        state.systemState.kind === "charging"
      ) {
        get().returnToIdle();
      }
    }
  },

  setDownloadProgress: (percent) =>
    set((state) => ({
      systemState: {
        ...state.systemState,
        kind: "download",
        percent: Math.max(0, Math.min(100, percent)),
      },
    })),

  showStack: (expanded = false) => {
    clearManagedTimer();
    set({
      activeMode: "stack",
      stackExpanded: expanded,
      stackHoverPaused: false,
    });
    get().scheduleAutoDismiss(
      get().notifications.length > 0 ? 10000 : 5000,
    );
  },

  toggleStackExpanded: () => {
    set((state) => ({
      stackExpanded: !state.stackExpanded,
    }));
  },

  pushStackNotification: (app) => {
    if (!import.meta.env.DEV) return;
    const apps = ["WhatsApp", "Gmail", "Telegram", "Discord"];
    const chosen = app ?? apps[notificationCounter % apps.length];
    if (usePrivacyStore.getState().isAppExcluded(chosen)) return;

    notificationCounter += 1;
    const res = validateAndNormalizeNotification(
      {
        id: `stack-${Date.now()}-${notificationCounter}`,
        app: chosen,
        sender: chosen,
        title: `Simulasi Stack: ${chosen}`,
        body: `Notifikasi simulasi development dari ${chosen}`,
        source: "dev-simulator",
      },
      { defaultSource: "dev-simulator" },
    );
    if (!res.ok) return;

    set((state) => ({
      activeMode: "stack",
      notifications: insertBoundedNotification(
        state.notifications,
        res.notification,
        MAX_NOTIFICATION_HISTORY,
      ),
    }));
    triggerGlowBurst();
    if (!get().stackHoverPaused) {
      get().scheduleAutoDismiss(10000);
    }
  },

  dismissStackItem: (id) => {
    const restoreMode = get().returnModeAfterDismiss;
    set((state) => {
      const remaining = state.notifications.filter((item) => item.id !== id);
      if (remaining.length === 0) {
        clearManagedTimer();
      }
      return {
        notifications: remaining,
        activeMode:
          remaining.length === 0
            ? restoreMode === "media"
              ? "media"
              : "idle"
            : state.activeMode,
        returnModeAfterDismiss:
          remaining.length === 0 ? null : state.returnModeAfterDismiss,
        stackExpanded: remaining.length === 0 ? false : state.stackExpanded,
        stackHoverPaused: remaining.length === 0 ? false : state.stackHoverPaused,
      };
    });
  },

  removeNotificationById: (id) => {
    const restoreMode = get().returnModeAfterDismiss;
    set((state) => {
      const remaining = state.notifications.filter((item) => item.id !== id);
      const isActiveRemoved = state.activeMessage?.id === id;
      const shouldCloseMessage =
        state.activeMode === "message" && isActiveRemoved;
      const shouldCloseStack =
        state.activeMode === "stack" && remaining.length === 0;

      if (shouldCloseMessage || shouldCloseStack) {
        clearManagedTimer();
      }

      const nextActiveMode =
        shouldCloseMessage || shouldCloseStack
          ? restoreMode === "media"
            ? "media"
            : "idle"
          : state.activeMode;

      return {
        notifications: remaining,
        activeMessage: isActiveRemoved ? null : state.activeMessage,
        activeMode: nextActiveMode,
        returnModeAfterDismiss:
          shouldCloseMessage || shouldCloseStack
            ? null
            : state.returnModeAfterDismiss,
        stackExpanded: shouldCloseStack ? false : state.stackExpanded,
        stackHoverPaused: shouldCloseStack ? false : state.stackHoverPaused,
        autoDismissPendingMs:
          shouldCloseMessage || shouldCloseStack
            ? null
            : state.autoDismissPendingMs,
      };
    });
  },

  clearStack: () => {
    clearManagedTimer();
    const restoreMode = get().returnModeAfterDismiss;
    set({
      notifications: [],
      activeMode: restoreMode === "media" ? "media" : "idle",
      returnModeAfterDismiss: null,
      stackExpanded: false,
      stackHoverPaused: false,
      autoDismissPendingMs: null,
    });
  },

  setStackHoverPaused: (paused) => {
    if (paused) {
      clearManagedTimer();
      set({ stackHoverPaused: true });
    } else {
      set({ stackHoverPaused: false });
      if (get().activeMode === "stack" && get().notifications.length > 0) {
        get().scheduleAutoDismiss(6500);
      }
    }
  },

  setMessageHoverPaused: (paused) => {
    if (paused) {
      clearManagedTimer();
    } else if (get().activeMode === "message" && get().messageLevel < 3) {
      get().scheduleAutoDismiss(5000);
    }
  },

  scheduleAutoDismiss: (delayMs) => {
    clearManagedTimer();
    set({ autoDismissPendingMs: delayMs });
    autoDismissTimer = window.setTimeout(() => {
      autoDismissTimer = undefined;
      const state = get();
      if (state.activeMode === "stack" && state.stackHoverPaused) {
        return;
      }
      if (state.activeMode === "message" && state.messageLevel === 3) {
        return;
      }
      const nextMode =
        state.returnModeAfterDismiss === "media" ? "media" : "idle";
      set({
        activeMode: nextMode,
        returnModeAfterDismiss: null,
        stackExpanded: false,
        stackHoverPaused: false,
        autoDismissPendingMs: null,
      });
    }, delayMs);
  },

  cleanupTimers: () => {
    clearManagedTimer();
    notificationDeduplicator.clear();
  },
}));
