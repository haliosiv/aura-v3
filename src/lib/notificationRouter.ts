import type {
  NotificationPriority,
  UniversalNotification,
} from "../types/aura";
import { insertBoundedNotification } from "./notifications";

export type IntelligentNotificationCategory =
  | "communication"
  | "email"
  | "system-alert"
  | "security-alert"
  | "download-progress"
  | "reminder"
  | "calendar"
  | "general";

export type TargetIslandArchetype = "message" | "system" | "stack";

export interface RoutingPolicy {
  burstWindowMs: number;
  burstProtectionMs: number;
  maxQueueSize: number;
  stackDismissMs: number;
  autoDismissByCategory: Record<IntelligentNotificationCategory, number>;
  priorityMultiplier: Record<NotificationPriority, number>;
}

export const DEFAULT_ROUTING_POLICY: RoutingPolicy = {
  burstWindowMs: 4500,
  burstProtectionMs: 250,
  maxQueueSize: 25,
  stackDismissMs: 8500,
  autoDismissByCategory: {
    communication: 9000,
    email: 9000,
    "system-alert": 10000,
    "security-alert": 12000,
    "download-progress": 8000,
    reminder: 10000,
    calendar: 10000,
    general: 8500,
  },
  priorityMultiplier: {
    urgent: 1.4,
    high: 1.2,
    normal: 1.0,
    low: 0.7,
  },
};

export interface RoutingCurrentState {
  activeMode: "idle" | "message" | "media" | "system" | "stack";
  mediaExpanded: boolean;
  activeMessage: UniversalNotification | null;
  notifications: UniversalNotification[];
  lastMessageAt: number;
  lastTransitionAt: number;
  returnModeAfterDismiss: "media" | null;
}

export interface RoutingDecision {
  classifiedCategory: IntelligentNotificationCategory;
  targetArchetype: TargetIslandArchetype;
  appGroupKey: string;
  autoDismissMs: number | null;
  returnModeAfterDismiss: "media" | null;
  shouldPulseAnimation: boolean;
  shouldTriggerGlowBurst: boolean;
  deferredToQueue: boolean;
  nextNotifications: UniversalNotification[];
}

const PRIORITY_RANK: Record<NotificationPriority, number> = {
  low: 0,
  normal: 1,
  high: 2,
  urgent: 3,
};

const SECURITY_KEYWORDS_RE =
  /\b(security|defender|antivirus|firewall|malware|phishing|unauthorized|2fa|otp|verification code|password changed|sign-in attempt)\b/i;
const DOWNLOAD_KEYWORDS_RE =
  /\b(download|downloading|upload|uploading|installing|updating|syncing|progress)\b/i;
const CALENDAR_KEYWORDS_RE =
  /\b(calendar|meeting|standup|appointment|event|webinar|rsvp|schedule)\b/i;
const REMINDER_KEYWORDS_RE =
  /\b(reminder|remind|due|deadline|alarm|snooze|to-do|todo|task due)\b/i;
const EMAIL_KEYWORDS_RE =
  /\b(email|inbox|mail|replied to thread|newsletter)\b/i;
const COMMUNICATION_KEYWORDS_RE =
  /\b(message|chat|dm|direct message|mentioned you|replied|voice note|missed call)\b/i;
const SYSTEM_KEYWORDS_RE =
  /\b(system|driver|battery|storage|disk|windows update|restart required|bluetooth|usb)\b/i;

export function getPriorityRank(priority?: NotificationPriority): number {
  return PRIORITY_RANK[priority ?? "normal"];
}

export function getAppGroupKey(notification: UniversalNotification): string {
  const raw =
    notification.appId ??
    notification.aumid ??
    notification.packageIdentity ??
    notification.app;
  return raw.trim().toLowerCase();
}

export function groupNotificationsByApp(
  notifications: UniversalNotification[],
): Record<string, UniversalNotification[]> {
  const groups: Record<string, UniversalNotification[]> = {};
  for (const item of notifications) {
    const key = getAppGroupKey(item);
    if (!groups[key]) {
      groups[key] = [];
    }
    groups[key].push(item);
  }
  return groups;
}

/**
 * Classifies a notification conservatively using explicit category, progress metadata,
 * and unambiguous text cues, falling back safely to "general".
 */
export function classifyNotification(
  notification: UniversalNotification,
): IntelligentNotificationCategory {
  const combinedText = `${notification.app} ${notification.title} ${notification.subject ?? ""} ${notification.body}`;

  // 1. Real progress payload -> download-progress
  if (notification.progress !== undefined) {
    return "download-progress";
  }

  // 2. Security alerts take precedence over generic alerts/system
  if (SECURITY_KEYWORDS_RE.test(combinedText)) {
    return "security-alert";
  }

  // 3. Explicit normalized categories
  if (notification.category === "email") return "email";
  if (notification.category === "calendar") return "calendar";
  if (notification.category === "message" || notification.category === "social") {
    return "communication";
  }
  if (notification.category === "system") {
    return DOWNLOAD_KEYWORDS_RE.test(combinedText)
      ? "download-progress"
      : "system-alert";
  }
  if (notification.category === "alert") {
    if (REMINDER_KEYWORDS_RE.test(combinedText)) return "reminder";
    return "system-alert";
  }

  // 4. Conservative keyword inference for "general" category
  if (CALENDAR_KEYWORDS_RE.test(combinedText)) return "calendar";
  if (REMINDER_KEYWORDS_RE.test(combinedText)) return "reminder";
  if (EMAIL_KEYWORDS_RE.test(combinedText)) return "email";
  if (COMMUNICATION_KEYWORDS_RE.test(combinedText)) return "communication";
  if (SYSTEM_KEYWORDS_RE.test(combinedText)) return "system-alert";

  // 5. Safe fallback for unknown notification categories
  return "general";
}

