import { create } from "zustand";
import { syncThemeToMain } from "../lib/aura";
import type {
  AuraTheme,
  GlowAnimationMode,
  GlowPosition,
  ThemePresetId,
} from "../types/aura";

export type {
  AuraTheme,
  GlowAnimationMode,
  GlowPosition,
  ThemePresetId,
} from "../types/aura";

export type ThemeBorder = AuraTheme["border"];
export type ThemeGlow = AuraTheme["glow"];

export interface AuraPresetDefinition {
  id: ThemePresetId;
  name: string;
  background: string;
  color: string;
  secondary: string;
}

export const AURA_PRESETS: Record<ThemePresetId, AuraPresetDefinition> = {
  aurora: {
    id: "aurora",
    name: "Aurora Glass",
    background: "#080F19",
    color: "#438DFF",
    secondary: "#8B5CF6",
  },
  ocean: {
    id: "ocean",
    name: "Deep Ocean",
    background: "#06121C",
    color: "#0EA5E9",
    secondary: "#06B6D4",
  },
  emerald: {
    id: "emerald",
    name: "Emerald Pulse",
    background: "#061612",
    color: "#10B981",
    secondary: "#34D399",
  },
  violet: {
    id: "violet",
    name: "Neon Violet",
    background: "#11091C",
    color: "#A855F7",
    secondary: "#EC4899",
  },
  frost: {
    id: "frost",
    name: "Arctic Frost",
    background: "#0A131F",
    color: "#93C5FD",
    secondary: "#E0F2FE",
  },
  solar: {
    id: "solar",
    name: "Solar Glow",
    background: "#171007",
    color: "#F59E0B",
    secondary: "#FB7185",
  },
};

export const DEFAULT_THEME: AuraTheme = {
  preset: "aurora",
  material: "luminous-glass",
  background: AURA_PRESETS.aurora.background,
  border: {
    radius: 24,
    width: 1,
    opacity: 0.15,
  },
  glow: {
    enabled: true,
    color: AURA_PRESETS.aurora.color,
    secondary: AURA_PRESETS.aurora.secondary,
    intensity: 0.65,
    spread: 16,
    position: "bottom",
    animation: "auto",
    duration: 2400,
    cursorReactive: true,
  },
};

const VALID_PRESETS = new Set<ThemePresetId>([
  "aurora",
  "ocean",
  "emerald",
  "violet",
  "frost",
  "solar",
]);
const VALID_ANIMATIONS = new Set<GlowAnimationMode>([
  "auto",
  "breathing",
  "wave",
  "orbital",
  "audio",
  "idle",
]);
const VALID_POSITIONS = new Set<GlowPosition>(["bottom", "top", "edge"]);
const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function validateAuraTheme(
  candidate: unknown,
): { ok: true; theme: AuraTheme } | { ok: false; error: string } {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    return { ok: false, error: "Root JSON harus berupa objek AuraTheme." };
  }

  const obj = candidate as Record<string, unknown>;

  if (obj.material !== "luminous-glass") {
    return { ok: false, error: '`material` harus bernilai "luminous-glass".' };
  }

  if (
    typeof obj.preset !== "string" ||
    !VALID_PRESETS.has(obj.preset as ThemePresetId)
  ) {
    return {
      ok: false,
      error:
        "`preset` harus salah satu dari: aurora, ocean, emerald, violet, frost, solar.",
    };
  }

  if (typeof obj.background !== "string" || !HEX_COLOR_RE.test(obj.background)) {
    return {
      ok: false,
      error: "`background` harus berupa warna hex valid (misal #080F19).",
    };
  }

  const border = obj.border as Record<string, unknown> | undefined;
  if (!border || typeof border !== "object" || Array.isArray(border)) {
    return { ok: false, error: "`border` harus berupa objek." };
  }

  if (
    typeof border.radius !== "number" ||
    !Number.isFinite(border.radius) ||
    border.radius < 0 ||
    border.radius > 48
  ) {
    return { ok: false, error: "`border.radius` harus angka antara 0 dan 48." };
  }

  if (
    typeof border.width !== "number" ||
    !Number.isFinite(border.width) ||
    border.width < 0 ||
    border.width > 6
  ) {
    return { ok: false, error: "`border.width` harus angka antara 0 dan 6." };
  }

  if (
    typeof border.opacity !== "number" ||
    !Number.isFinite(border.opacity) ||
    border.opacity < 0 ||
    border.opacity > 1
  ) {
    return { ok: false, error: "`border.opacity` harus angka antara 0 dan 1." };
  }

  const glow = obj.glow as Record<string, unknown> | undefined;
  if (!glow || typeof glow !== "object" || Array.isArray(glow)) {
    return { ok: false, error: "`glow` harus berupa objek." };
  }

  if (typeof glow.enabled !== "boolean") {
    return { ok: false, error: "`glow.enabled` harus boolean." };
  }
  if (typeof glow.color !== "string" || !HEX_COLOR_RE.test(glow.color)) {
    return { ok: false, error: "`glow.color` harus berupa warna hex valid." };
  }
  if (typeof glow.secondary !== "string" || !HEX_COLOR_RE.test(glow.secondary)) {
    return { ok: false, error: "`glow.secondary` harus berupa warna hex valid." };
  }
  if (
    typeof glow.intensity !== "number" ||
    !Number.isFinite(glow.intensity) ||
    glow.intensity < 0 ||
    glow.intensity > 1
  ) {
    return { ok: false, error: "`glow.intensity` harus angka antara 0 dan 1." };
  }
  if (
    typeof glow.spread !== "number" ||
    !Number.isFinite(glow.spread) ||
    glow.spread < 0 ||
    glow.spread > 32
  ) {
    return { ok: false, error: "`glow.spread` harus angka antara 0 dan 32." };
  }
  if (
    typeof glow.position !== "string" ||
    !VALID_POSITIONS.has(glow.position as GlowPosition)
  ) {
    return {
      ok: false,
      error: "`glow.position` harus salah satu dari: bottom, top, edge.",
    };
  }
  if (
    typeof glow.animation !== "string" ||
    !VALID_ANIMATIONS.has(glow.animation as GlowAnimationMode)
  ) {
    return {
      ok: false,
      error:
        "`glow.animation` harus salah satu dari: auto, breathing, wave, orbital, audio, idle.",
    };
  }
  if (
    typeof glow.duration !== "number" ||
    !Number.isFinite(glow.duration) ||
    glow.duration < 200 ||
    glow.duration > 10000
  ) {
    return {
      ok: false,
      error: "`glow.duration` harus angka antara 200 dan 10000 (ms).",
    };
  }
  if (typeof glow.cursorReactive !== "boolean") {
    return { ok: false, error: "`glow.cursorReactive` harus boolean." };
  }

  return {
    ok: true,
    theme: {
      preset: obj.preset as ThemePresetId,
      material: "luminous-glass",
      background: obj.background,
      border: {
        radius: border.radius,
        width: border.width,
        opacity: border.opacity,
      },
      glow: {
        enabled: glow.enabled,
        color: glow.color,
        secondary: glow.secondary,
        intensity: glow.intensity,
        spread: glow.spread,
        position: glow.position as GlowPosition,
        animation: glow.animation as GlowAnimationMode,
        duration: glow.duration,
        cursorReactive: glow.cursorReactive,
      },
    },
  };
}

