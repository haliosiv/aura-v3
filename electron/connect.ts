import { app, BrowserWindow, powerMonitor } from "electron";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const BRIDGE_HOST = "127.0.0.1";
const BRIDGE_PORT = 47821;
const MAX_BODY_BYTES = 16 * 1024;
const PARTIAL_EXT_RE = /\.(crdownload|part|tmp)$/i;

export interface ConnectNotificationPayload {
  app: "WhatsApp" | "Gmail" | "Telegram" | "Discord";
  sender: string;
  subject?: string;
  preview?: string;
  body: string;
  timestamp?: string;
}

export interface ConnectMediaPayload {
  title: string;
  artist?: string;
  playing?: boolean;
  progress?: number;
  durationSec?: number;
  dominantColor?: string;
  secondaryColor?: string;
}

export interface ConnectSystemStatePayload {
  kind: "charging" | "download" | "ai" | "success";
  title?: string;
  subtitle?: string;
  percent?: number;
}

interface ActiveDownloadEntry {
  baseName: string;
  lastSize: number;
  percent: number;
  cleanupTimer?: NodeJS.Timeout;
}

let bridgeServer: http.Server | null = null;
let downloadsWatcher: fs.FSWatcher | null = null;
let powerListenersRegistered = false;
let onAcHandler: (() => void) | null = null;
let onBatteryHandler: (() => void) | null = null;

const activeDownloads = new Map<string, ActiveDownloadEntry>();

