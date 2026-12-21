import type { WindowsAppType } from "../src/types/aura";

export interface RawAppIdentityInput {
  app?: unknown;
  aumid?: unknown;
  appId?: unknown;
  packageIdentity?: unknown;
  appType?: unknown;
  icon?: unknown;
  accentColor?: unknown;
}

export interface ResolvedAppMetadata {
  displayName: string;
  appId: string;
  aumid?: string;
  packageIdentity?: string;
  appType: WindowsAppType;
  icon?: string;
  accentColor?: string;
  resolvedFrom: "winrt" | "aumid" | "fallback";
}

interface CacheEntry {
  metadata: ResolvedAppMetadata;
  cachedAt: number;
}

const DEFAULT_CACHE_MAX_ENTRIES = 200;
const DEFAULT_CACHE_TTL_MS = 30 * 60 * 1000;

const SAFE_ICON_RE =
  /^(?:https?:\/\/|data:image\/(?:png|jpeg|jpg|webp|gif);base64,)/i;
const HEX_COLOR_RE = /^#[0-9A-F]{6}$/i;
const PACKAGE_FAMILY_RE = /^([A-Za-z0-9._-]+_[a-z0-9]{13})$/i;
const UWP_MSIX_AUMID_RE = /^([A-Za-z0-9._-]+_[a-z0-9]{13})!(.+)$/i;
const PWA_AUMID_RE = /(?:^|[.!_])_crx_[a-z0-9]+/i;
const GUID_PREFIX_RE = /^\{[0-9A-F-]{36}\}[\\/]/i;

const GENERIC_FALLBACK_COLOR = "#38BDF8";

function cleanString(value: unknown, maxLen = 256): string | undefined {
  if (typeof value !== "string") return undefined;
  // Strip control characters to prevent log/UI injection
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, " ").trim();
  return cleaned.length > 0 ? cleaned.slice(0, maxLen) : undefined;
}

function sanitizeSafeIcon(value: unknown): string | undefined {
  const s = cleanString(value, 32_768);
  if (!s) return undefined;
  return SAFE_ICON_RE.test(s) ? s : undefined;
}

function sanitizeHexColor(value: unknown): string | undefined {
  const s = cleanString(value, 16);
  if (!s) return undefined;
  return HEX_COLOR_RE.test(s) ? s : undefined;
}

function humanizeSegment(raw: string): string {
  const withoutExe = raw.replace(/\.exe$/i, "");
  const spaced = withoutExe
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[._-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!spaced) return "Windows App";
  return spaced
    .split(" ")
    .map((word) =>
      word.length > 0
        ? word[0].toUpperCase() + word.slice(1)
        : word,
    )
    .join(" ");
}

function looksLikeRawIdentifier(name: string, aumid?: string): boolean {
  if (aumid && name.toLowerCase() === aumid.toLowerCase()) return true;
  if (GUID_PREFIX_RE.test(name)) return true;
  if (UWP_MSIX_AUMID_RE.test(name)) return true;
  if (/\.exe$/i.test(name)) return true;
  if (/^[A-Za-z0-9._-]+_[a-z0-9]{13}$/i.test(name)) return true;
  return false;
}

function inferFromAumid(aumid: string): {
  appType: WindowsAppType;
  packageIdentity?: string;
  derivedName?: string;
} {
  // 1. PWA via Edge / Chrome / Chromium AppUserModelId (_crx_<id>)
  if (PWA_AUMID_RE.test(aumid)) {
    const bangIdx = aumid.indexOf("!");
    const pkgCandidate = bangIdx > 0 ? aumid.slice(0, bangIdx) : undefined;
    const packageIdentity =
      pkgCandidate && PACKAGE_FAMILY_RE.test(pkgCandidate)
        ? pkgCandidate
        : undefined;
    return {
      appType: "pwa",
      packageIdentity,
      derivedName: "Web App",
    };
  }

  // 2. UWP / MSIX AUMID: <PackageFamilyName>!<AppId>
  const uwpMatch = UWP_MSIX_AUMID_RE.exec(aumid);
  if (uwpMatch) {
    const packageIdentity = uwpMatch[1];
    const pkgBase = packageIdentity.replace(/_[a-z0-9]{13}$/i, "");
    const segments = pkgBase.split(".").filter(Boolean);
    const meaningful =
      segments.length >= 2 &&
      (segments[0].toLowerCase() === "microsoft" ||
        /^[0-9A-F]+$/i.test(segments[0]))
        ? segments.slice(1).join(" ")
        : segments[segments.length - 1] ?? pkgBase;

    const appType: WindowsAppType = aumid.toLowerCase().includes("windows")
      ? "uwp"
      : "msix";

    return {
      appType,
      packageIdentity,
      derivedName: humanizeSegment(meaningful),
    };
  }

  // 3. Win32 KnownFolder GUID path or executable/ProgID AUMID (never executed!)
  if (GUID_PREFIX_RE.test(aumid) || /[\\/]/.test(aumid) || /\.exe$/i.test(aumid)) {
    const withoutGuid = aumid.replace(GUID_PREFIX_RE, "");
    const parts = withoutGuid.split(/[\\/]/).filter(Boolean);
    const exeName = parts[parts.length - 1] ?? withoutGuid;
    return {
      appType: "win32",
      derivedName: humanizeSegment(exeName),
    };
  }

  // 4. Dotted Win32 / Squirrel / Electron AUMID (e.g., com.squirrel.Slack.Slack)
  if (aumid.includes(".")) {
    const parts = aumid.split(".").filter(Boolean);
    const candidate = parts[parts.length - 1] ?? aumid;
    return {
      appType: "win32",
      derivedName: humanizeSegment(candidate),
    };
  }

  return {
    appType: "win32",
    derivedName: humanizeSegment(aumid),
  };
}

