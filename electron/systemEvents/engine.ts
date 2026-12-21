import type {
  ProviderAvailability,
  SystemEventPayload,
  SystemEventProvider,
  SystemEventProviderId,
} from "./types";

export class SystemEventEngine {
  private readonly providers = new Map<
    SystemEventProviderId,
    SystemEventProvider
  >();
  private readonly availabilityMap = new Map<
    SystemEventProviderId,
    ProviderAvailability
  >();
  private started = false;
  private emitCallback: ((event: SystemEventPayload) => void) | null = null;
  private availabilityCallback:
    | ((list: ProviderAvailability[]) => void)
    | null = null;

  public register(provider: SystemEventProvider): void {
    this.providers.set(provider.id, provider);
    this.availabilityMap.set(provider.id, provider.getAvailability());
  }

  public start(
    onEvent: (event: SystemEventPayload) => void,
    onAvailability?: (list: ProviderAvailability[]) => void,
  ): void {
    if (this.started) return;
    this.started = true;
    this.emitCallback = onEvent;
    this.availabilityCallback = onAvailability ?? null;

    for (const provider of this.providers.values()) {
      try {
        provider.start(
          (evt) => {
            this.emitCallback?.(evt);
          },
          (avail) => {
            this.availabilityMap.set(avail.id, avail);
            this.availabilityCallback?.(this.getAvailabilities());
          },
        );
        this.availabilityMap.set(provider.id, provider.getAvailability());
      } catch (err) {
        this.availabilityMap.set(provider.id, {
          id: provider.id,
          name: provider.name,
          available: false,
          mode: "unsupported",
          reason:
            err instanceof Error ? err.message : "Gagal memulai provider.",
        });
      }
    }

    this.availabilityCallback?.(this.getAvailabilities());
  }

  public updateExternalAvailability(avail: ProviderAvailability): void {
    this.availabilityMap.set(avail.id, avail);
    this.availabilityCallback?.(this.getAvailabilities());
  }

  public emitExternalEvent(event: SystemEventPayload): void {
    if (!this.started) return;
    this.emitCallback?.(event);
  }

  public getAvailabilities(): ProviderAvailability[] {
    return Array.from(this.availabilityMap.values());
  }

  public stop(): void {
    if (!this.started) return;
    this.started = false;
    for (const provider of this.providers.values()) {
      try {
        provider.stop();
      } catch {
        // Ignore teardown errors per provider
      }
    }
    this.emitCallback = null;
    this.availabilityCallback = null;
  }
}
