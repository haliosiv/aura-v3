import { create } from "zustand";
import type {
  IncomingMediaPayload,
  IncomingSystemStatePayload,
} from "../lib/aura";
import { usePrivacyStore } from "./usePrivacyStore";
import { triggerGlowBurst } from "./useThemeStore";

export type AuraDisplayMode =
  | "idle"
  | "message"
  | "media"
  | "system"
  | "stack";

export type MessageSourceApp = "WhatsApp" | "Gmail" | "Telegram" | "Discord";

export type MessagePreviewLevel = 1 | 2 | 3;

export type SystemStateKind = "charging" | "download" | "ai" | "success";

export interface AppAccentPalette {
  color: string;
  secondary: string;
  badgeBg: string;
}

export const MESSAGE_APP_ACCENTS: Record<MessageSourceApp, AppAccentPalette> = {
  WhatsApp: {
    color: "#25D366",
    secondary: "#10B981",
    badgeBg: "rgba(37, 211, 102, 0.16)",
  },
  Gmail: {
    color: "#EA4335",
    secondary: "#F59E0B",
    badgeBg: "rgba(234, 67, 53, 0.16)",
  },
  Telegram: {
    color: "#38BDF8",
    secondary: "#0EA5E9",
    badgeBg: "rgba(56, 189, 248, 0.16)",
  },
  Discord: {
    color: "#5865F2",
    secondary: "#818CF8",
    badgeBg: "rgba(88, 101, 242, 0.18)",
  },
};

export interface AuraMessageItem {
  id: string;
  app: MessageSourceApp;
  sender: string;
  subject: string;
  preview: string;
  body: string;
  timestamp: string;
  isStylePreview?: boolean;
}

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
}

export interface SystemState {
  kind: SystemStateKind;
  title: string;
  subtitle: string;
  percent: number;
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

export const SAMPLE_MESSAGES: Record<
  MessageSourceApp,
  Omit<AuraMessageItem, "id">
> = {
  WhatsApp: {
    app: "WhatsApp",
    sender: "Raka Pratama",
    subject: "Tim Desain Aura",
    preview: "Mockup Luminous Edge Glass sudah siap di Figma untuk review.",
    body: "Mockup Luminous Edge Glass sudah siap di Figma untuk review. Cek layer glow bawah dan radius 24px sebelum kita merge ke build malam ini.",
    timestamp: "Baru saja",
  },
  Gmail: {
    app: "Gmail",
    sender: "Vercel Deployments",
    subject: "Production Build Succeeded — aura-web-v3",
    preview: "Deployment selesai dalam 42 detik tanpa warning pada edge route.",
    body: "Deployment selesai dalam 42 detik tanpa warning pada edge route. Preview URL dan laporan performa Lighthouse tersedia di dashboard.",
    timestamp: "2m lalu",
  },
  Telegram: {
    app: "Telegram",
    sender: "Nadia Putri",
    subject: "Private Chat",
    preview: "File aset ikon SVG dan shader preset sudah ku-upload ke drive.",
    body: "File aset ikon SVG dan shader preset sudah ku-upload ke drive. Kabari kalau ukuran tray 32px perlu penyesuaian kontras.",
    timestamp: "5m lalu",
  },
  Discord: {
    app: "Discord",
    sender: "kev#0420",
    subject: "#aura-dev-lounge",
    preview: "Electron transparent click-through jalan mulus 120Hz di Win11!",
    body: "Electron transparent click-through jalan mulus 120Hz di Win11! Tinggal tambahin animasi spring morphing di shell Island.",
    timestamp: "8m lalu",
  },
};

const INITIAL_NOTIFICATIONS: AuraMessageItem[] = [
  { id: "n-1", ...SAMPLE_MESSAGES.WhatsApp },
  { id: "n-2", ...SAMPLE_MESSAGES.Gmail },
  { id: "n-3", ...SAMPLE_MESSAGES.Telegram },
  { id: "n-4", ...SAMPLE_MESSAGES.Discord },
];

const BURST_GROUP_WINDOW_MS = 4500;

let autoDismissTimer: number | undefined;
let notificationCounter = 10;

function clearManagedTimer(): void {
  if (autoDismissTimer !== undefined) {
    window.clearTimeout(autoDismissTimer);
    autoDismissTimer = undefined;
  }
}

interface AuraStoreState {
  activeMode: AuraDisplayMode;
  liquidPulseId: number;
  returnModeAfterDismiss: "media" | null;
  lastMessageAt: number;
  presentationMode: boolean;
  studioNotice: boolean;