export class WindowsAppIdentityResolver {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;

  constructor(options?: { maxEntries?: number; ttlMs?: number }) {
    this.maxEntries = options?.maxEntries ?? DEFAULT_CACHE_MAX_ENTRIES;
    this.ttlMs = options?.ttlMs ?? DEFAULT_CACHE_TTL_MS;
  }

  private buildCacheKey(
    aumid?: string,
    packageIdentity?: string,
    rawApp?: string,
  ): string | null {
    if (aumid) return `aumid:${aumid.toLowerCase()}`;
    if (packageIdentity) return `pkg:${packageIdentity.toLowerCase()}`;
    if (rawApp) return `app:${rawApp.toLowerCase()}`;
    return null;
  }

  private setCache(key: string, metadata: ResolvedAppMetadata, now: number): void {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    }
    this.cache.set(key, { metadata, cachedAt: now });
    while (this.cache.size > this.maxEntries) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) {
        this.cache.delete(oldest);
      } else {
        break;
      }
    }
  }

  public getCacheSize(): number {
    return this.cache.size;
  }

  public getDetectedApps(): Array<{
    appId: string;
    displayName: string;
    appType: WindowsAppType;
    packageIdentity?: string;
    aumid?: string;
  }> {
    return Array.from(this.cache.values()).map(({ metadata }) => ({
      appId: metadata.appId,
      displayName: metadata.displayName,
      appType: metadata.appType,
      packageIdentity: metadata.packageIdentity,
      aumid: metadata.aumid,
    }));
  }

  public clearCache(): void {
    this.cache.clear();
  }

  public resolve(
    input: RawAppIdentityInput,
    now = Date.now(),
  ): ResolvedAppMetadata {
    const rawApp = cleanString(input.app, 120);
    const aumid = cleanString(input.aumid, 256);
    const explicitAppId = cleanString(input.appId, 256);
    const explicitPackageId = cleanString(input.packageIdentity, 160);
    const explicitIcon = sanitizeSafeIcon(input.icon);
    const explicitAccent = sanitizeHexColor(input.accentColor);
    const explicitTypeRaw = cleanString(input.appType, 24)?.toLowerCase();
    const explicitType: WindowsAppType | undefined =
      explicitTypeRaw === "win32" ||
      explicitTypeRaw === "uwp" ||
      explicitTypeRaw === "msix" ||
      explicitTypeRaw === "pwa" ||
      explicitTypeRaw === "unknown"
        ? explicitTypeRaw
        : undefined;

    const cacheKey = this.buildCacheKey(aumid, explicitPackageId, rawApp);
    const existing = cacheKey ? this.cache.get(cacheKey) : undefined;
    if (existing && now - existing.cachedAt <= this.ttlMs) {
      const merged: ResolvedAppMetadata = {
        ...existing.metadata,
        displayName:
          rawApp && !looksLikeRawIdentifier(rawApp, aumid)
            ? rawApp
            : existing.metadata.displayName,
        icon: explicitIcon ?? existing.metadata.icon,
        accentColor: explicitAccent ?? existing.metadata.accentColor,
      };
      if (cacheKey) {
        this.setCache(cacheKey, merged, now);
      }
      return merged;
    }

    const aumidInfo = aumid ? inferFromAumid(aumid) : undefined;
    const packageIdentity = explicitPackageId ?? aumidInfo?.packageIdentity;
    const appType: WindowsAppType =
      explicitType ??
      aumidInfo?.appType ??
      (packageIdentity ? "msix" : rawApp ? "win32" : "unknown");

    let displayName = rawApp;
    let resolvedFrom: ResolvedAppMetadata["resolvedFrom"] = "fallback";

    if (displayName && !looksLikeRawIdentifier(displayName, aumid)) {
      resolvedFrom = aumid || explicitIcon ? "winrt" : "fallback";
    } else if (aumidInfo?.derivedName) {
      displayName = aumidInfo.derivedName;
      resolvedFrom = "aumid";
    } else if (packageIdentity) {
      displayName = humanizeSegment(
        packageIdentity.replace(/_[a-z0-9]{13}$/i, ""),
      );
      resolvedFrom = "aumid";
    } else {
      displayName = "Windows App";
      resolvedFrom = "fallback";
    }

    const appId = explicitAppId ?? aumid ?? packageIdentity ?? displayName;

    const metadata: ResolvedAppMetadata = {
      displayName: displayName.slice(0, 80),
      appId,
      aumid,
      packageIdentity,
      appType,
      icon: explicitIcon,
      accentColor: explicitAccent ?? GENERIC_FALLBACK_COLOR,
      resolvedFrom,
    };

    if (cacheKey) {
      this.setCache(cacheKey, metadata, now);
    }

    return metadata;
  }
}

export const sharedWindowsAppIdentityResolver =
  new WindowsAppIdentityResolver();
