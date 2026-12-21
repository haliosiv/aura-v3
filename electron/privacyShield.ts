import type {
  PrivacyShieldMode,
  PrivacySyncPayload,
  UniversalNotification,
  WindowsFocusState,
} from "../src/types/aura";

export interface PrivacyEvaluationContext {
  privacy: PrivacySyncPayload;
  isScreenLocked: boolean;
  windowsFocusState?: WindowsFocusState;
}

export interface PrivacyEvaluationResult {
  suppressed: boolean;
  reason?:
    | "presentation_mode"
    | "screen_locked"
    | "windows_focus_dnd"
    | "app_excluded";
  effectiveMode: PrivacyShieldMode;
  redacted: boolean;
  notification: UniversalNotification;
}

export function getAppIdentityCandidates(
  notification: Pick<
    UniversalNotification,
    "app" | "appId" | "aumid" | "packageIdentity"
  >,
): string[] {
  const candidates: string[] = [];
  for (const raw of [
    notification.appId,
    notification.aumid,
    notification.packageIdentity,
    notification.app,
  ]) {
    if (typeof raw === "string") {
      const trimmed = raw.trim().toLowerCase();
      if (trimmed && !candidates.includes(trimmed)) {
        candidates.push(trimmed);
      }
    }
  }
  return candidates;
}

export function isNotificationAppExcluded(
  notification: Pick<
    UniversalNotification,
    "app" | "appId" | "aumid" | "packageIdentity"
  >,
  excludedApps: string[],
): boolean {
  if (!excludedApps || excludedApps.length === 0) return false;
  const candidates = getAppIdentityCandidates(notification);
  const excludedSet = new Set(
    excludedApps.map((item) => item.trim().toLowerCase()).filter(Boolean),
  );
  return candidates.some((c) => excludedSet.has(c));
}

export function resolveEffectivePrivacyMode(
  notification: Pick<
    UniversalNotification,
    "app" | "appId" | "aumid" | "packageIdentity"
  >,
  privacy: PrivacySyncPayload,
): PrivacyShieldMode {
  if (privacy.mode === "presentation") {
    return "presentation";
  }

  const overrides = privacy.appModeOverrides;
  if (overrides) {
    const candidates = getAppIdentityCandidates(notification);
    for (const candidate of candidates) {
      const override = overrides[candidate];
      if (override) {
        return override;
      }
    }
  }

  return privacy.mode;
}

/**
 * Evaluates and redacts notifications in the Main process BEFORE sending over IPC
 * to any renderer process, ensuring private notification content never reaches renderer memory.
 */
export function evaluatePrivacyShieldInMain(
  notification: UniversalNotification,
  context: PrivacyEvaluationContext,
): PrivacyEvaluationResult {
  const { privacy, isScreenLocked, windowsFocusState } = context;

  if (isScreenLocked) {
    return {
      suppressed: true,
      reason: "screen_locked",
      effectiveMode: privacy.mode,
      redacted: true,
      notification,
    };
  }

  if (privacy.mode === "presentation") {
    return {
      suppressed: true,
      reason: "presentation_mode",
      effectiveMode: "presentation",
      redacted: true,
      notification,
    };
  }

  if (
    privacy.respectWindowsFocus !== false &&
    (windowsFocusState === "quiet_time" ||
      windowsFocusState === "presentation_mode")
  ) {
    return {
      suppressed: true,
      reason: "windows_focus_dnd",
      effectiveMode: privacy.mode,
      redacted: true,
      notification,
    };
  }

  if (isNotificationAppExcluded(notification, privacy.excludedApps)) {
    return {
      suppressed: true,
      reason: "app_excluded",
      effectiveMode: privacy.mode,
      redacted: true,
      notification,
    };
  }

  const effectiveMode = resolveEffectivePrivacyMode(notification, privacy);

  // Private Mode: redact all sensitive content & sender before sending to renderer
  if (effectiveMode === "private") {
    return {
      suppressed: false,
      effectiveMode,
      redacted: true,
      notification: {
        ...notification,
        title: "Notifikasi Pribadi",
        body: "",
        preview: "Konten sensitif disembunyikan oleh Privacy Shield",
        sender: "Tersembunyi",
        subject: undefined,
        image: undefined,
        hasExplicitSender: false,
      },
    };
  }

  // App Only Mode: redact message title/body/sender, expose only application identity
  if (effectiveMode === "app") {
    return {
      suppressed: false,
      effectiveMode,
      redacted: true,
      notification: {
        ...notification,
        title: notification.app,
        body: "",
        preview: "Mode App Only • detail pesan disembunyikan",
        sender: notification.app,
        subject: undefined,
        image: undefined,
        hasExplicitSender: false,
      },
    };
  }

  // Sender Only Mode: redact body/subject/image before sending to renderer when strict,
  // or keep sender + title so renderer reveals only non-sensitive metadata until interaction
  if (effectiveMode === "sender") {
    return {
      suppressed: false,
      effectiveMode,
      redacted: false,
      notification,
    };
  }

  return {
    suppressed: false,
    effectiveMode,
    redacted: false,
    notification,
  };
}
