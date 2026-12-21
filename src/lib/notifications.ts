import type {
  NotificationCategory,
  NotificationPriority,
  NotificationProgress,
  NotificationSource,
  UniversalNotification,
  WindowsAppType,
} from "../types/aura";

export interface AppVisualIdentity {
  color: string;
  secondary: string;
  badgeBg: string;
  iconKey:
    | "mail"
    | "system"
    | "alert"
    | "calendar"
    | "message"
    | "generic";
}

const FALLBACK_PALETTES: Array<{ color: string; secondary: string }> = [
  { color: "#38BDF8", secondary: "#6366F1" },
  { color: "#10B981", secondary: "#06B6D4" },
  { color: "#A855F7", secondary: "#EC4899" },
  { color: "#F59E0B", secondary: "#FB7185" },
  { color: "#3B82F6", secondary: "#2DD4BF" },
  { color: "#EC4899", secondary: "#8B5CF6" },
];

const APP_ALIASES: Record<string, string> = {
  wa: "WhatsApp",
  tg: "Telegram",
};

const VALID_APP_TYPES = new Set<WindowsAppType>([
  "win32",
  "uwp",
  "msix",
  "pwa",
  "unknown",
]);

const HEX_COLOR_RE = /^#[0-9A-F]{6}$/i;

const VALID_CATEGORIES = new Set<NotificationCategory>([
  "message",
  "email",
  "social",
  "system",
  "calendar",
  "alert",
  "general",
]);

const VALID_PRIORITIES = new Set<NotificationPriority>([
  "low",
  "normal",
  "high",
  "urgent",
]);

const SAFE_MEDIA_URL_RE = /^(?:https?:\/\/|data:image\/(?:png|jpeg|jpg|webp|gif|svg\+xml);base64,)/i;

let generatedIdSeq = 0;

export function generateNotificationId(now = Date.now()): string {
  generatedIdSeq += 1;
  return `notif-${now}-${generatedIdSeq}`;
}

export function normalizeAppName(rawApp: string): string {
  const trimmed = rawApp.trim();
  const alias = APP_ALIASES[trimmed.toLowerCase()];
  return alias ?? trimmed;
}

