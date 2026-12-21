import { type BrowserWindow } from "electron";
import crypto from "node:crypto";
import http from "node:http";
import { validateAndNormalizeNotification } from "../src/lib/notifications";
import type { UniversalNotification } from "../src/types/aura";
import {
  evaluatePrivacyShieldInMain,
  type PrivacyEvaluationContext,
} from "./privacyShield";

const BRIDGE_HOST = "127.0.0.1";
const BRIDGE_PORT = 47821;
const MAX_BODY_BYTES = 16 * 1024;
const RATE_LIMIT_MAX_REQUESTS = 60;
const RATE_LIMIT_WINDOW_MS = 10_000;

export class SlidingWindowRateLimiter {
  private readonly timestamps: number[] = [];
  private readonly maxRequests: number;
  private readonly windowMs: number;

  constructor(
    maxRequests = RATE_LIMIT_MAX_REQUESTS,
    windowMs = RATE_LIMIT_WINDOW_MS,
  ) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  public allow(now = Date.now()): boolean {
    while (
      this.timestamps.length > 0 &&
      now - this.timestamps[0] > this.windowMs
    ) {
      this.timestamps.shift();
    }
    if (this.timestamps.length >= this.maxRequests) {
      return false;
    }
    this.timestamps.push(now);
    return true;
  }

  public reset(): void {
    this.timestamps.length = 0;
  }
}

const bridgeRateLimiter = new SlidingWindowRateLimiter();

export type ConnectNotificationPayload = UniversalNotification;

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

let bridgeServer: http.Server | null = null;
let bridgeListening = false;
let bridgeLastEventAt: string | null = null;
let bridgeLastError: string | undefined;
let bridgeTokenRequired = false;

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

function tokensMatch(expected: string, provided: string): boolean {
  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

function handleBridgeEvent(
  getWindow: () => BrowserWindow | null,
  body: Record<string, unknown>,
  getPrivacyContext?: () => PrivacyEvaluationContext,
): { ok: true; forwarded: string } | { ok: false; error: string } {
  if (!isNonEmptyString(body.type)) {
    return { ok: false, error: "Field `type` wajib diisi." };
  }

  const eventType = body.type.trim().toLowerCase();

  if (eventType === "notification") {
    const validated = validateAndNormalizeNotification(body, {
      defaultSource: "http-bridge",
    });
    if (!validated.ok) {
      return { ok: false, error: validated.error };
    }

    const privacyContext = getPrivacyContext?.();
    const evaluated = privacyContext
      ? evaluatePrivacyShieldInMain(validated.notification, privacyContext)
      : { suppressed: false, notification: validated.notification };

    if (evaluated.suppressed) {
      bridgeLastEventAt = new Date().toISOString();
      return { ok: true, forwarded: "suppressed_by_privacy_shield" };
    }

    bridgeLastEventAt = new Date().toISOString();
    sendToIsland(getWindow, "aura:notification", evaluated.notification);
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
  getPrivacyContext?: () => PrivacyEvaluationContext,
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
      if (!bridgeRateLimiter.allow()) {
        res.writeHead(429, {
          "Content-Type": "application/json",
          "Retry-After": "10",
        });
        res.end(
          JSON.stringify({
            ok: false,
            error: "Rate limit exceeded on local bridge",
          }),
        );
        req.resume();
        return;
      }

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
            getPrivacyContext,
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

  bridgeServer.on("listening", () => {
    bridgeListening = true;
    bridgeLastError = undefined;
  });

  bridgeServer.on("error", (err) => {
    bridgeListening = false;
    bridgeLastError = err instanceof Error ? err.message : "Bridge error";
  });

  bridgeServer.listen(BRIDGE_PORT, BRIDGE_HOST);
}

export function startAuraConnect(
  getWindow: () => BrowserWindow | null,
  getBridgeToken: () => string | undefined = () => undefined,
  getPrivacyContext?: () => PrivacyEvaluationContext,
): void {
  bridgeTokenRequired = Boolean(getBridgeToken());
  setupLocalEventBridge(getWindow, getBridgeToken, getPrivacyContext);
}

export function stopAuraConnect(): void {
  bridgeListening = false;
  if (bridgeServer) {
    bridgeServer.close();
    bridgeServer = null;
  }
}

export function getBridgeStatus() {
  return {
    active: Boolean(bridgeServer && bridgeListening),
    host: BRIDGE_HOST,
    port: BRIDGE_PORT,
    tokenRequired: bridgeTokenRequired,
    lastEventAt: bridgeLastEventAt,
    lastError: bridgeLastError,
  };
}
