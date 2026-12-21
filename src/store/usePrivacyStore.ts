import { create } from "zustand";
import { syncPrivacyToMain } from "../lib/aura";
import type { PrivacyShieldMode, PrivacySyncPayload } from "../types/aura";

export type { PrivacyShieldMode, PrivacySyncPayload } from "../types/aura";

interface PrivacyStoreState {
  mode: PrivacyShieldMode;
  previousNonPresentationMode: Exclude<PrivacyShieldMode, "presentation">;
  excludedApps: string[];
  appModeOverrides: Record<string, Exclude<PrivacyShieldMode, "presentation">>;
  respectWindowsFocus: boolean;
  setPrivacyMode: (mode: PrivacyShieldMode, syncMain?: boolean) => void;
  setAppPrivacyOverride: (
    appIdentityKey: string,
    mode: Exclude<PrivacyShieldMode, "presentation"> | null,
  ) => void;
  setRespectWindowsFocus: (enabled: boolean) => void;
  addExcludedApp: (appName: string) => void;
  removeExcludedApp: (appName: string) => void;
  toggleExcludedApp: (appName: string) => void;
  applyRemotePrivacy: (payload: PrivacySyncPayload) => void;
  isAppExcluded: (appName: string) => boolean;
  getEffectiveModeForApp: (
    appIdentityKeys: Array<string | undefined>,
  ) => PrivacyShieldMode;
}

export const usePrivacyStore = create<PrivacyStoreState>((set, get) => ({
  mode: "full",
  previousNonPresentationMode: "full",
  excludedApps: [],
  appModeOverrides: {},
  respectWindowsFocus: true,

  setPrivacyMode: (mode, syncMain = true) => {
    const current = get().mode;
    const prevNonPres =
      current !== "presentation" ? current : get().previousNonPresentationMode;
    const nextNonPres = mode !== "presentation" ? mode : prevNonPres;

    const nextPayload: PrivacySyncPayload = {
      mode,
      previousNonPresentationMode: nextNonPres,
      excludedApps: get().excludedApps,
      appModeOverrides: get().appModeOverrides,
      respectWindowsFocus: get().respectWindowsFocus,
    };

    set(nextPayload);

    if (syncMain) {
      syncPrivacyToMain(nextPayload);
    }
  },

  setAppPrivacyOverride: (appIdentityKey, mode) => {
    const normalized = appIdentityKey.trim().toLowerCase();
    if (!normalized) return;

    const current = get();
    const nextOverrides = { ...current.appModeOverrides };
    if (mode === null) {
      delete nextOverrides[normalized];
    } else {
      nextOverrides[normalized] = mode;
    }

    set({ appModeOverrides: nextOverrides });
    syncPrivacyToMain({
      mode: current.mode,
      previousNonPresentationMode: current.previousNonPresentationMode,
      excludedApps: current.excludedApps,
      appModeOverrides: nextOverrides,
      respectWindowsFocus: current.respectWindowsFocus,
    });
  },

  setRespectWindowsFocus: (enabled) => {
    const current = get();
    set({ respectWindowsFocus: enabled });
    syncPrivacyToMain({
      mode: current.mode,
      previousNonPresentationMode: current.previousNonPresentationMode,
      excludedApps: current.excludedApps,
      appModeOverrides: current.appModeOverrides,
      respectWindowsFocus: enabled,
    });
  },

  addExcludedApp: (appName) => {
    const normalized = appName.trim();
    if (!normalized) return;

    const current = get();
    if (
      current.excludedApps.some(
        (item) => item.toLowerCase() === normalized.toLowerCase(),
      )
    ) {
      return;
    }

    const nextApps = [...current.excludedApps, normalized];
    set({ excludedApps: nextApps });
    syncPrivacyToMain({
      mode: current.mode,
      previousNonPresentationMode: current.previousNonPresentationMode,
      excludedApps: nextApps,
      appModeOverrides: current.appModeOverrides,
      respectWindowsFocus: current.respectWindowsFocus,
    });
  },

  removeExcludedApp: (appName) => {
    const normalized = appName.trim().toLowerCase();
    const current = get();
    const nextApps = current.excludedApps.filter(
      (item) => item.toLowerCase() !== normalized,
    );
    set({ excludedApps: nextApps });
    syncPrivacyToMain({
      mode: current.mode,
      previousNonPresentationMode: current.previousNonPresentationMode,
      excludedApps: nextApps,
      appModeOverrides: current.appModeOverrides,
      respectWindowsFocus: current.respectWindowsFocus,
    });
  },

  toggleExcludedApp: (appName) => {
    const normalized = appName.trim();
    if (!normalized) return;

    const exists = get().excludedApps.some(
      (item) => item.toLowerCase() === normalized.toLowerCase(),
    );
    if (exists) {
      get().removeExcludedApp(normalized);
    } else {
      get().addExcludedApp(normalized);
    }
  },

  applyRemotePrivacy: (payload) => {
    set({
      mode: payload.mode,
      previousNonPresentationMode: payload.previousNonPresentationMode,
      excludedApps: payload.excludedApps,
      appModeOverrides: payload.appModeOverrides ?? {},
      respectWindowsFocus: payload.respectWindowsFocus ?? true,
    });
  },

  isAppExcluded: (appName) => {
    const target = appName.trim().toLowerCase();
    return get().excludedApps.some((item) => item.toLowerCase() === target);
  },

  getEffectiveModeForApp: (appIdentityKeys) => {
    const current = get();
    if (current.mode === "presentation") return "presentation";
    for (const rawKey of appIdentityKeys) {
      if (!rawKey) continue;
      const override = current.appModeOverrides[rawKey.trim().toLowerCase()];
      if (override) return override;
    }
    return current.mode;
  },
}));
