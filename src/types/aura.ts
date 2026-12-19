export type ThemePresetId =
  | "aurora"
  | "ocean"
  | "emerald"
  | "violet"
  | "frost"
  | "solar";

export type GlowAnimationMode =
  | "auto"
  | "breathing"
  | "wave"
  | "orbital"
  | "audio"
  | "idle";

export type GlowPosition = "bottom" | "top" | "edge";

export interface AuraTheme {
  preset: ThemePresetId;
  material: "luminous-glass";
  background: string;
  border: {
    radius: number;
    width: number;
    opacity: number;
  };
  glow: {
    enabled: boolean;
    color: string;
    secondary: string;
    intensity: number;
    spread: number;
    position: GlowPosition;
    animation: GlowAnimationMode;
    duration: number;
    cursorReactive: boolean;
  };
}

export type PrivacyShieldMode =
  | "full"
  | "sender"
  | "private"
  | "presentation";

export interface PrivacySyncPayload {
  mode: PrivacyShieldMode;
  previousNonPresentationMode: Exclude<PrivacyShieldMode, "presentation">;
  excludedApps: string[];
}

export interface InitialConfigPayload {
  theme: AuraTheme;
  privacy: PrivacySyncPayload;
}
