import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SystemEventEngine } from "../electron/systemEvents/engine";
import type {
  ProviderAvailability,
  SystemEventPayload,
  SystemEventProvider,
} from "../electron/systemEvents/types";

describe("Modular Windows System Event Engine", () => {
  it("registers independent providers, isolates failures, and routes events", () => {
    const engine = new SystemEventEngine();
    const received: SystemEventPayload[] = [];

    const workingProvider: SystemEventProvider = {
      id: "audio",
      name: "Audio Provider",
      start(emit) {
        emit({
          provider: "audio",
          kind: "audio",
          title: "Volume Output",
          subtitle: "Master Audio Windows",
          percent: 48,
          muted: false,
        });
      },
      stop() {},
      getAvailability(): ProviderAvailability {
        return {
          id: "audio",
          name: "Audio Provider",
          available: true,
          mode: "event-driven",
          reason: "OK",
        };
      },
    };

    const failingProvider: SystemEventProvider = {
      id: "bluetooth",
      name: "Bluetooth Provider",
      start() {
        throw new Error("No Bluetooth adapter");
      },
      stop() {},
      getAvailability(): ProviderAvailability {
        return {
          id: "bluetooth",
          name: "Bluetooth Provider",
          available: false,
          mode: "unsupported",
          reason: "Not started",
        };
      },
    };

    engine.register(workingProvider);
    engine.register(failingProvider);
    engine.start((evt) => received.push(evt));

    assert.equal(received.length, 1);
    assert.equal(received[0].kind, "audio");
    assert.equal(received[0].percent, 48);

    const avails = engine.getAvailabilities();
    assert.equal(avails.length, 2);
    const bt = avails.find((a) => a.id === "bluetooth");
    assert.equal(bt?.available, false);
    assert.equal(bt?.mode, "unsupported");
    assert.equal(bt?.reason, "No Bluetooth adapter");

    engine.stop();
  });

  it("supports external availability updates and indeterminate download events", () => {
    const engine = new SystemEventEngine();
    const received: SystemEventPayload[] = [];

    engine.start((evt) => received.push(evt));
    engine.updateExternalAvailability({
      id: "usb",
      name: "USB",
      available: true,
      mode: "event-driven",
      reason: "WM_DEVICECHANGE",
    });

    engine.emitExternalEvent({
      provider: "downloads",
      kind: "download",
      title: "Mengunduh File",
      subtitle: "installer.exe (12.4 MB)",
      indeterminate: true,
    });

    assert.equal(received.length, 1);
    assert.equal(received[0].indeterminate, true);
    assert.equal(received[0].percent, undefined);
    assert.equal(engine.getAvailabilities()[0].available, true);

    engine.stop();
  });
});