function sendToIsland(
  getWindow: () => BrowserWindow | null,
  channel: string,
  payload: unknown,
): void {
  const win = getWindow();
  if (!win || win.isDestroyed()) return;
  win.webContents.send(channel, payload);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isValidMessageApp(value: unknown): value is string {
  if (!isNonEmptyString(value)) return false;
  const lower = value.trim().toLowerCase();
  return (
    lower === "whatsapp" ||
    lower === "wa" ||
    lower === "gmail" ||
    lower === "mail" ||
    lower === "telegram" ||
    lower === "tg" ||
    lower === "discord"
  );
}

function normalizeMessageApp(
  value: string,
): ConnectNotificationPayload["app"] {
  const lower = value.trim().toLowerCase();
  if (lower === "gmail" || lower === "mail") return "Gmail";
  if (lower === "telegram" || lower === "tg") return "Telegram";
  if (lower === "discord") return "Discord";
  return "WhatsApp";
}

function tokensMatch(expected: string, provided: string): boolean {
  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

function setupPowerMonitor(getWindow: () => BrowserWindow | null): void {
  if (powerListenersRegistered) return;
  powerListenersRegistered = true;

  onAcHandler = () => {
    sendToIsland(getWindow, "aura:power-state", { onAc: true });
  };

  onBatteryHandler = () => {
    sendToIsland(getWindow, "aura:power-state", { onAc: false });
  };

  powerMonitor.on("on-ac", onAcHandler);
  powerMonitor.on("on-battery", onBatteryHandler);
}

function setupDownloadsWatcher(getWindow: () => BrowserWindow | null): void {
  let downloadsDir: string;
  try {
    downloadsDir = app.getPath("downloads");
    if (!fs.existsSync(downloadsDir)) return;
  } catch {
    return;
  }

  try {
    downloadsWatcher = fs.watch(
      downloadsDir,
      { persistent: false },
      (_eventType, rawFilename) => {
        if (!rawFilename) return;
        const filename = String(rawFilename);
        const fullPath = path.join(downloadsDir, filename);

        if (PARTIAL_EXT_RE.test(filename)) {
          const baseName = filename.replace(PARTIAL_EXT_RE, "");

          void fs.promises
            .stat(fullPath)
            .then((stats) => {
              const existing = activeDownloads.get(baseName);
              if (existing?.cleanupTimer) {
                clearTimeout(existing.cleanupTimer);
              }

              const nextPercent = existing
                ? stats.size > existing.lastSize
                  ? Math.min(96, existing.percent + 14)
                  : existing.percent
                : 18;

              const cleanupTimer = setTimeout(() => {
                activeDownloads.delete(baseName);
              }, 15_000);

              activeDownloads.set(baseName, {
                baseName,
                lastSize: stats.size,
                percent: nextPercent,
                cleanupTimer,
              });

              sendToIsland(getWindow, "aura:system-state", {
                kind: "download",
                title: "Mengunduh File",
                subtitle: baseName,
                percent: nextPercent,
              } satisfies ConnectSystemStatePayload);
            })
            .catch(() => {
              // File may have already finished renaming to its final name
            });
          return;
        }

        // Check if this completed file matches an active partial download
        const matchingKey = Array.from(activeDownloads.keys()).find(
          (baseName) =>
            filename === baseName || filename.startsWith(`${baseName}.`),
        );

        if (matchingKey && fs.existsSync(fullPath)) {
          const entry = activeDownloads.get(matchingKey);
          if (entry?.cleanupTimer) {
            clearTimeout(entry.cleanupTimer);
          }
          activeDownloads.delete(matchingKey);

          sendToIsland(getWindow, "aura:system-state", {
            kind: "success",
            title: "Unduhan Selesai",
            subtitle: filename,
            percent: 100,
          } satisfies ConnectSystemStatePayload);
        }
      },
    );

    downloadsWatcher.on("error", () => {
      // Ignore transient watcher errors on Windows
    });
  } catch {
    downloadsWatcher = null;
  }
}

function handleBridgeEvent(
  getWindow: () => BrowserWindow | null,
  body: Record<string, unknown>,
): { ok: true; forwarded: string } | { ok: false; error: string } {
  if (!isNonEmptyString(body.type)) {
    return { ok: false, error: "Field `type` wajib diisi." };
  }

  const eventType = body.type.trim().toLowerCase();

  if (eventType === "notification") {
    if (!isValidMessageApp(body.app)) {
      return {
        ok: false,
        error:
          "Field `app` wajib diisi (WhatsApp, Gmail, Telegram, atau Discord).",
      };
    }
    if (!isNonEmptyString(body.sender)) {
      return { ok: false, error: "Field `sender` wajib diisi." };
    }
    const hasBody = isNonEmptyString(body.body);
    const hasPreview = isNonEmptyString(body.preview);
    if (!hasBody && !hasPreview) {
      return { ok: false, error: "Field `body` atau `preview` wajib diisi." };
    }

    const messageBody = hasBody
      ? (body.body as string).trim()
      : (body.preview as string).trim();

    const payload: ConnectNotificationPayload = {
      app: normalizeMessageApp(body.app),
      sender: body.sender.trim(),
      subject: isNonEmptyString(body.subject) ? body.subject.trim() : undefined,
      preview: hasPreview ? (body.preview as string).trim() : messageBody,
      body: messageBody,
      timestamp: isNonEmptyString(body.timestamp)
        ? body.timestamp.trim()
        : "Baru saja",
    };

    sendToIsland(getWindow, "aura:notification", payload);
    return { ok: true, forwarded: "notification" };
  }

  if (eventType === "media") {
    if (!isNonEmptyString(body.title)) {
      return { ok: false, error: "Field `title` wajib diisi untuk event media." };
    }
    if (body.playing !== undefined && typeof body.playing !== "boolean") {
      return { ok: false, error: "Field `playing` harus boolean." };
    }
    if (
      body.progress !== undefined &&
      (typeof body.progress !== "number" ||
        !Number.isFinite(body.progress) ||
        body.progress < 0 ||
        body.progress > 100)
    ) {
      return { ok: false, error: "Field `progress` harus angka 0-100." };
    }
    if (
      body.durationSec !== undefined &&
      (typeof body.durationSec !== "number" ||
        !Number.isFinite(body.durationSec) ||
        body.durationSec <= 0)
    ) {
      return { ok: false, error: "Field `durationSec` harus angka positif." };
    }

    const payload: ConnectMediaPayload = {
      title: body.title.trim(),
      artist: isNonEmptyString(body.artist)
        ? body.artist.trim()
        : "Unknown Artist",
      playing: typeof body.playing === "boolean" ? body.playing : true,
      progress: typeof body.progress === "number" ? body.progress : undefined,
      durationSec:
        typeof body.durationSec === "number" ? body.durationSec : undefined,
      dominantColor: isNonEmptyString(body.dominantColor)
        ? body.dominantColor.trim()
        : undefined,
      secondaryColor: isNonEmptyString(body.secondaryColor)
        ? body.secondaryColor.trim()
        : undefined,
    };

    sendToIsland(getWindow, "aura:media-update", payload);
    return { ok: true, forwarded: "media" };
  }

  if (eventType === "ai") {
    const statusText = isNonEmptyString(body.label)
      ? body.label.trim()
      : isNonEmptyString(body.status)
        ? body.status.trim()
        : isNonEmptyString(body.subtitle)
          ? body.subtitle.trim()
          : "";
    const titleText = isNonEmptyString(body.title) ? body.title.trim() : "";

    if (!statusText && !titleText) {
      return {
        ok: false,
        error: "Field `status`, `label`, atau `title` wajib diisi untuk event ai.",
      };
    }

    const payload: ConnectSystemStatePayload = {
      kind: "ai",
      title: titleText || "Aura AI",
      subtitle: statusText || "Memproses konteks...",
    };

    sendToIsland(getWindow, "aura:system-state", payload);
    return { ok: true, forwarded: "ai" };
  }

  if (
    eventType === "success" ||
    eventType === "download" ||
    eventType === "charging"
  ) {
    const titleText = isNonEmptyString(body.title) ? body.title.trim() : "";
    const subtitleText = isNonEmptyString(body.subtitle)
      ? body.subtitle.trim()
      : isNonEmptyString(body.label)
        ? body.label.trim()
        : "";
    const hasPercent =
      typeof body.percent === "number" &&
      Number.isFinite(body.percent) &&
      body.percent >= 0 &&
      body.percent <= 100;

    if (body.percent !== undefined && !hasPercent) {
      return { ok: false, error: "Field `percent` harus angka 0-100." };
    }

    if (eventType === "success" && !titleText && !subtitleText) {
      return {
        ok: false,
        error: "Field `title` atau `subtitle`/`label` wajib diisi untuk event success.",
      };
    }

    if (
      (eventType === "download" || eventType === "charging") &&
      !hasPercent &&
      !titleText &&
      !subtitleText
    ) {
      return {
        ok: false,
        error: `Field \`percent\` atau \`title\` wajib diisi untuk event ${eventType}.`,
      };
    }

    const payload: ConnectSystemStatePayload = {
      kind: eventType,
      title: titleText || undefined,
      subtitle: subtitleText || undefined,
      percent: hasPercent ? (body.percent as number) : undefined,
    };

    sendToIsland(getWindow, "aura:system-state", payload);
    return { ok: true, forwarded: eventType };
  }

  return {
    ok: false,
    error:
      "Unsupported event type. Expected: notification | media | ai | success | download | charging",
  };
}

function setCorsHeaders(
  req: http.IncomingMessage,
  res: http.ServerResponse,
): void {
  const origin = req.headers.origin;
  const allowOrigin =
    origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
      ? origin
      : "http://127.0.0.1";

  res.setHeader("Access-Control-Allow-Origin", allowOrigin);
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Aura-Token");
}

function setupLocalEventBridge(
  getWindow: () => BrowserWindow | null,
  getBridgeToken: () => string | undefined,
): void {
  if (bridgeServer) return;

  bridgeServer = http.createServer((req, res) => {
    setCorsHeaders(req, res);

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const requestPath = (req.url ?? "/").split("?")[0];

    if (req.method === "GET" && requestPath === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          ok: true,
          service: "aura-connect",
          host: BRIDGE_HOST,
          port: BRIDGE_PORT,
        }),
      );
      return;
    }

    if (req.method === "POST" && requestPath === "/event") {
      const expectedToken = getBridgeToken();
      if (expectedToken) {
        const headerVal = req.headers["x-aura-token"];
        const providedToken = Array.isArray(headerVal)
          ? headerVal[0]
          : headerVal;
        if (!providedToken || !tokensMatch(expectedToken, providedToken)) {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              ok: false,
              error: "Unauthorized: invalid or missing X-Aura-Token",
            }),
          );
          req.resume();
          return;
        }
      }

      const contentLengthHeader = req.headers["content-length"];
      if (contentLengthHeader) {
        const declaredLen = Number.parseInt(contentLengthHeader, 10);
        if (Number.isFinite(declaredLen) && declaredLen > MAX_BODY_BYTES) {
          res.writeHead(413, {
            "Content-Type": "application/json",
            Connection: "close",
          });
          res.end(
            JSON.stringify({
              ok: false,
              error: "Payload too large (max 16 KB)",
            }),
            () => req.destroy(),
          );
          return;
        }
      }

      let totalBytes = 0;
      const chunks: Buffer[] = [];
      let aborted = false;

      req.on("data", (chunk: Buffer) => {
        if (aborted) return;
        totalBytes += chunk.length;
        if (totalBytes > MAX_BODY_BYTES) {
          aborted = true;
          req.pause();
          res.writeHead(413, {
            "Content-Type": "application/json",
            Connection: "close",
          });
          res.end(
            JSON.stringify({
              ok: false,
              error: "Payload too large (max 16 KB)",
            }),
            () => req.destroy(),
          );
          return;
        }
        chunks.push(chunk);
      });

      req.on("end", () => {
        if (aborted) return;
        try {
          const raw = Buffer.concat(chunks).toString("utf8");
          const parsed = JSON.parse(raw) as unknown;
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(
              JSON.stringify({ ok: false, error: "JSON object required" }),
            );
            return;
          }

          const result = handleBridgeEvent(
            getWindow,
            parsed as Record<string, unknown>,
          );
          res.writeHead(result.ok ? 200 : 400, {
            "Content-Type": "application/json",
          });
          res.end(JSON.stringify(result));
        } catch {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: "Invalid JSON payload" }));
        }
      });
      return;
    }

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: false, error: "Not found" }));
  });

  bridgeServer.on("error", () => {
    // Keep app running even if port 47821 is already bound by another process
  });

  bridgeServer.listen(BRIDGE_PORT, BRIDGE_HOST);
}

export function startAuraConnect(
  getWindow: () => BrowserWindow | null,
  getBridgeToken: () => string | undefined = () => undefined,
): void {
  setupPowerMonitor(getWindow);
  setupDownloadsWatcher(getWindow);
  setupLocalEventBridge(getWindow, getBridgeToken);
}

export function stopAuraConnect(): void {
  if (onAcHandler) {
    powerMonitor.removeListener("on-ac", onAcHandler);
    onAcHandler = null;
  }
  if (onBatteryHandler) {
    powerMonitor.removeListener("on-battery", onBatteryHandler);
    onBatteryHandler = null;
  }
  powerListenersRegistered = false;

  if (downloadsWatcher) {
    downloadsWatcher.close();
    downloadsWatcher = null;
  }

  for (const entry of activeDownloads.values()) {
    if (entry.cleanupTimer) clearTimeout(entry.cleanupTimer);
  }
  activeDownloads.clear();

  if (bridgeServer) {
    bridgeServer.close();
    bridgeServer = null;
  }
}
