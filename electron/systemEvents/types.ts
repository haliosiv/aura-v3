export type SystemEventProviderId =
  | "battery"
  | "audio"
  | "bluetooth"
  | "network"
  | "usb"
  | "power"
  | "screen_lock"
  | "display"
  | "downloads";

export type SystemEventKind =
  | "charging"
  | "download"
  | "ai"
  | "success"
  | "audio"
  | "bluetooth"
  | "network"
  | "usb"
  | "display"
  | "power";

export interface ProviderAvailability {
  id: SystemEventProviderId;
  name: string;
  available: boolean;
  mode: "event-driven" | "hybrid" | "unsupported";
  reason: string;
}

export interface SystemEventPayload {
  provider: SystemEventProviderId;
  kind: SystemEventKind;
  title: string;
  subtitle: string;
  percent?: number;
  indeterminate?: boolean;
  muted?: boolean;
  autoDismissMs?: number;
}

export interface SystemEventProvider {
  readonly id: SystemEventProviderId;
  readonly name: string;
  start(
    emit: (event: SystemEventPayload) => void,
    onAvailabilityChange: (availability: ProviderAvailability) => void,
  ): void;
  stop(): void;
  getAvailability(): ProviderAvailability;
}
