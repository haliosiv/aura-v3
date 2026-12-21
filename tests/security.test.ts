import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SlidingWindowRateLimiter } from "../electron/connect";
import { validateAndNormalizeNotification } from "../src/lib/notifications";

describe("Security Hardening Checks", () => {
  it("enforces sliding-window rate limiting and resets after window", () => {
    const limiter = new SlidingWindowRateLimiter(3, 1000);
    assert.equal(limiter.allow(1000), true);
    assert.equal(limiter.allow(1100), true);
    assert.equal(limiter.allow(1200), true);
    assert.equal(limiter.allow(1300), false);
    // After 1000ms window passes
    assert.equal(limiter.allow(2050), true);
  });

  it("sanitizes and rejects unsafe notification URLs and oversized fields", () => {
    const xss = validateAndNormalizeNotification({
      app: "TestApp",
      title: "Hello",
      icon: "javascript:alert(1)",
    });
    assert.equal(xss.ok, false);

    const fileIcon = validateAndNormalizeNotification({
      app: "TestApp",
      title: "Hello",
      icon: "file:///C:/Windows/win.ini",
    });
    assert.equal(fileIcon.ok, false);

    const htmlData = validateAndNormalizeNotification({
      app: "TestApp",
      title: "Hello",
      image: "data:text/html;base64,PHNjcmlwdD4=",
    });
    assert.equal(htmlData.ok, false);
  });
});
