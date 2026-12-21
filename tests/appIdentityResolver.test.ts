import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { WindowsAppIdentityResolver } from "../electron/appIdentityResolver";
import { resolveAppVisualIdentity } from "../src/lib/notifications";

describe("Dynamic Windows App Identity Resolver", () => {
  it("resolves UWP and MSIX applications from PackageFamilyName AUMIDs", () => {
    const resolver = new WindowsAppIdentityResolver();

    const uwp = resolver.resolve({
      app: "Microsoft.Windows.Photos_8wekyb3d8bbwe!App",
      aumid: "Microsoft.Windows.Photos_8wekyb3d8bbwe!App",
      icon: "data:image/png;base64,iVBORw0KGgo=",
      accentColor: "#2563EB",
    });

    assert.equal(uwp.displayName, "Windows Photos");
    assert.equal(uwp.packageIdentity, "Microsoft.Windows.Photos_8wekyb3d8bbwe");
    assert.equal(uwp.appType, "uwp");
    assert.equal(uwp.accentColor, "#2563EB");
    assert.equal(uwp.icon, "data:image/png;base64,iVBORw0KGgo=");

    const msix = resolver.resolve({
      app: "Notion Labs",
      aumid: "Notion.Desktop_4w2g8n7s8abc1!Notion",
    });

    assert.equal(msix.displayName, "Notion Labs");
    assert.equal(msix.packageIdentity, "Notion.Desktop_4w2g8n7s8abc1");
    assert.equal(msix.appType, "msix");
    assert.equal(msix.resolvedFrom, "winrt");
  });

  it("resolves Win32 KnownFolder AUMIDs and PWA AUMIDs without executing paths", () => {
    const resolver = new WindowsAppIdentityResolver();

    const win32 = resolver.resolve({
      app: "{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe",
      aumid:
        "{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe",
    });

    assert.equal(win32.appType, "win32");
    assert.equal(win32.displayName, "Powershell");
    assert.equal(win32.packageIdentity, undefined);

    const pwa = resolver.resolve({
      app: "Linear Web",
      aumid: "Microsoft.MicrosoftEdge.Stable_8wekyb3d8bbwe!_crx_abcdef123456",
    });

    assert.equal(pwa.appType, "pwa");
    assert.equal(pwa.displayName, "Linear Web");
    assert.equal(
      pwa.packageIdentity,
      "Microsoft.MicrosoftEdge.Stable_8wekyb3d8bbwe",
    );
  });

  it("caches resolved metadata and merges richer icon/accent updates", () => {
    const resolver = new WindowsAppIdentityResolver({ maxEntries: 10 });

    const first = resolver.resolve(
      {
        app: "CustomTool",
        aumid: "Vendor.CustomTool_1a2b3c4d5e6f7!App",
      },
      1_000,
    );
    assert.equal(resolver.getCacheSize(), 1);
    assert.equal(first.icon, undefined);

    const second = resolver.resolve(
      {
        app: "CustomTool",
        aumid: "Vendor.CustomTool_1a2b3c4d5e6f7!App",
        icon: "data:image/png;base64,AAAA",
        accentColor: "#10B981",
      },
      2_000,
    );
    assert.equal(resolver.getCacheSize(), 1);
    assert.equal(second.icon, "data:image/png;base64,AAAA");
    assert.equal(second.accentColor, "#10B981");
  });

  it("provides a generic fallback and rejects unsafe icon URLs or colors", () => {
    const resolver = new WindowsAppIdentityResolver();

    const unsafe = resolver.resolve({
      app: "",
      icon: "file:///C:/Windows/System32/calc.exe",
      accentColor: "javascript:alert(1)",
    });

    assert.equal(unsafe.displayName, "Windows App");
    assert.equal(unsafe.appType, "unknown");
    assert.equal(unsafe.icon, undefined);
    assert.match(unsafe.accentColor ?? "", /^#[0-9A-F]{6}$/i);

    const visual = resolveAppVisualIdentity("UnlistedApp", "general", "#14B8A6");
    assert.equal(visual.color, "#14B8A6");
  });
});
