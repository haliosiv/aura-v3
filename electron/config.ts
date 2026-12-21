import { app, safeStorage } from "electron";
import fs from "node:fs/promises";
import path from "node:path";
import type { AuraTheme, PrivacySyncPayload } from "../src/types/aura";

export interface PersistedAuraConfig {
  configVersion: number;
  theme: AuraTheme;
  privacy: PrivacySyncPayload;
  launchAtStartup?: boolean;
  onboardingCompleted?: boolean;
  bridgeToken?: string;
  bridgeTokenEncrypted?: string;
}

export const CURRENT_CONFIG_VERSION = 2;

export const DEFAULT_PERSISTED_CONFIG: PersistedAuraConfig = {
  configVersion: CURRENT_CONFIG_VERSION,
  theme: {
    preset: "aurora",
    material: "luminous-glass",
    background: "#080F19",
    border: {
      radius: 24,
      width: 1,
      opacity: 0.15,
    },
    glow: {
      enabled: true,
      color: "#438DFF",
      secondary: "#8B5CF6",
      intensity: 0.65,
      spread: 16,
      position: "bottom",
      animation: "auto",
      duration: 2400,
      cursorReactive: true,
    },
  },
  privacy: {
    mode: "full",
    previousNonPresentationMode: "full",
    excludedApps: [],
    appModeOverrides: {},
    respectWindowsFocus: true,
  },
  launchAtStartup: false,
  onboardingCompleted: false,
};

const SAVE_DEBOUNCE_MS = 300;

let saveTimer: NodeJS.Timeout | undefined;
let pendingConfig: PersistedAuraConfig | null = null;
let writeQueue: Promise<void> = Promise.resolve();

export function getConfigFilePath(): string {
  return path.join(app.getPath("userData"), "aura-config.json");
}

function mergeWithDefaults(raw: unknown): PersistedAuraConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return structuredClone(DEFAULT_PERSISTED_CONFIG);
  }

  const obj = raw as Record<string, unknown>;
  const rawTheme =
    obj.theme && typeof obj.theme === "object" && !Array.isArray(obj.theme)
      ? (obj.theme as Partial<AuraTheme>)
      : {};
  const rawBorder =
    rawTheme.border && typeof rawTheme.border === "object"
      ? rawTheme.border
      : {};
  const rawGlow =
    rawTheme.glow && typeof rawTheme.glow === "object" ? rawTheme.glow : {};

  const rawPrivacy =
    obj.privacy &&
    typeof obj.privacy === "object" &&
    !Array.isArray(obj.privacy)
      ? (obj.privacy as Partial<PrivacySyncPayload>)
      : {};

  let bridgeToken =
    typeof obj.bridgeToken === "string" && obj.bridgeToken.trim().length > 0
      ? obj.bridgeToken.trim()
      : undefined;

  if (
    !bridgeToken &&
    typeof obj.bridgeTokenEncrypted === "string" &&
    obj.bridgeTokenEncrypted.trim().length > 0 &&
    safeStorage.isEncryptionAvailable()
  ) {
    try {
      bridgeToken = safeStorage
        .decryptString(Buffer.from(obj.bridgeTokenEncrypted.trim(), "base64"))
        .trim();
    } catch {
      bridgeToken = undefined;
    }
  }

  return {
    configVersion: CURRENT_CONFIG_VERSION,
    theme: {
      preset: rawTheme.preset ?? DEFAULT_PERSISTED_CONFIG.theme.preset,
      material: "luminous-glass",
      background:
        typeof rawTheme.background === "string"
          ? rawTheme.background
          : DEFAULT_PERSISTED_CONFIG.theme.background,
      border: {
        ...DEFAULT_PERSISTED_CONFIG.theme.border,
        ...rawBorder,
      },
      glow: {
        ...DEFAULT_PERSISTED_CONFIG.theme.glow,
        ...rawGlow,
      },
    },
    privacy: {
      mode: rawPrivacy.mode ?? DEFAULT_PERSISTED_CONFIG.privacy.mode,
      previousNonPresentationMode:
        rawPrivacy.previousNonPresentationMode ??
        DEFAULT_PERSISTED_CONFIG.privacy.previousNonPresentationMode,
      excludedApps: Array.isArray(rawPrivacy.excludedApps)
        ? rawPrivacy.excludedApps.filter(
            (item): item is string => typeof item === "string",
          )
        : [],
      appModeOverrides:
        rawPrivacy.appModeOverrides &&
        typeof rawPrivacy.appModeOverrides === "object" &&
        !Array.isArray(rawPrivacy.appModeOverrides)
          ? rawPrivacy.appModeOverrides
          : {},
      respectWindowsFocus:
        typeof rawPrivacy.respectWindowsFocus === "boolean"
          ? rawPrivacy.respectWindowsFocus
          : true,
    },
    launchAtStartup:
      typeof obj.launchAtStartup === "boolean"
        ? obj.launchAtStartup
        : DEFAULT_PERSISTED_CONFIG.launchAtStartup,
    onboardingCompleted:
      typeof obj.onboardingCompleted === "boolean"
        ? obj.onboardingCompleted
        : DEFAULT_PERSISTED_CONFIG.onboardingCompleted,
    ...(bridgeToken ? { bridgeToken } : {}),
  };
}