export function resolveAppVisualIdentity(
  appName: string,
  category?: NotificationCategory,
  resolvedAccentColor?: string,
): AppVisualIdentity {
  const normalizedKey = normalizeAppName(appName).toLowerCase();

  // Deterministic hash for fallback color when no icon-extracted accent color is available
  let hash = 0;
  for (let i = 0; i < normalizedKey.length; i += 1) {
    hash = (hash * 31 + normalizedKey.charCodeAt(i)) >>> 0;
  }
  const palette = FALLBACK_PALETTES[hash % FALLBACK_PALETTES.length];
  const color =
    resolvedAccentColor && HEX_COLOR_RE.test(resolvedAccentColor)
      ? resolvedAccentColor
      : palette.color;
  const secondary = palette.secondary;

  const iconKey: AppVisualIdentity["iconKey"] =
    category === "email"
      ? "mail"
      : category === "message"
        ? "message"
        : category === "system"
          ? "system"
          : category === "alert"
            ? "alert"
            : category === "calendar"
              ? "calendar"
              : "generic";

  return {
    color,
    secondary,
    badgeBg: `${color}29`,
    iconKey,
  };
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function sanitizeOptionalMediaUrl(
  value: unknown,
  fieldName: string,
): { ok: true; value: string | undefined } | { ok: false; error: string } {
  if (value === undefined || value === null || value === "") {
    return { ok: true, value: undefined };
  }
  if (typeof value !== "string") {
    return { ok: false, error: `Field \`${fieldName}\` harus berupa string URL.` };
  }
  const trimmed = value.trim();
  if (trimmed.length > 32_768) {
    return { ok: false, error: `Field \`${fieldName}\` melebihi batas panjang.` };
  }
  if (!SAFE_MEDIA_URL_RE.test(trimmed)) {
    return {
      ok: false,
      error: `Field \`${fieldName}\` harus menggunakan URL http(s) atau data:image base64 yang aman.`,
    };
  }
  return { ok: true, value: trimmed };
}

function inferDefaultCategory(appName: string): NotificationCategory {
  const lower = appName.toLowerCase();
  if (lower.includes("mail") || lower.includes("outlook")) return "email";
  if (
    lower === "whatsapp" ||
    lower === "telegram" ||
    lower === "discord" ||
    lower === "slack" ||
    lower.includes("teams") ||
    lower === "signal"
  ) {
    return "message";
  }
  if (lower === "system" || lower === "windows") return "system";
  return "general";
}

function extractFirstLine(text: string): string {
  const line = text.split(/\r?\n/).find((part) => part.trim().length > 0);
  return (line ?? text).trim();
}

export interface NormalizeNotificationOptions {
  defaultSource?: NotificationSource;
  now?: number;
}

export function validateAndNormalizeNotification(
  raw: unknown,
  options: NormalizeNotificationOptions = {},
):
  | { ok: true; notification: UniversalNotification }
  | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Payload notifikasi harus berupa objek JSON." };
  }

  const obj = raw as Record<string, unknown>;
  const now = options.now ?? Date.now();

  if (!isNonEmptyString(obj.app)) {
    return { ok: false, error: "Field `app` wajib diisi (string non-kosong)." };
  }

  const app = normalizeAppName(obj.app);
  if (app.length > 80) {
    return { ok: false, error: "Field `app` maksimal 80 karakter." };
  }

  if (obj.id !== undefined && !isNonEmptyString(obj.id)) {
    return { ok: false, error: "Field `id` harus berupa string non-kosong jika diisi." };
  }
  const id = isNonEmptyString(obj.id)
    ? obj.id.trim().slice(0, 128)
    : generateNotificationId(now);

  if (obj.aumid !== undefined && typeof obj.aumid !== "string") {
    return { ok: false, error: "Field `aumid` harus berupa string." };
  }
  const aumid = isNonEmptyString(obj.aumid)
    ? obj.aumid.trim().slice(0, 256)
    : undefined;

  if (obj.title !== undefined && typeof obj.title !== "string") {
    return { ok: false, error: "Field `title` harus berupa string." };
  }
  if (obj.body !== undefined && typeof obj.body !== "string") {
    return { ok: false, error: "Field `body` harus berupa string." };
  }
  if (obj.sender !== undefined && typeof obj.sender !== "string") {
    return { ok: false, error: "Field `sender` harus berupa string." };
  }
  if (obj.subject !== undefined && typeof obj.subject !== "string") {
    return { ok: false, error: "Field `subject` harus berupa string." };
  }
  if (obj.preview !== undefined && typeof obj.preview !== "string") {
    return { ok: false, error: "Field `preview` harus berupa string." };
  }

  const rawTitle = isNonEmptyString(obj.title) ? obj.title.trim() : "";
  const rawSender = isNonEmptyString(obj.sender) ? obj.sender.trim() : "";
  const rawSubject = isNonEmptyString(obj.subject) ? obj.subject.trim() : "";
  const rawBody = isNonEmptyString(obj.body) ? obj.body.trim() : "";
  const rawPreview = isNonEmptyString(obj.preview) ? obj.preview.trim() : "";

  // Require at least one content/heading field (supports title-only notifications!)
  if (!rawTitle && !rawSender && !rawBody && !rawPreview) {
    return {
      ok: false,
      error:
        "Minimal salah satu dari `title`, `sender`, `body`, atau `preview` wajib diisi.",
    };
  }

  const title = rawTitle || rawSubject || rawSender || app;
  const sender = rawSender || rawTitle || app;
  const body = rawBody || rawPreview || "";
  const preview = rawPreview || (body ? extractFirstLine(body) : title);
  const subject = rawSubject || (rawTitle && rawTitle !== sender ? rawTitle : app);

  if (obj.category !== undefined && typeof obj.category !== "string") {
    return { ok: false, error: "Field `category` harus berupa string." };
  }
  const rawCategory = isNonEmptyString(obj.category)
    ? obj.category.trim().toLowerCase()
    : "";
  const category: NotificationCategory = rawCategory
    ? VALID_CATEGORIES.has(rawCategory as NotificationCategory)
      ? (rawCategory as NotificationCategory)
      : "general"
    : inferDefaultCategory(app);

  if (obj.priority !== undefined && typeof obj.priority !== "string") {
    return { ok: false, error: "Field `priority` harus berupa string." };
  }
  const rawPriority = isNonEmptyString(obj.priority)
    ? obj.priority.trim().toLowerCase()
    : "";
  if (rawPriority && !VALID_PRIORITIES.has(rawPriority as NotificationPriority)) {
    return {
      ok: false,
      error: "Field `priority` harus salah satu dari: low, normal, high, urgent.",
    };
  }
  const priority: NotificationPriority = rawPriority
    ? (rawPriority as NotificationPriority)
    : "normal";

  let progress: NotificationProgress | undefined;
  if (obj.progress !== undefined) {
    if (
      !obj.progress ||
      typeof obj.progress !== "object" ||
      Array.isArray(obj.progress)
    ) {
      return { ok: false, error: "Field `progress` harus berupa objek." };
    }
    const p = obj.progress as Record<string, unknown>;
    if (typeof p.value !== "number" || !Number.isFinite(p.value) || p.value < 0) {
      return {
        ok: false,
        error: "Field `progress.value` harus angka non-negatif.",
      };
    }
    if (
      p.max !== undefined &&
      (typeof p.max !== "number" || !Number.isFinite(p.max) || p.max <= 0)
    ) {
      return { ok: false, error: "Field `progress.max` harus angka positif." };
    }
    if (p.status !== undefined && typeof p.status !== "string") {
      return { ok: false, error: "Field `progress.status` harus berupa string." };
    }
    if (p.indeterminate !== undefined && typeof p.indeterminate !== "boolean") {
      return {
        ok: false,
        error: "Field `progress.indeterminate` harus berupa boolean.",
      };
    }
    progress = {
      value: p.value,
      max: typeof p.max === "number" ? p.max : 100,
      status: isNonEmptyString(p.status) ? p.status.trim().slice(0, 80) : undefined,
      indeterminate: Boolean(p.indeterminate),
    };
  }

  const iconRes = sanitizeOptionalMediaUrl(obj.icon, "icon");
  if (!iconRes.ok) return iconRes;

  const imageRes = sanitizeOptionalMediaUrl(obj.image, "image");
  if (!imageRes.ok) return imageRes;

  const source: NotificationSource = isNonEmptyString(obj.source)
    ? obj.source.trim().slice(0, 64)
    : options.defaultSource ?? "http-bridge";

  const timestamp = isNonEmptyString(obj.timestamp)
    ? obj.timestamp.trim().slice(0, 48)
    : "Baru saja";

  const appId = isNonEmptyString(obj.appId)
    ? obj.appId.trim().slice(0, 256)
    : aumid;

  const packageIdentity = isNonEmptyString(obj.packageIdentity)
    ? obj.packageIdentity.trim().slice(0, 160)
    : undefined;

  const rawAppType = isNonEmptyString(obj.appType)
    ? obj.appType.trim().toLowerCase()
    : "";
  const appType: WindowsAppType | undefined = rawAppType
    ? VALID_APP_TYPES.has(rawAppType as WindowsAppType)
      ? (rawAppType as WindowsAppType)
      : "unknown"
    : undefined;

  const accentColor =
    isNonEmptyString(obj.accentColor) && HEX_COLOR_RE.test(obj.accentColor.trim())
      ? obj.accentColor.trim()
      : undefined;

  return {
    ok: true,
    notification: {
      id,
      app,
      aumid,
      appId,
      packageIdentity,
      appType,
      accentColor,
      title: title.slice(0, 160),
      body: body.slice(0, 2000),
      sender: sender.slice(0, 120),
      timestamp,
      category,
      icon: iconRes.value,
      image: imageRes.value,
      priority,
      progress,
      source,
      hasExplicitSender: Boolean(rawSender),
      hasExplicitPriority: Boolean(rawPriority),
      subject: subject.slice(0, 160),
      preview: preview.slice(0, 240),
      createdAt: now,
    },
  };
}

