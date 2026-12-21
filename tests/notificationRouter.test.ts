import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  classifyNotification,
  groupNotificationsByApp,
  resolveNotificationRoute,
  type RoutingCurrentState,
} from "../src/lib/notificationRouter";
import { validateAndNormalizeNotification } from "../src/lib/notifications";
import type { UniversalNotification } from "../src/types/aura";

function makeNotif(
  input: Parameters<typeof validateAndNormalizeNotification>[0],
  now = 1_700_000_000_000,
): UniversalNotification {
  const res = validateAndNormalizeNotification(input, { now });
  assert.equal(res.ok, true);
  if (!res.ok) throw new Error(res.error);
  return res.notification;
}

const IDLE_STATE: RoutingCurrentState = {
  activeMode: "idle",
  mediaExpanded: false,
  activeMessage: null,
  notifications: [],
  lastMessageAt: 0,
  lastTransitionAt: 0,
  returnModeAfterDismiss: null,
};

describe("Intelligent Notification Routing System", () => {
  it("classifies notifications into all 8 categories with conservative fallback", () => {
    assert.equal(
      classifyNotification(
        makeNotif({ app: "ChatApp", title: "New DM", category: "message" }),
      ),
      "communication",
    );
    assert.equal(
      classifyNotification(
        makeNotif({ app: "Mail", title: "Invoice", category: "email" }),
      ),
      "email",
    );
    assert.equal(
      classifyNotification(
        makeNotif({
          app: "Windows",
          title: "Disk space low",
          category: "system",
        }),
      ),
      "system-alert",
    );
    assert.equal(
      classifyNotification(
        makeNotif({
          app: "Windows Security",
          title: "Sign-in attempt blocked",
          body: "Review 2FA alert",
        }),
      ),
      "security-alert",
    );
    assert.equal(
      classifyNotification(
        makeNotif({
          app: "Browser",
          title: "archive.zip",
          progress: { value: 45, max: 100 },
        }),
      ),
      "download-progress",
    );
    assert.equal(
      classifyNotification(
        makeNotif({
          app: "Tasks",
          title: "Reminder: Submit report",
        }),
      ),
      "reminder",
    );
    assert.equal(
      classifyNotification(
        makeNotif({
          app: "Calendar",
          title: "Design Sync",
          category: "calendar",
        }),
      ),
      "calendar",
    );
    assert.equal(
      classifyNotification(
        makeNotif({
          app: "UnknownTool",
          title: "Operation finished",
        }),
      ),
      "general",
    );
  });

  it("routes progress notifications to system only when real progress is provided", () => {
    const withProgress = makeNotif({
      app: "Updater",
      title: "Downloading patch",
      progress: { value: 60, max: 100 },
    });
    const decisionSys = resolveNotificationRoute(withProgress, IDLE_STATE, {
      now: 10_000,
    });
    assert.equal(decisionSys.targetArchetype, "system");
    assert.equal(withProgress.hasExplicitSender, false);
    assert.equal(withProgress.hasExplicitPriority, false);

    // Without progress percentage, never invent one -> route to message
    const withoutProgress = makeNotif({
      app: "Updater",
      title: "Download ready",
      category: "system",
    });
    const decisionMsg = resolveNotificationRoute(withoutProgress, IDLE_STATE, {
      now: 10_000,
    });
    assert.equal(decisionMsg.targetArchetype, "message");
    assert.equal(withoutProgress.progress, undefined);
  });

  it("protects active urgent notifications and preserves interrupted media state", () => {
    const urgent = makeNotif({
      app: "Security",
      title: "Unauthorized login",
      priority: "urgent",
    });
    const low = makeNotif({
      app: "News",
      title: "Daily digest",
      priority: "low",
    });

    const urgentActiveState: RoutingCurrentState = {
      ...IDLE_STATE,
      activeMode: "message",
      activeMessage: urgent,
      notifications: [urgent],
      lastMessageAt: 10_000,
      lastTransitionAt: 10_000,
    };

    const deferred = resolveNotificationRoute(low, urgentActiveState, {
      now: 12_000,
    });
    assert.equal(deferred.deferredToQueue, true);
    assert.equal(deferred.shouldPulseAnimation, false);
    assert.equal(deferred.nextNotifications.length, 2);

    const mediaState: RoutingCurrentState = {
      ...IDLE_STATE,
      activeMode: "media",
    };
    const overMedia = resolveNotificationRoute(low, mediaState, {
      now: 20_000,
      policy: {
        autoDismissByCategory: {
          ...{
            communication: 9000,
            email: 9000,
            "system-alert": 10000,
            "security-alert": 12000,
            "download-progress": 8000,
            reminder: 10000,
            calendar: 10000,
            general: 5000,
          },
        },
      },
    });
    assert.equal(overMedia.returnModeAfterDismiss, "media");
    assert.equal(overMedia.autoDismissMs, 3500); // 5000 * 0.7 (low priority)
  });

  it("applies burst grouping, burst protection, and app-identity grouping", () => {
    const first = makeNotif({
      id: "b1",
      app: "Slack",
      aumid: "com.slack.Desktop",
      title: "Message 1",
    });
    const second = makeNotif({
      id: "b2",
      app: "Slack",
      aumid: "com.slack.Desktop",
      title: "Message 2",
    });
    const third = makeNotif({
      id: "b3",
      app: "Mail",
      aumid: "com.mail.App",
      title: "Invoice",
      category: "email",
    });

    const afterFirst: RoutingCurrentState = {
      ...IDLE_STATE,
      activeMode: "message",
      activeMessage: first,
      notifications: [first],
      lastMessageAt: 10_000,
      lastTransitionAt: 10_000,
    };

    // Within 250ms burstProtectionMs -> grouped into stack, animation pulse suppressed
    const floodDecision = resolveNotificationRoute(second, afterFirst, {
      now: 10_100,
    });
    assert.equal(floodDecision.targetArchetype, "stack");
    assert.equal(floodDecision.shouldPulseAnimation, false);
    assert.equal(floodDecision.shouldTriggerGlowBurst, false);

    const grouped = groupNotificationsByApp([first, second, third]);
    assert.equal(grouped["com.slack.desktop"].length, 2);
    assert.equal(grouped["com.mail.app"].length, 1);
  });
});
