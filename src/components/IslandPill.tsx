import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bell, Sparkles } from "lucide-react";
import {
  getInitialConfig,
  openNotificationCenter,
  resetHoverZones,
  setZoneHovered,
  subscribeAuraEvents,
  syncNotificationHistoryToMain,
} from "../lib/aura";
import { resolveAppVisualIdentity } from "../lib/notifications";
import { useAuraStore } from "../store/useAuraStore";
import { usePrivacyStore } from "../store/usePrivacyStore";
import {
  AURA_PRESETS,
  hexToRgba,
  type GlowAnimationMode,
  useThemeStore,
} from "../store/useThemeStore";
import { SmartMessageIsland } from "./archetypes/SmartMessageIsland";
import { LiveMediaIsland } from "./archetypes/LiveMediaIsland";
import { SystemStateIsland } from "./archetypes/SystemStateIsland";
import { LuminousStackIsland } from "./archetypes/LuminousStackIsland";

type PillCssVars = CSSProperties & {
  "--glow-color": string;
  "--glow-secondary": string;
  "--glow-intensity": string;
  "--motion-duration": string;
  "--glass-bg": string;
  "--edge-border-width": string;
  "--edge-border-color": string;
};

const SLEEP_IDLE_DELAY_MS = 30_000;
const DIM_IDLE_DELAY_MS = 5_000;

interface BatteryManagerLike extends EventTarget {
  charging: boolean;
  level: number;
}