export function getNotificationFingerprint(n: UniversalNotification): string {
  return [
    n.app.toLowerCase(),
    n.aumid ?? "",
    n.title.trim(),
    n.sender.trim(),
    n.body.trim(),
  ].join("|");
}

export class NotificationDeduplicator {
  private readonly idCache = new Map<string, number>();
  private readonly fingerprintCache = new Map<string, number>();
  private readonly idTtlMs: number;
  private readonly fingerprintTtlMs: number;
  private readonly maxEntries: number;

  constructor(options?: {
    idTtlMs?: number;
    fingerprintTtlMs?: number;
    maxEntries?: number;
  }) {
    this.idTtlMs = options?.idTtlMs ?? 60_000;
    this.fingerprintTtlMs = options?.fingerprintTtlMs ?? 5_000;
    this.maxEntries = options?.maxEntries ?? 100;
  }

  private prune(now: number): void {
    for (const [key, seenAt] of this.idCache.entries()) {
      if (now - seenAt > this.idTtlMs) {
        this.idCache.delete(key);
      }
    }
    for (const [key, seenAt] of this.fingerprintCache.entries()) {
      if (now - seenAt > this.fingerprintTtlMs) {
        this.fingerprintCache.delete(key);
      }
    }
  }

  public isDuplicate(
    notification: UniversalNotification,
    now = Date.now(),
  ): boolean {
    this.prune(now);

    const seenIdAt = this.idCache.get(notification.id);
    if (seenIdAt !== undefined && now - seenIdAt <= this.idTtlMs) {
      return true;
    }

    const fp = getNotificationFingerprint(notification);
    const seenFpAt = this.fingerprintCache.get(fp);
    if (seenFpAt !== undefined && now - seenFpAt <= this.fingerprintTtlMs) {
      return true;
    }

    // Record new entry while bounding cache size
    this.idCache.set(notification.id, now);
    this.fingerprintCache.set(fp, now);

    if (this.idCache.size > this.maxEntries) {
      const oldestKey = this.idCache.keys().next().value;
      if (oldestKey !== undefined) this.idCache.delete(oldestKey);
    }
    if (this.fingerprintCache.size > this.maxEntries) {
      const oldestKey = this.fingerprintCache.keys().next().value;
      if (oldestKey !== undefined) this.fingerprintCache.delete(oldestKey);
    }

    return false;
  }

  public clear(): void {
    this.idCache.clear();
    this.fingerprintCache.clear();
  }
}

export function insertBoundedNotification(
  list: UniversalNotification[],
  incoming: UniversalNotification,
  maxItems = 25,
): UniversalNotification[] {
  const withoutSameId = list.filter((item) => item.id !== incoming.id);
  return [incoming, ...withoutSameId].slice(0, Math.max(1, maxItems));
}