export async function loadAuraConfig(): Promise<PersistedAuraConfig> {
  const configPath = getConfigFilePath();
  try {
    const rawText = await fs.readFile(configPath, "utf8");
    const parsed = JSON.parse(rawText) as unknown;
    return mergeWithDefaults(parsed);
  } catch {
    return structuredClone(DEFAULT_PERSISTED_CONFIG);
  }
}

async function atomicWriteConfig(config: PersistedAuraConfig): Promise<void> {
  const configPath = getConfigFilePath();
  const dir = path.dirname(configPath);
  const tmpPath = `${configPath}.${process.pid}.tmp`;

  const configToWrite: PersistedAuraConfig = {
    configVersion: CURRENT_CONFIG_VERSION,
    theme: config.theme,
    privacy: config.privacy,
    launchAtStartup: Boolean(config.launchAtStartup),
    onboardingCompleted: Boolean(config.onboardingCompleted),
  };
  if (config.bridgeToken) {
    if (safeStorage.isEncryptionAvailable()) {
      configToWrite.bridgeTokenEncrypted = safeStorage
        .encryptString(config.bridgeToken)
        .toString("base64");
    } else {
      configToWrite.bridgeToken = config.bridgeToken;
    }
  }

  await fs.mkdir(dir, { recursive: true });
  const serialized = JSON.stringify(configToWrite, null, 2);
  await fs.writeFile(tmpPath, serialized, "utf8");
  await fs.rename(tmpPath, configPath);
}

function enqueueWrite(config: PersistedAuraConfig): Promise<void> {
  const snapshot = structuredClone(config);
  writeQueue = writeQueue
    .catch(() => {
      // Recover queue even if an earlier write failed
    })
    .then(() => atomicWriteConfig(snapshot));
  return writeQueue;
}

export function scheduleConfigSave(config: PersistedAuraConfig): void {
  pendingConfig = structuredClone(config);

  if (saveTimer !== undefined) {
    clearTimeout(saveTimer);
  }

  saveTimer = setTimeout(() => {
    saveTimer = undefined;
    const toWrite = pendingConfig;
    pendingConfig = null;
    if (toWrite) {
      void enqueueWrite(toWrite);
    }
  }, SAVE_DEBOUNCE_MS);
}

export async function flushPendingConfigSave(): Promise<void> {
  if (saveTimer !== undefined) {
    clearTimeout(saveTimer);
    saveTimer = undefined;
  }

  const toWrite = pendingConfig;
  pendingConfig = null;
  if (toWrite) {
    await enqueueWrite(toWrite);
  } else {
    await writeQueue.catch(() => {});
  }
}
