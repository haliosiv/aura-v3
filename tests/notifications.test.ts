import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  insertBoundedNotification,
  NotificationDeduplicator,
  resolveAppVisualIdentity,
  validateAndNormalizeNotification,
} from "../src/lib/notifications";

describe("Universal Notification Engine", () => {
  it("normalizes legacy Aura Connect payloads with backward compatibility", () => {
    const res = validateAndNormalizeNotification(
      {
        type: "notification",
        app: "wa",
        sender: "Raka Pratama",
        subject: "Tim Desain Aura",
        preview: "Review siap",
        body: "Review siap di Figma",
      },
      { defaultSource: "http-bridge", now: 1_700_000_000_000 },
    );

    assert.equal(res.ok, true);
    if (!res.ok) return;

    assert.equal(res.notification.app, "WhatsApp");
    assert.equal(res.notification.sender, "Raka Pratama");
    assert.equal(res.notification.title, "Tim Desain Aura");
    assert.equal(res.notification.body, "Review siap di Figma");
    assert.equal(res.notification.category, "message");
    assert.equal(res.notification.priority, "normal");
    assert.equal(res.notification.source, "http-bridge");
    assert.ok(res.notification.id.startsWith("notif-"));
  });

  it("supports arbitrary unknown applications, AUMID, progress, icons, Unicode, emojis, and multiline text", () => {
    const res = validateAndNormalizeNotification(
      {
        id: "win-toast-991",
        app: "Linear 🚀",
        aumid: "Linear.App_12345!Linear",
        title: "Issue #42 Assigned 🎯",
        body: "Halo tim 日本語\nBaris kedua dengan emoji 🔥\nBaris ketiga",
        sender: "Ayu",
        category: "alert",
        priority: "urgent",
        icon: "https://example.com/icon.png",
        image: "https://example.com/preview.webp",
        progress: {
          value: 72,
          max: 100,
          status: "Syncing",
        },
        source: "windows-native",
      },
      { now: 1_700_000_001_000 },
    );

    assert.equal(res.ok, true);
    if (!res.ok) return;

    assert.equal(res.notification.id, "win-toast-991");
    assert.equal(res.notification.app, "Linear 🚀");
    assert.equal(res.notification.aumid, "Linear.App_12345!Linear");
    assert.equal(res.notification.category, "alert");
    assert.equal(res.notification.priority, "urgent");
    assert.equal(res.notification.source, "windows-native");
    assert.equal(res.notification.progress?.value, 72);
    assert.equal(res.notification.progress?.status, "Syncing");
    assert.equal(res.notification.preview, "Halo tim 日本語");
    assert.ok(res.notification.body.includes("\nBaris kedua dengan emoji 🔥\n"));

    const identityA = resolveAppVisualIdentity("Linear 🚀", "alert");
    const identityB = resolveAppVisualIdentity("Linear 🚀", "alert");
    assert.deepEqual(identityA, identityB);
    assert.match(identityA.color, /^#[0-9A-F]{6}$/i);
  });

  it("supports title-only notifications with safe fallbacks", () => {
    const res = validateAndNormalizeNotification({
      app: "Google Calendar",
      title: "Standup Meeting in 5m",
      category: "calendar",
    });

    assert.equal(res.ok, true);
    if (!res.ok) return;

    assert.equal(res.notification.app, "Google Calendar");
    assert.equal(res.notification.title, "Standup Meeting in 5m");
    assert.equal(res.notification.sender, "Standup Meeting in 5m");
    assert.equal(res.notification.body, "");
    assert.equal(res.notification.preview, "Standup Meeting in 5m");
    assert.equal(res.notification.category, "calendar");
  });

  it("rejects malformed payloads and unsafe media URLs", () => {
    const cases: unknown[] = [
      null,
      [],
      "string",
      { sender: "NoApp", body: "Missing app" },
      { app: "   ", sender: "A", body: "B" },
      { app: "Slack" }, // missing title, sender, body, preview
      { app: "Slack", title: "Hi", priority: "critical" },
      { app: "Slack", title: "Hi", progress: "50%" },
      { app: "Slack", title: "Hi", progress: { value: -5 } },
      { app: "Slack", title: "Hi", icon: "javascript:alert(1)" },
      { app: "Slack", title: "Hi", image: "data:text/html;base64,PHNjcmlwdD4=" },
    ];

    for (const payload of cases) {
      const res = validateAndNormalizeNotification(payload);
      assert.equal(res.ok, false);
    }
  });

  it("detects duplicate notifications by ID and short-window content fingerprint", () => {
    const dedup = new NotificationDeduplicator({
      idTtlMs: 60_000,
      fingerprintTtlMs: 5_000,
      maxEntries: 10,
    });

    const first = validateAndNormalizeNotification(
      { id: "dup-1", app: "Slack", title: "Build Passed", body: "All green" },
      { now: 10_000 },
    );
    assert.equal(first.ok, true);
    if (!first.ok) return;

    assert.equal(dedup.isDuplicate(first.notification, 10_000), false);
    // Same ID -> duplicate
    assert.equal(dedup.isDuplicate(first.notification, 11_000), true);

    // Different ID, identical content within 5s -> duplicate
    const sameContent = validateAndNormalizeNotification(
      { id: "dup-2", app: "Slack", title: "Build Passed", body: "All green" },
      { now: 12_000 },
    );
    assert.equal(sameContent.ok, true);
    if (!sameContent.ok) return;
    assert.equal(dedup.isDuplicate(sameContent.notification, 12_000), true);

    // After fingerprint TTL expires (>5s), same content with new ID is accepted again
    assert.equal(dedup.isDuplicate(sameContent.notification, 16_000), false);
  });

  it("enforces bounded notification storage", () => {
    let list = [];
    for (let i = 1; i <= 30; i += 1) {
      const res = validateAndNormalizeNotification(
        { id: `item-${i}`, app: "CustomApp", title: `Msg ${i}` },
        { now: 1000 + i },
      );
      if (res.ok) {
        list = insertBoundedNotification(list, res.notification, 25);
      }
    }

    assert.equal(list.length, 25);
    assert.equal(list[0].id, "item-30");
    assert.equal(list[24].id, "item-6");
  });
});