  activeMessage: AuraMessageItem | null;
  messageLevel: MessagePreviewLevel;
  mutedUntilByApp: Partial<Record<MessageSourceApp, number>>;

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
  returnToIdle: () => void;

  routeIncomingNotification: (
    item: Omit<AuraMessageItem, "id">,
    level?: MessagePreviewLevel,
  ) => void;
  pushMessage: (app: MessageSourceApp, level?: MessagePreviewLevel) => void;
  previewStyleNotification: (presetName: string, animationLabel: string) => void;
  setMessageLevel: (level: MessagePreviewLevel) => void;
  advanceMessageLevel: () => void;
  muteMessageApp: (app: MessageSourceApp) => void;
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
  ) => void;
  receiveBridgeSystemState: (payload: IncomingSystemStatePayload) => void;
  updateBatteryStatus: (percent: number, chargingChanged?: boolean, isCharging?: boolean) => void;
  setDownloadProgress: (percent: number) => void;

  showStack: (expanded?: boolean) => void;
  toggleStackExpanded: () => void;
  pushStackNotification: (app?: MessageSourceApp) => void;
  dismissStackItem: (id: string) => void;
  clearStack: () => void;
  setStackHoverPaused: (paused: boolean) => void;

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
  presentationMode: false,
  studioNotice: false,

  activeMessage: { id: "msg-init", ...SAMPLE_MESSAGES.WhatsApp },
  messageLevel: 1,
  mutedUntilByApp: {},

  notifications: INITIAL_NOTIFICATIONS,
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

  routeIncomingNotification: (rawItem, level = 1) => {
    const privacy = usePrivacyStore.getState();
    if (privacy.isAppExcluded(rawItem.app)) {
      return;
    }
    if (privacy.mode === "presentation" || get().presentationMode) {
      return;
    }

    const mutedUntil = get().mutedUntilByApp[rawItem.app];
    if (mutedUntil && mutedUntil > Date.now()) {
      return;
    }

    const now = Date.now();
    const state = get();

    notificationCounter += 1;
    const item: AuraMessageItem = {
      id: `msg-${notificationCounter}`,
      ...rawItem,
    };

    // Priority Router rule 1: Compact Live Media interrupted temporarily by incoming message
    const interruptedCompactMedia =
      state.activeMode === "media" && !state.media.expanded;
    const nextReturnMode = interruptedCompactMedia
      ? "media"
      : state.returnModeAfterDismiss;

    // Priority Router rule 2: Rapid consecutive messages burst-grouped into Aura Stack
    const isBurstWindow =
      now - state.lastMessageAt <= BURST_GROUP_WINDOW_MS &&
      (state.activeMode === "message" || state.activeMode === "stack");

    if (isBurstWindow) {
      set((prev) => ({
        activeMode: "stack",
        liquidPulseId: prev.liquidPulseId + 1,
        activeMessage: item,
        lastMessageAt: now,
        returnModeAfterDismiss: nextReturnMode,
        stackExpanded: false,
        notifications: [item, ...prev.notifications].slice(0, 12),
      }));
      triggerGlowBurst();
      if (!get().stackHoverPaused) {
        get().scheduleAutoDismiss(8500);
      }
      return;
    }

    set((prev) => ({
      activeMode: "message",
      liquidPulseId: prev.liquidPulseId + 1,
      activeMessage: item,
      messageLevel: level,
      lastMessageAt: now,
      returnModeAfterDismiss: nextReturnMode,
      notifications: [item, ...prev.notifications].slice(0, 12),
    }));

    triggerGlowBurst();

    if (level < 3) {
      get().scheduleAutoDismiss(9000);
    } else {
      clearManagedTimer();
      set({ autoDismissPendingMs: null });
    }
  },

  pushMessage: (app, level = 1) => {
    get().routeIncomingNotification(SAMPLE_MESSAGES[app], level);
  },

