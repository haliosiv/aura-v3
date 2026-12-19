import { create } from "zustand";
import { syncPrivacyToMain } from "../lib/aura";
import type { PrivacyShieldMode, PrivacySyncPayload } from "../types/aura";

export type { PrivacyShieldMode, PrivacySyncPayload } from "../types/aura";

interface PrivacyStoreState {
  mode: PrivacyShieldMode;
  previousNonPresentationMode: Exclude<PrivacyShieldMode, "presentation">;
  excludedApps: string[];
  setPrivacyMode: (mode: PrivacyShieldMode, syncMain?: boolean) => void;
  addExcludedApp: (appName: string) => void;
  removeExcludedApp: (appName: string) => void;
  toggleExcludedApp: (appName: string) => void;
  applyRemotePrivacy: (payload: PrivacySyncPayload) => void;
  isAppExcluded: (appName: string) => boolean;
}

export const usePrivacyStore = create<PrivacyStoreState>((set, get) => ({
  mode: "full",
  previousNonPresentationMode: "full",
  excludedApps: [],

  setPrivacyMode: (mode, syncMain = true) => {
    const current = get().mode;
    const prevNonPres =
      current !== "presentation" ? current : get().previousNonPresentationMode;
    const nextNonPres = mode !== "presentation" ? mode : prevNonPres;

    const nextPayload: PrivacySyncPayload = {
      mode,
      previousNonPresentationMode: nextNonPres,
      excludedApps: get().excludedApps,
    };

    set(nextPayload);

    if (syncMain) {
      syncPrivacyToMain(nextPayload);
    }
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
    });
  },

  isAppExcluded: (appName) => {
    const target = appName.trim().toLowerCase();
    return get().excludedApps.some((item) => item.toLowerCase() === target);
  },
}));
