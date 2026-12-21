import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluatePrivacyShieldInMain } from "../electron/privacyShield";
import { validateAndNormalizeNotification } from "../src/lib/notifications";
import type { PrivacySyncPayload, UniversalNotification } from "../src/types/aura";

function makeSensitiveNotif(
  overrides?: Partial<Parameters<typeof validateAndNormalizeNotification>[0]>,
): UniversalNotification {
  const res = validateAndNormalizeNotification({
    id: "priv-1",
    app: "BankingApp",
    appId: "com.bank.mobile_8wekyb3d8bbwe!App",
    aumid: "com.bank.mobile_8wekyb3d8bbwe!App",
    packageIdentity: "com.bank.mobile_8wekyb3d8bbwe",
    sender: "Security Desk",
    title: "OTP Code: 918273",
    subject: "Transfer Verification",
    body: "Your one-time verification code is 918273. Do not share.",
    image: "https://example.com/secret.png",
    source: "windows-native",
    ...overrides,
  });
  assert.equal(res.ok, true);
  if (!res.ok) throw new Error(res.error);
  return res.notification;
}

const BASE_PRIVACY: PrivacySyncPayload = {
  mode: "full",
  previousNonPresentationMode: "full",
  excludedApps: [],
  appModeOverrides: {},
  respectWindowsFocus: true,
};

describe("Aura Privacy Shield Regression Tests", () => {
  it("redacts sensitive notification fields in Private Mode before IPC to renderer", () => {
    const notif = makeSensitiveNotif();
    const res = evaluatePrivacyShieldInMain(notif, {
      privacy: { ...BASE_PRIVACY, mode: "private" },
      isScreenLocked: false,
      windowsFocusState: "accepts",
    });

    assert.equal(res.suppressed, false);
    assert.equal(res.redacted, true);
    assert.equal(res.effectiveMode, "private");
    const serialized = JSON.stringify(res.notification);
    assert.equal(serialized.includes("918273"), false);
    assert.equal(serialized.includes("Security Desk"), false);
    assert.equal(serialized.includes("Transfer Verification"), false);
    assert.equal(res.notification.image, undefined);
    assert.equal(res.notification.hasExplicitSender, false);
  });

  it("redacts content and sender in App Only mode while preserving app identity", () => {
    const notif = makeSensitiveNotif();
    const res = evaluatePrivacyShieldInMain(notif, {
      privacy: { ...BASE_PRIVACY, mode: "app" },
      isScreenLocked: false,
      windowsFocusState: "accepts",
    });

    assert.equal(res.suppressed, false);
    assert.equal(res.redacted, true);
    assert.equal(res.effectiveMode, "app");
    assert.equal(res.notification.app, "BankingApp");
    assert.equal(res.notification.title, "BankingApp");
    assert.equal(res.notification.body, "");
    assert.equal(JSON.stringify(res.notification).includes("918273"), false);
  });

  it("suppresses notifications during Presentation Mode, Screen Lock, and Windows Quiet Time", () => {
    const notif = makeSensitiveNotif();

    const pres = evaluatePrivacyShieldInMain(notif, {
      privacy: { ...BASE_PRIVACY, mode: "presentation" },
      isScreenLocked: false,
      windowsFocusState: "accepts",
    });
    assert.equal(pres.suppressed, true);
    assert.equal(pres.reason, "presentation_mode");

    const locked = evaluatePrivacyShieldInMain(notif, {
      privacy: BASE_PRIVACY,
      isScreenLocked: true,
      windowsFocusState: "accepts",
    });
    assert.equal(locked.suppressed, true);
    assert.equal(locked.reason, "screen_locked");

    const dnd = evaluatePrivacyShieldInMain(notif, {
      privacy: BASE_PRIVACY,
      isScreenLocked: false,
      windowsFocusState: "quiet_time",
    });
    assert.equal(dnd.suppressed, true);
    assert.equal(dnd.reason, "windows_focus_dnd");
  });

  it("enforces exclusion rules and per-app overrides using stable application identity", () => {
    const notif = makeSensitiveNotif();

    const excludedByPackage = evaluatePrivacyShieldInMain(notif, {
      privacy: {
        ...BASE_PRIVACY,
        excludedApps: ["com.bank.mobile_8wekyb3d8bbwe"],
      },
      isScreenLocked: false,
    });
    assert.equal(excludedByPackage.suppressed, true);
    assert.equal(excludedByPackage.reason, "app_excluded");

    const overriddenByAumid = evaluatePrivacyShieldInMain(notif, {
      privacy: {
        ...BASE_PRIVACY,
        mode: "full",
        appModeOverrides: {
          "com.bank.mobile_8wekyb3d8bbwe!app": "private",
        },
      },
      isScreenLocked: false,
    });
    assert.equal(overriddenByAumid.suppressed, false);
    assert.equal(overriddenByAumid.redacted, true);
    assert.equal(overriddenByAumid.effectiveMode, "private");
    assert.equal(
      JSON.stringify(overriddenByAumid.notification).includes("918273"),
      false,
    );
  });
});