  previewStyleNotification: (presetName, animationLabel) => {
    if (get().presentationMode) return;
    clearManagedTimer();
    notificationCounter += 1;
    const item: AuraMessageItem = {
      id: `style-preview-${notificationCounter}`,
      app: "Telegram",
      sender: presetName,
      subject: "Aura Studio • Live Preview",
      preview: `Mode animasi ${animationLabel} aktif — transisi liquid Dynamic Island dari tepi atas.`,
      body: `Mode animasi ${animationLabel} aktif pada preset ${presetName}. Perubahan warna, blur, dan glow langsung tersinkronisasi.`,
      timestamp: "Live",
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
    clearManagedTimer();
    set((state) => ({
      mutedUntilByApp: {
        ...state.mutedUntilByApp,
        [app]: Date.now() + oneHourMs,
      },
      notifications: state.notifications.filter((n) => n.app !== app),
      activeMode: "system",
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

  openConversation: () => {
    const msg = get().activeMessage;
    clearManagedTimer();
    set({
      activeMode: "system",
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

    clearManagedTimer();
    set((state) => {
      const durationSec = payload.durationSec ?? state.media.durationSec;
      const elapsedSec =
        typeof payload.progress === "number"
          ? Math.round(
              (Math.max(0, Math.min(100, payload.progress)) / 100) * durationSec,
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
        },
        autoDismissPendingMs: null,
      };
    });
  },

  toggleMediaPlay: () =>
    set((state) => ({
      media: {
        ...state.media,
        isPlaying: !state.media.isPlaying,
      },
    })),

  toggleMediaExpanded: () =>
    set((state) => ({
      media: {
        ...state.media,
        expanded: !state.media.expanded,
      },
    })),

  nextTrack: () => {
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
      const nextElapsed = state.media.elapsedSec + 1;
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

  seekMedia: (percent) =>
    set((state) => {
      const clamped = Math.max(0, Math.min(100, percent));
      return {
        media: {
          ...state.media,
          elapsedSec: Math.round((clamped / 100) * state.media.durationSec),
        },
      };
    }),

  showSystemState: (kind, percent, customTitle, customSubtitle) => {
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
        title: customTitle ?? "Mengunduh Update",
        subtitle: customSubtitle ?? "aura-v3-win64.exe • 14.2 MB/s",
        percent: percent ?? 64,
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
    };

    set({
      activeMode: "system",
      systemState: presets[kind],
      autoDismissPendingMs: null,
    });

    if (kind === "success") {
      triggerGlowBurst();
      get().scheduleAutoDismiss(3000);
    }
  },

  receiveBridgeSystemState: (payload) => {
    get().showSystemState(
      payload.kind,
      payload.percent,
      payload.title,
      payload.subtitle,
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
    set((state) => ({
      activeMode: "stack",
      stackExpanded: expanded,
      stackHoverPaused: false,
      notifications:
        state.notifications.length > 0 ? state.notifications : INITIAL_NOTIFICATIONS,
    }));
    get().scheduleAutoDismiss(10000);
  },

  toggleStackExpanded: () => {
    set((state) => ({
      stackExpanded: !state.stackExpanded,
    }));
  },

  pushStackNotification: (app) => {
    const apps: MessageSourceApp[] = ["WhatsApp", "Gmail", "Telegram", "Discord"];
    const chosen = app ?? apps[notificationCounter % apps.length];
    if (usePrivacyStore.getState().isAppExcluded(chosen)) return;

    notificationCounter += 1;
    const item: AuraMessageItem = {
      id: `stack-${notificationCounter}`,
      ...SAMPLE_MESSAGES[chosen],
    };
    set((state) => ({
      activeMode: "stack",
      notifications: [item, ...state.notifications].slice(0, 12),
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
        returnModeAfterDismiss: remaining.length === 0 ? null : state.returnModeAfterDismiss,
        stackExpanded: remaining.length === 0 ? false : state.stackExpanded,
        stackHoverPaused: remaining.length === 0 ? false : state.stackHoverPaused,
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
      const nextMode = state.returnModeAfterDismiss === "media" ? "media" : "idle";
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
  },
}));