export function IslandPill() {
  const pillRef = useRef<HTMLDivElement | null>(null);
  const sleepTimerRef = useRef<number | undefined>(undefined);
  const dimTimerRef = useRef<number | undefined>(undefined);
  const [isHovered, setIsHovered] = useState(false);
  const [isDimmed, setIsDimmed] = useState(false);
  const [isSleeping, setIsSleeping] = useState(false);
  const [isDocHidden, setIsDocHidden] = useState(() =>
    typeof document !== "undefined" ? document.hidden : false,
  );

  const theme = useThemeStore((s) => s.theme);
  const burstId = useThemeStore((s) => s.burstId);
  const triggerGlowBurst = useThemeStore((s) => s.triggerGlowBurst);

  const activeMode = useAuraStore((s) => s.activeMode);
  const liquidPulseId = useAuraStore((s) => s.liquidPulseId);
  const presentationMode = useAuraStore((s) => s.presentationMode);
  const studioNotice = useAuraStore((s) => s.studioNotice);
  const activeMessage = useAuraStore((s) => s.activeMessage);
  const notifications = useAuraStore((s) => s.notifications);
  const mutedUntilByApp = useAuraStore((s) => s.mutedUntilByApp);
  const media = useAuraStore((s) => s.media);
  const systemState = useAuraStore((s) => s.systemState);
  const setPresentationMode = useAuraStore((s) => s.setPresentationMode);
  const setStudioNotice = useAuraStore((s) => s.setStudioNotice);
  const routeIncomingNotification = useAuraStore(
    (s) => s.routeIncomingNotification,
  );
  const removeNotificationById = useAuraStore(
    (s) => s.removeNotificationById,
  );
  const clearStack = useAuraStore((s) => s.clearStack);
  const muteMessageApp = useAuraStore((s) => s.muteMessageApp);
  const unmuteMessageApp = useAuraStore((s) => s.unmuteMessageApp);
  const previewStyleNotification = useAuraStore(
    (s) => s.previewStyleNotification,
  );
  const receiveBridgeMedia = useAuraStore((s) => s.receiveBridgeMedia);
  const receiveBridgeSystemState = useAuraStore(
    (s) => s.receiveBridgeSystemState,
  );
  const updateBatteryStatus = useAuraStore((s) => s.updateBatteryStatus);
  const cleanupTimers = useAuraStore((s) => s.cleanupTimers);

  const scheduleIdleSleep = useCallback(() => {
    if (sleepTimerRef.current !== undefined) {
      window.clearTimeout(sleepTimerRef.current);
      sleepTimerRef.current = undefined;
    }
    if (dimTimerRef.current !== undefined) {
      window.clearTimeout(dimTimerRef.current);
      dimTimerRef.current = undefined;
    }
    if (activeMode === "idle" && !presentationMode && !isHovered) {
      dimTimerRef.current = window.setTimeout(() => {
        dimTimerRef.current = undefined;
        setIsDimmed(true);
      }, DIM_IDLE_DELAY_MS);
      sleepTimerRef.current = window.setTimeout(() => {
        sleepTimerRef.current = undefined;
        setIsSleeping(true);
      }, SLEEP_IDLE_DELAY_MS);
    }
  }, [activeMode, isHovered, presentationMode]);

  const wakeIsland = useCallback(() => {
    setIsDimmed(false);
    setIsSleeping(false);
    scheduleIdleSleep();
  }, [scheduleIdleSleep]);

  useEffect(() => {
    if (activeMode !== "idle" || presentationMode || isHovered) {
      setIsDimmed(false);
      setIsSleeping(false);
    }
    scheduleIdleSleep();
    return () => {
      if (sleepTimerRef.current !== undefined) {
        window.clearTimeout(sleepTimerRef.current);
        sleepTimerRef.current = undefined;
      }
      if (dimTimerRef.current !== undefined) {
        window.clearTimeout(dimTimerRef.current);
        dimTimerRef.current = undefined;
      }
    };
  }, [activeMode, isHovered, presentationMode, scheduleIdleSleep]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      setIsDocHidden(document.hidden);
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  useEffect(() => {
    let studioTimer: number | undefined;
    let batteryRef: BatteryManagerLike | null = null;
    let mounted = true;

    const readBatteryPercent = () =>
      batteryRef ? Math.round(batteryRef.level * 100) : useAuraStore.getState().batteryPercent;

    const handleChargingChange = () => {
      if (!batteryRef) return;
      wakeIsland();
      updateBatteryStatus(Math.round(batteryRef.level * 100), true, batteryRef.charging);
    };

    const handleLevelChange = () => {
      if (!batteryRef) return;
      updateBatteryStatus(Math.round(batteryRef.level * 100), false);
    };

    const navWithBattery = navigator as Navigator & {
      getBattery?: () => Promise<BatteryManagerLike>;
    };

    void getInitialConfig().then((config) => {
      if (!mounted || !config) return;
      useThemeStore.getState().applyRemoteTheme(config.theme);
      usePrivacyStore.getState().applyRemotePrivacy(config.privacy);
      setPresentationMode(config.privacy.mode === "presentation");
    });

    if (typeof navWithBattery.getBattery === "function") {
      void navWithBattery
        .getBattery()
        .then((battery) => {
          if (!mounted) return;
          batteryRef = battery;
          updateBatteryStatus(Math.round(battery.level * 100), false);
          battery.addEventListener("chargingchange", handleChargingChange);
          battery.addEventListener("levelchange", handleLevelChange);
        })
        .catch(() => {
          // Battery Status API may be unavailable on some desktop configurations
        });
    }

    const unsubscribe = subscribeAuraEvents({
      onOpenStudio: () => {
        wakeIsland();
        setStudioNotice(true);
        triggerGlowBurst();
        if (studioTimer) window.clearTimeout(studioTimer);
        studioTimer = window.setTimeout(() => setStudioNotice(false), 2600);
      },
      onPresentationMode: (enabled) => {
        setPresentationMode(enabled);
        const privacyState = usePrivacyStore.getState();
        if (enabled) {
          privacyState.setPrivacyMode("presentation", false);
          setIsHovered(false);
          setIsSleeping(true);
          resetHoverZones();
        } else {
          if (privacyState.mode === "presentation") {
            privacyState.setPrivacyMode(
              privacyState.previousNonPresentationMode,
              false,
            );
          }
          wakeIsland();
        }
      },
      onThemeSynced: (remoteTheme) => {
        useThemeStore.getState().applyRemoteTheme(remoteTheme);
      },
      onPrivacySynced: (remotePrivacy) => {
        usePrivacyStore.getState().applyRemotePrivacy(remotePrivacy);
        setPresentationMode(remotePrivacy.mode === "presentation");
      },
      onBurstTriggered: () => {
        wakeIsland();
        triggerGlowBurst();
      },
      onStylePreview: ({ presetName, animationLabel }) => {
        wakeIsland();
        previewStyleNotification(presetName, animationLabel);
      },
      onNotification: (payload) => {
        wakeIsland();
        routeIncomingNotification(payload);
      },
      onNotificationRemoved: ({ id }) => {
        removeNotificationById(id);
      },
      onNotificationCenterAction: (action) => {
        if (action.type === "dismiss") {
          removeNotificationById(action.id);
        } else if (action.type === "clear") {
          clearStack();
        } else if (action.type === "mute") {
          muteMessageApp(action.app);
        } else if (action.type === "unmute") {
          unmuteMessageApp(action.app);
        }
      },
      onMediaUpdate: (payload) => {
        wakeIsland();
        receiveBridgeMedia(payload);
      },
      onSystemState: (payload) => {
        wakeIsland();
        receiveBridgeSystemState(payload);
      },
      onPowerState: ({ onAc }) => {
        wakeIsland();
        updateBatteryStatus(readBatteryPercent(), true, onAc);
      },
    });

    return () => {
      mounted = false;
      if (studioTimer) window.clearTimeout(studioTimer);
      if (batteryRef) {
        batteryRef.removeEventListener("chargingchange", handleChargingChange);
        batteryRef.removeEventListener("levelchange", handleLevelChange);
      }
      unsubscribe();
      cleanupTimers();
      resetHoverZones();
    };
  }, [
    cleanupTimers,
    clearStack,
    muteMessageApp,
    previewStyleNotification,
    receiveBridgeMedia,
    receiveBridgeSystemState,
    removeNotificationById,
    routeIncomingNotification,
    setPresentationMode,
    setStudioNotice,
    triggerGlowBurst,
    unmuteMessageApp,
    updateBatteryStatus,
    wakeIsland,
  ]);

  // Sync memory-only notification history to Main so Aura Notification Center stays live
  useEffect(() => {
    syncNotificationHistoryToMain({
      notifications,
      mutedUntilByApp,
    });
  }, [notifications, mutedUntilByApp]);

  const handleMouseEnter = () => {
    setIsHovered(true);
    wakeIsland();
    setZoneHovered("island", true);
  };

  const handleMouseLeave = () => {
    setIsHovered(false);
    setZoneHovered("island", false);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (isSleeping) {
      wakeIsland();
    }
    if (!theme.glow.cursorReactive || !theme.glow.enabled) return;
    const el = pillRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const xPct = Math.max(
      0,
      Math.min(100, ((event.clientX - rect.left) / rect.width) * 100),
    );
    const yPct = Math.max(
      0,
      Math.min(100, ((event.clientY - rect.top) / rect.height) * 100),
    );

    el.style.setProperty("--mx", `${xPct.toFixed(1)}%`);
    el.style.setProperty("--my", `${yPct.toFixed(1)}%`);
  };

  const handleIdleClick = () => {
    if (activeMode !== "idle") return;
    wakeIsland();
    triggerGlowBurst();
  };

  // Adaptive Glow Resolution
  const isAdaptiveAllowed =
    theme.preset === "aurora" && theme.glow.animation === "auto";

  let resolvedColor = theme.glow.color;
  let resolvedSecondary = theme.glow.secondary;
  let resolvedAnimation: GlowAnimationMode = theme.glow.animation;

  if (
    activeMode === "message" &&
    activeMessage &&
    !activeMessage.isStylePreview &&
    isAdaptiveAllowed
  ) {
    const accent = resolveAppVisualIdentity(
      activeMessage.app,
      activeMessage.category,
      activeMessage.accentColor,
    );
    resolvedColor = accent.color;
    resolvedSecondary = accent.secondary;
  } else if (activeMode === "media") {
    if (theme.preset === "aurora") {
      resolvedColor = media.dominantColor;
      resolvedSecondary = media.secondaryColor;
    }
    if (theme.glow.animation === "auto") {
      resolvedAnimation = media.isPlaying ? "audio" : "idle";
    }
  } else if (activeMode === "system") {
    if (systemState.kind === "charging") {
      resolvedColor = "#10B981";
      resolvedSecondary = "#34D399";
      resolvedAnimation = "breathing";
    } else if (systemState.kind === "download") {
      if (isAdaptiveAllowed) {
        resolvedColor = "#38BDF8";
        resolvedSecondary = "#6366F1";
      }
    } else if (systemState.kind === "ai") {
      resolvedAnimation = "orbital";
    } else if (systemState.kind === "success") {
      resolvedColor = "#10B981";
      resolvedSecondary = "#34D399";
    }
  } else if (activeMode === "stack" && isAdaptiveAllowed) {
    resolvedColor = "#60A5FA";
    resolvedSecondary = "#8B5CF6";
  }

  const glowEnabled = theme.glow.enabled;
  const gpuSuspended = presentationMode || isDocHidden;
  const animationsPaused =
    gpuSuspended ||
    isSleeping ||
    resolvedAnimation === "idle" ||
    (activeMode === "idle" && theme.glow.animation === "auto");

  const motionClass = glowEnabled
    ? `aura-motion-${resolvedAnimation}`
    : "aura-motion-idle";

  const activePreset = AURA_PRESETS[theme.preset];
  const isMinimizedLine =
    activeMode === "idle" && !isHovered && !studioNotice;

  const dynamicStyle: PillCssVars = {
    "--glow-color": resolvedColor,
    "--glow-secondary": resolvedSecondary,
    "--glow-intensity": glowEnabled ? String(theme.glow.intensity) : "0",
    "--motion-duration": `${theme.glow.duration}ms`,
    "--glass-bg": hexToRgba(theme.background, 0.86),
    "--edge-border-width": `${theme.border.width}px`,
    "--edge-border-color": isHovered
      ? `rgba(255, 255, 255, ${Math.min(0.28, theme.border.opacity + 0.08)})`
      : `rgba(255, 255, 255, ${theme.border.opacity})`,
    borderRadius: `${theme.border.radius}px`,
    boxShadow: glowEnabled
      ? [
          "inset 0 1px 0 rgba(255, 255, 255, 0.16)",
          "inset 0 -1px 0 rgba(255, 255, 255, 0.05)",
          "0 12px 32px rgba(0, 0, 0, 0.58)",
          `0 6px ${theme.glow.spread}px ${hexToRgba(
            resolvedColor,
            (isHovered ? 0.34 : 0.22) * theme.glow.intensity,
          )}`,
        ].join(", ")
      : undefined,
  };

  const innerGlowPlacement =
    theme.glow.position === "top"
      ? "inset-x-0 top-0 h-[78%] rotate-180"
      : theme.glow.position === "edge"
        ? "inset-0"
        : "inset-x-0 bottom-0 h-[78%]";

  const edgeLinePlacement =
    theme.glow.position === "top" ? "top-0" : "bottom-0";

  const isDownloadProgress =
    activeMode === "system" && systemState.kind === "download";

  return (
    <div className="relative flex flex-col items-center">
      {/* Hidden SVG Gooey Filter for Apple-like liquid droplet neck */}
      <svg
        width="0"
        height="0"
        aria-hidden="true"
        className="pointer-events-none absolute"
      >
        <defs>
          <filter id="aura-liquid-goo">
            <feGaussianBlur
              in="SourceGraphic"
              stdDeviation="6"
              result="blur"
            />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9"
              result="goo"
            />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
        </defs>
      </svg>

      {/* Liquid Top-Edge Anchor Neck (stretches from top bezel on notification entry) */}
      {!gpuSuspended && liquidPulseId > 0 && (
        <div
          key={`liquid-${liquidPulseId}`}
          aria-hidden="true"
          style={{ filter: "url(#aura-liquid-goo)" }}
          className="pointer-events-none absolute -top-4 left-1/2 z-0 flex -translate-x-1/2 flex-col items-center"
        >
          <motion.span
            initial={{ scaleX: 1.15, scaleY: 0.45, y: -4, opacity: 0.95 }}
            animate={{
              scaleX: [1.15, 0.72, 0.35],
              scaleY: [0.45, 1.55, 0.25],
              y: [-4, 5, 16],
              opacity: [0.95, 0.9, 0],
            }}
            transition={{ duration: 0.46, ease: [0.22, 1, 0.36, 1] }}
            className="block h-5 w-16 origin-top rounded-full"
            style={{
              background: `linear-gradient(180deg, ${hexToRgba(theme.background, 0.96)} 0%, ${hexToRgba(resolvedColor, 0.45)} 100%)`,
            }}
          />
        </div>
      )}

      <motion.div
        ref={pillRef}
        layout
        onClick={handleIdleClick}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onPointerMove={handlePointerMove}
        style={
          isMinimizedLine
            ? { transformOrigin: "top center" }
            : { ...dynamicStyle, transformOrigin: "top center" }
        }
        initial={{ opacity: 0, y: -14, scaleX: 0.84, scaleY: 0.72 }}
        animate={{
          opacity: 1,
          y: 0,
          scaleX: 1,
          scaleY: 1,
          scale: isHovered && activeMode === "idle" ? 1.02 : 1,
        }}
        transition={{
          layout: { type: "spring", stiffness: 295, damping: 22, mass: 0.92 },
          default: { type: "spring", stiffness: 320, damping: 24, mass: 0.9 },
        }}
        aria-label="Aura V3 Luminous Island"
        className={[
          isMinimizedLine
            ? "pointer-events-auto relative z-10 cursor-pointer px-6 pt-0 pb-3 outline-none"
            : "luminous-glass-shell pointer-events-auto relative z-10 pt-0 text-zinc-100 outline-none transition-[border-color,box-shadow] duration-200",
          !isMinimizedLine && activeMode === "idle" ? "cursor-pointer" : "",
          !isMinimizedLine ? motionClass : "",
          animationsPaused ? "aura-animations-paused" : "",
          isSleeping ? "aura-sleeping" : "",
          gpuSuspended ? "aura-gpu-suspended" : "",
        ].join(" ")}
      >
      {/* Layer 1: Ambient reflection */}
      {!isMinimizedLine && (
        <span
          aria-hidden="true"
          className="luminous-ambient-reflection pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
        />
      )}

      {/* Layer 3 (orbital mode): Conic-gradient perimeter ring */}
      {!isMinimizedLine && glowEnabled && resolvedAnimation === "orbital" && (
        <span
          aria-hidden="true"
          className="luminous-orbital-ring pointer-events-none absolute -inset-px overflow-hidden rounded-[inherit]"
        >
          <span className="luminous-orbital-spinner" />
        </span>
      )}

      {/* Layer 4: Inner glow gradient + cursor-reactive spotlight + edge hairline */}
      {!isMinimizedLine && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
        >
        {glowEnabled && (
          <>
            <span
              className={`luminous-inner-glow absolute ${innerGlowPlacement}`}
            />

            <span
              className="luminous-cursor-glow absolute inset-0"
              style={{
                opacity:
                  isHovered && theme.glow.cursorReactive
                    ? Math.min(1, 0.45 + theme.glow.intensity * 0.55)
                    : 0,
              }}
            />

            <span
              className={`luminous-edge-line absolute inset-x-3 h-[1.5px] origin-left rounded-full ${edgeLinePlacement}`}
              style={
                isDownloadProgress
                  ? {
                      animation: "none",
                      transform: `scaleX(${Math.max(0.05, systemState.percent / 100)})`,
                      transition: "transform 260ms ease-out",
                    }
                  : undefined
              }
            />
          </>
        )}

        {/* One-shot bottom ripple burst on triggerGlowBurst() */}
        {glowEnabled && burstId > 0 && !presentationMode && (
          <span key={burstId} className="absolute inset-0">
            <span className="luminous-burst-ripple absolute inset-x-0 bottom-0 h-full" />
            <span className="luminous-burst-edge absolute inset-x-2 bottom-0 h-[2px] rounded-full" />
          </span>
        )}
      </span>
      )}

      {/* Morphing Archetype Content */}
      <div className="relative z-10">
        <AnimatePresence mode="wait" initial={false}>
          {activeMode === "message" ? (
            <SmartMessageIsland key="archetype-message" />
          ) : activeMode === "media" ? (
            <LiveMediaIsland key="archetype-media" />
          ) : activeMode === "system" ? (
            <SystemStateIsland key="archetype-system" />
          ) : activeMode === "stack" ? (
            <LuminousStackIsland key="archetype-stack" />
          ) : isMinimizedLine ? (
            <motion.div
              key="archetype-minimized-line"
              layout
              initial={{ opacity: 0, scaleX: 0.75 }}
              animate={{
                opacity: isSleeping ? 0.14 : isDimmed ? 0.28 : 0.92,
                scaleX: 1,
              }}
              exit={{ opacity: 0, scaleX: 0.85 }}
              transition={{
                opacity: { duration: 0.3, ease: "linear" },
                default: { duration: 0.16, ease: [0.22, 1, 0.36, 1] },
              }}
              className="flex items-center justify-center"
              title="Arahkan kursor untuk membuka Aura V3"
            >
              <span
                className="block h-[4px] w-[104px] rounded-b-full border-x border-b border-white/20"
                style={{
                  background: `linear-gradient(90deg, ${resolvedColor}D9, ${resolvedSecondary}D9)`,
                  boxShadow: glowEnabled
                    ? `0 2px 10px ${hexToRgba(resolvedColor, 0.5)}`
                    : undefined,
                }}
              />
            </motion.div>
          ) : (
            <motion.div
              key="archetype-idle"
              layout
              initial={{ opacity: 0, scale: 0.9, filter: "blur(5px)" }}
              animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
              exit={{ opacity: 0, scale: 0.92, filter: "blur(4px)" }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="flex items-center gap-2.5 px-4 py-2"
            >
              <span className="relative flex h-2.5 w-2.5 items-center justify-center">
                <span
                  className={[
                    "absolute inline-flex h-full w-full rounded-full opacity-75",
                    isHovered ? "animate-ping" : "",
                  ].join(" ")}
                  style={{ backgroundColor: resolvedColor }}
                />
                <span
                  className="relative inline-flex h-2 w-2 rounded-full transition-colors duration-200"
                  style={{
                    backgroundColor: isHovered
                      ? resolvedColor
                      : resolvedSecondary,
                    boxShadow: glowEnabled
                      ? `0 0 8px ${resolvedColor}`
                      : undefined,
                  }}
                />
              </span>

              <span className="text-[13px] font-medium tracking-tight text-white/95">
                Aura V3
              </span>

              <span className="h-3 w-px bg-white/15" />

              <AnimatePresence mode="wait">
                {studioNotice ? (
                  <motion.span
                    key="studio"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    className="flex items-center gap-1 text-[11px] font-medium text-sky-300"
                  >
                    <Sparkles className="h-3 w-3" />
                    Aura Studio
                  </motion.span>
                ) : (
                  <motion.span
                    key="status"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    className="flex items-center gap-2 text-[11px] font-medium text-zinc-300/85 tabular-nums"
                  >
                    <span>{activePreset.name}</span>
                    {(isHovered || notifications.length > 0) && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openNotificationCenter();
                        }}
                        aria-label="Buka Pusat Notifikasi Aura"
                        title="Buka Pusat Notifikasi Aura"
                        className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-sky-200 transition-colors hover:bg-white/20 cursor-pointer"
                      >
                        <Bell className="h-2.5 w-2.5" />
                        {notifications.length > 0 && (
                          <span>{notifications.length}</span>
                        )}
                      </button>
                    )}
                  </motion.span>
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      </motion.div>
    </div>
  );
}