export function computeAutoDismissMs(
  category: IntelligentNotificationCategory,
  priority: NotificationPriority | undefined,
  policy: RoutingPolicy = DEFAULT_ROUTING_POLICY,
): number {
  const base =
    policy.autoDismissByCategory[category] ??
    policy.autoDismissByCategory.general;
  const multiplier = policy.priorityMultiplier[priority ?? "normal"] ?? 1.0;
  return Math.round(base * multiplier);
}

export function resolveNotificationRoute(
  notification: UniversalNotification,
  state: RoutingCurrentState,
  options?: {
    level?: 1 | 2 | 3;
    now?: number;
    policy?: Partial<RoutingPolicy>;
  },
): RoutingDecision {
  const now = options?.now ?? Date.now();
  const level = options?.level ?? 1;
  const policy: RoutingPolicy = {
    ...DEFAULT_ROUTING_POLICY,
    ...options?.policy,
    autoDismissByCategory: {
      ...DEFAULT_ROUTING_POLICY.autoDismissByCategory,
      ...options?.policy?.autoDismissByCategory,
    },
    priorityMultiplier: {
      ...DEFAULT_ROUTING_POLICY.priorityMultiplier,
      ...options?.policy?.priorityMultiplier,
    },
  };

  const classifiedCategory = classifyNotification(notification);
  const appGroupKey = getAppGroupKey(notification);

  // Preserve interrupted media state so Aura returns to media after dismiss
  const interruptedMedia = state.activeMode === "media";
  const returnModeAfterDismiss = interruptedMedia
    ? "media"
    : state.returnModeAfterDismiss;

  const nextNotifications = insertBoundedNotification(
    state.notifications,
    notification,
    policy.maxQueueSize,
  );

  // Burst protection: avoid re-triggering animations/pulses on ultra-rapid floods
  const isRapidFlood = now - state.lastTransitionAt < policy.burstProtectionMs;

  // Priority protection: if an urgent notification is active and a lower-priority
  // notification arrives, queue it into the stack/queue without stomping urgent focus.
  const activePriorityRank = state.activeMessage
    ? getPriorityRank(state.activeMessage.priority)
    : -1;
  const incomingPriorityRank = getPriorityRank(notification.priority);

  if (
    state.activeMode === "message" &&
    state.activeMessage &&
    activePriorityRank >= PRIORITY_RANK.urgent &&
    incomingPriorityRank < activePriorityRank
  ) {
    return {
      classifiedCategory,
      targetArchetype: "message",
      appGroupKey,
      autoDismissMs: null,
      returnModeAfterDismiss,
      shouldPulseAnimation: false,
      shouldTriggerGlowBurst: false,
      deferredToQueue: true,
      nextNotifications,
    };
  }

  // Only route to SystemStateIsland ("system") when real progress data is provided
  if (
    classifiedCategory === "download-progress" &&
    notification.progress !== undefined &&
    state.activeMode !== "stack"
  ) {
    return {
      classifiedCategory,
      targetArchetype: "system",
      appGroupKey,
      autoDismissMs: computeAutoDismissMs(
        classifiedCategory,
        notification.priority,
        policy,
      ),
      returnModeAfterDismiss,
      shouldPulseAnimation: !isRapidFlood,
      shouldTriggerGlowBurst: !isRapidFlood,
      deferredToQueue: false,
      nextNotifications,
    };
  }

  // Burst grouping into Luminous Stack when notifications arrive within burstWindowMs
  const isBurstWindow =
    now - state.lastMessageAt <= policy.burstWindowMs &&
    (state.activeMode === "message" || state.activeMode === "stack");

  if (isBurstWindow) {
    return {
      classifiedCategory,
      targetArchetype: "stack",
      appGroupKey,
      autoDismissMs: policy.stackDismissMs,
      returnModeAfterDismiss,
      shouldPulseAnimation: !isRapidFlood && state.activeMode !== "stack",
      shouldTriggerGlowBurst: !isRapidFlood,
      deferredToQueue: false,
      nextNotifications,
    };
  }

  const autoDismissMs =
    level < 3
      ? computeAutoDismissMs(classifiedCategory, notification.priority, policy)
      : null;

  return {
    classifiedCategory,
    targetArchetype: "message",
    appGroupKey,
    autoDismissMs,
    returnModeAfterDismiss,
    shouldPulseAnimation: !isRapidFlood,
    shouldTriggerGlowBurst: !isRapidFlood,
    deferredToQueue: false,
    nextNotifications,
  };
}