interface ThemeStoreState {
  theme: AuraTheme;
  burstId: number;
  setPreset: (presetId: ThemePresetId) => void;
  setAnimationMode: (animation: GlowAnimationMode) => void;
  updateTheme: (partial: Partial<Omit<AuraTheme, "border" | "glow">>) => void;
  updateBorder: (partial: Partial<ThemeBorder>) => void;
  updateGlow: (partial: Partial<ThemeGlow>) => void;
  applyCustomTheme: (theme: AuraTheme) => void;
  applyRemoteTheme: (theme: AuraTheme) => void;
  triggerGlowBurst: () => void;
  resetTheme: () => void;
}

export const useThemeStore = create<ThemeStoreState>((set, get) => ({
  theme: DEFAULT_THEME,
  burstId: 0,

  setPreset: (presetId) => {
    const preset = AURA_PRESETS[presetId];
    const nextTheme: AuraTheme = {
      ...get().theme,
      preset: preset.id,
      background: preset.background,
      glow: {
        ...get().theme.glow,
        color: preset.color,
        secondary: preset.secondary,
      },
    };
    set({ theme: nextTheme });
    syncThemeToMain(nextTheme);
  },

  setAnimationMode: (animation) => {
    const nextTheme: AuraTheme = {
      ...get().theme,
      glow: {
        ...get().theme.glow,
        animation,
      },
    };
    set({ theme: nextTheme });
    syncThemeToMain(nextTheme);
  },

  updateTheme: (partial) => {
    const nextTheme: AuraTheme = {
      ...get().theme,
      ...partial,
    };
    set({ theme: nextTheme });
    syncThemeToMain(nextTheme);
  },

  updateBorder: (partial) => {
    const current = get().theme;
    const nextTheme: AuraTheme = {
      ...current,
      border: {
        ...current.border,
        ...partial,
      },
    };
    set({ theme: nextTheme });
    syncThemeToMain(nextTheme);
  },

  updateGlow: (partial) => {
    const current = get().theme;
    const nextTheme: AuraTheme = {
      ...current,
      glow: {
        ...current.glow,
        ...partial,
      },
    };
    set({ theme: nextTheme });
    syncThemeToMain(nextTheme);
  },

  applyCustomTheme: (theme) => {
    set({ theme });
    syncThemeToMain(theme);
  },

  applyRemoteTheme: (theme) => {
    set({ theme });
  },

  triggerGlowBurst: () =>
    set((state) => ({
      burstId: state.burstId + 1,
    })),

  resetTheme: () => {
    set({ theme: DEFAULT_THEME });
    syncThemeToMain(DEFAULT_THEME);
  },
}));

export function triggerGlowBurst(): void {
  useThemeStore.getState().triggerGlowBurst();
}

export function hexToRgba(hex: string, alpha: number): string {
  const cleaned = hex.replace("#", "").trim();
  const full =
    cleaned.length === 3
      ? cleaned
          .split("")
          .map((ch) => ch + ch)
          .join("")
      : cleaned;

  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return `rgba(8, 15, 25, ${alpha})`;
  }

  const r = Number.parseInt(full.slice(0, 2), 16);
  const g = Number.parseInt(full.slice(2, 4), 16);
  const b = Number.parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
