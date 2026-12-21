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
  | "app"
  | "presentation"
  | "private";

export interface PrivacySyncPayload {
  mode: PrivacyShieldMode;
  previousNonPresentationMode: Exclude<PrivacyShieldMode, "presentation">;
  excludedApps: string[];
  appModeOverrides?: Record<string, Exclude<PrivacyShieldMode, "presentation">>;
  respectWindowsFocus?: boolean;
}

export interface InitialConfigPayload {
  theme: AuraTheme;
  privacy: PrivacySyncPayload;
}

export type NotificationCategory =
  | "message"
  | "email"
  | "social"
  | "system"
  | "calendar"
  | "alert"
  | "general";

export type NotificationPriority = "low" | "normal" | "high" | "urgent";

export type NotificationSource =
  | "http-bridge"
  | "windows-native"
  | "dev-simulator"
  | "internal"
  | string;

export type WindowsAppType = "win32" | "uwp" | "msix" | "pwa" | "unknown";

export interface NotificationProgress {
  value: number;
  max?: number;
  status?: string;
  indeterminate?: boolean;
}

export interface UniversalNotification {
  id: string;
  app: string;
  aumid?: string;
  appId?: string;
  packageIdentity?: string;
  appType?: WindowsAppType;
  accentColor?: string;
  title: string;
  body: string;
  sender: string;
  timestamp: string;
  category: NotificationCategory;
  icon?: string;
  image?: string;
  priority?: NotificationPriority;
  progress?: NotificationProgress;
  source: NotificationSource;
  /** True only when the source explicitly supplied a sender identity */
  hasExplicitSender?: boolean;
  /** True only when the source explicitly supplied a priority */
  hasExplicitPriority?: boolean;
  /** Optional subject/channel for backward compatibility with legacy message payloads */
  subject?: string;
  /** Optional 1-2 line preview; defaults to first line of body or title */
  preview?: string;
  /** Internal flag for Aura Studio live style preview */
  isStylePreview?: boolean;
  createdAt: number;
}

export interface IncomingNotificationInput {
  id?: string;
  app: string;
  aumid?: string;
  appId?: string;
  packageIdentity?: string;
  appType?: WindowsAppType | string;
  accentColor?: string;
  title?: string;
  body?: string;
  preview?: string;
  subject?: string;
  sender?: string;
  timestamp?: string;
  category?: NotificationCategory | string;
  icon?: string;
  image?: string;
  priority?: NotificationPriority | string;
  progress?: NotificationProgress;
  source?: NotificationSource;
}

export type WindowsConnectorState =
  | "starting"
  | "allowed"
  | "denied"
  | "unspecified"
  | "revoked"
  | "no_package_identity"
  | "requesting"
  | "suspended"
  | "resuming"
  | "not_built"
  | "unavailable"
  | "error";

export type WindowsFocusState =
  | "accepts"
  | "quiet_time"
  | "presentation_mode"
  | "busy"
  | "unsupported";

export interface WindowsConnectorStatus {
  state: WindowsConnectorState;
  packagedIdentity: boolean;
  accessStatus?: string;
  message: string;
  hresult?: string;
  focusState?: WindowsFocusState;
  focusSupported?: boolean;
  focusMessage?: string;
  updatedAt: string;
}

export interface NotificationHistorySnapshot {
  notifications: UniversalNotification[];
  mutedUntilByApp: Record<string, number>;
}

export type WindowsProviderMode = "event-driven" | "hybrid" | "unsupported";

export interface ConnectivityProviderStatus {
  id: string;
  name: string;
  available: boolean;
  mode: WindowsProviderMode;
  reason: string;
}

export interface DetectedAppSummary {
  appId: string;
  displayName: string;
  appType: WindowsAppType;
  packageIdentity?: string;
  aumid?: string;
}

export interface ConnectivitySnapshot {
  connector: WindowsConnectorStatus;
  connectorProcessRunning: boolean;
  bridge: {
    active: boolean;
    host: string;
    port: number;
    tokenRequired: boolean;
    lastEventAt: string | null;
    lastError?: string;
  };
  media: {
    connected: boolean;
    sessionsCount: number;
    sourceApp?: string;
    title?: string;
    lastEventAt: string | null;
  };
  providers: ConnectivityProviderStatus[];
  detectedApps: DetectedAppSummary[];
  lastSuccessfulEventAt: string | null;
}

export type MediaControlCommand = "play_pause" | "next" | "previous" | "seek";

export interface MediaControlPayload {
  command: MediaControlCommand;
  positionSec?: number;
}

export type NotificationCenterAction =
  | { type: "dismiss"; id: string }
  | { type: "clear" }
  | { type: "mute"; app: string }
  | { type: "unmute"; app: string };
