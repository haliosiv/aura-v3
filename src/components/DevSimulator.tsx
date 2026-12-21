import { useEffect, useState, type RefObject } from "react";
import { motion, useDragControls } from "framer-motion";
import {
  ChevronDown,
  ChevronUp,
  FlaskConical,
  GripVertical,
  Shield,
  X,
  Zap,
} from "lucide-react";
import { setZoneHovered } from "../lib/aura";
import {
  type MessagePreviewLevel,
  type MessageSourceApp,
  type SystemStateKind,
  useAuraStore,
} from "../store/useAuraStore";
import {
  type PrivacyShieldMode,
  usePrivacyStore,
} from "../store/usePrivacyStore";
import {
  AURA_PRESETS,
  type GlowAnimationMode,
  type ThemePresetId,
  useThemeStore,
} from "../store/useThemeStore";

const PRESET_LIST = Object.values(AURA_PRESETS);
const MESSAGE_APPS: MessageSourceApp[] = [
  "WhatsApp",
  "Gmail",
  "Telegram",
  "Discord",
  "Slack",
];
const PRIVACY_MODES: PrivacyShieldMode[] = [
  "full",
  "sender",
  "app",
  "private",
  "presentation",
];
const ANIMATION_MODES: GlowAnimationMode[] = [
  "auto",
  "breathing",
  "wave",
  "orbital",
  "audio",
  "idle",
];

interface DevSimulatorProps {
  constraintsRef: RefObject<HTMLElement | null>;
}

export function DevSimulator({ constraintsRef }: DevSimulatorProps) {
  const [expanded, setExpanded] = useState(false);
  const [hidden, setHidden] = useState(false);
  const dragControls = useDragControls();

  const activeMode = useAuraStore((s) => s.activeMode);
  const messageLevel = useAuraStore((s) => s.messageLevel);
  const systemState = useAuraStore((s) => s.systemState);
  const returnToIdle = useAuraStore((s) => s.returnToIdle);
  const pushMessage = useAuraStore((s) => s.pushMessage);
  const setMessageLevel = useAuraStore((s) => s.setMessageLevel);
  const showMedia = useAuraStore((s) => s.showMedia);
  const toggleMediaPlay = useAuraStore((s) => s.toggleMediaPlay);
  const showSystemState = useAuraStore((s) => s.showSystemState);
  const setDownloadProgress = useAuraStore((s) => s.setDownloadProgress);
  const showStack = useAuraStore((s) => s.showStack);
  const pushStackNotification = useAuraStore((s) => s.pushStackNotification);

  const theme = useThemeStore((s) => s.theme);
  const setPreset = useThemeStore((s) => s.setPreset);
  const setAnimationMode = useThemeStore((s) => s.setAnimationMode);
  const triggerGlowBurst = useThemeStore((s) => s.triggerGlowBurst);

  const privacyMode = usePrivacyStore((s) => s.mode);
  const excludedApps = usePrivacyStore((s) => s.excludedApps);
  const setPrivacyMode = usePrivacyStore((s) => s.setPrivacyMode);
  const toggleExcludedApp = usePrivacyStore((s) => s.toggleExcludedApp);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey && event.key.toLowerCase() === "d") {
        setHidden((prev) => {
          const next = !prev;
          if (next) setZoneHovered("dev-simulator", false);
          return next;
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      setZoneHovered("dev-simulator", false);
    };
  }, []);

  if (hidden) {
    return null;
  }

  const handleMouseEnter = () => {
    setZoneHovered("dev-simulator", true);
  };

  const handleMouseLeave = () => {
    setZoneHovered("dev-simulator", false);
  };

  const btnBase =
    "rounded-md px-1.5 py-0.5 text-[10px] font-medium transition-colors cursor-pointer";
  const btnIdle = "bg-white/8 text-zinc-300 hover:bg-white/16 hover:text-white";
  const btnActive = "bg-sky-500/30 text-sky-200 ring-1 ring-sky-400/50";

  return (
    <motion.aside
      drag
      dragControls={dragControls}
      dragListener={false}
      dragConstraints={constraintsRef}
      dragElastic={0}
      dragMomentum={false}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className="pointer-events-auto fixed top-1.5 right-3 z-30 flex flex-col items-end"
    >
      {/* Collapsed / Toggle Pill (Draggable via grip handle) */}
      <div className="flex items-center gap-1 rounded-full border border-white/15 bg-[#090d16]/90 px-2 py-1 text-[10.5px] font-medium text-zinc-200 shadow-lg backdrop-blur-xl">
        <span
          role="presentation"
          title="Geser Dev Sim"
          onPointerDown={(e) => dragControls.start(e)}
          className="flex cursor-grab items-center text-zinc-500 hover:text-zinc-200 active:cursor-grabbing"
        >
          <GripVertical className="h-3 w-3" />
        </span>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-1 cursor-pointer hover:text-white"
        >
          <FlaskConical className="h-3 w-3 text-sky-400" />
          <span>Dev Sim</span>
          {expanded ? (
            <ChevronUp className="h-3 w-3 text-zinc-400" />
          ) : (
            <ChevronDown className="h-3 w-3 text-zinc-400" />
          )}
        </button>

        <span className="mx-0.5 h-3 w-px bg-white/15" />

        <button
          type="button"
          onClick={triggerGlowBurst}
          title="Trigger Glow Burst"
          className="flex items-center text-indigo-300 hover:text-indigo-200 cursor-pointer"
        >
          <Zap className="h-3 w-3" />
        </button>

        <button
          type="button"
          onClick={() => {
            setExpanded(false);
            setHidden(true);
            setZoneHovered("dev-simulator", false);
          }}
          title="Sembunyikan Dev Sim"
          aria-label="Sembunyikan Dev Sim"
          className="ml-0.5 flex items-center text-zinc-400 hover:text-white cursor-pointer"
        >
          <X className="h-3 w-3" />
        </button>
      </div>

      {expanded && (
        <div className="mt-1.5 w-[444px] rounded-2xl border border-white/15 bg-[#090d16]/94 p-2.5 text-zinc-200 shadow-2xl backdrop-blur-xl">
          {/* Row 1: Archetypes */}
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              View
            </span>
            <button
              type="button"
              onClick={returnToIdle}
              className={`${btnBase} ${activeMode === "idle" ? btnActive : btnIdle}`}
            >
              Idle
            </button>
            <button
              type="button"
              onClick={() => pushMessage("WhatsApp", 1)}
              className={`${btnBase} ${activeMode === "message" ? btnActive : btnIdle}`}
            >
              Pesan
            </button>
            <button
              type="button"
              onClick={() => showMedia(false)}
              className={`${btnBase} ${activeMode === "media" ? btnActive : btnIdle}`}
            >
              Media
            </button>
            <button
              type="button"
              onClick={() => showSystemState("charging")}
              className={`${btnBase} ${activeMode === "system" ? btnActive : btnIdle}`}
            >
              System
            </button>
            <button
              type="button"
              onClick={() => showStack(false)}
              className={`${btnBase} ${activeMode === "stack" ? btnActive : btnIdle}`}
            >
              Stack
            </button>

            <button
              type="button"
              onClick={triggerGlowBurst}
              className="ml-auto flex items-center gap-1 rounded-md bg-indigo-500/25 px-2 py-0.5 text-[10px] font-semibold text-indigo-200 ring-1 ring-indigo-400/40 transition-colors hover:bg-indigo-500/40 cursor-pointer"
            >
              <Zap className="h-2.5 w-2.5" />
              Ripple
            </button>
          </div>

          {/* Row 2: Contextual Controls */}
          <div className="mt-1.5 flex flex-wrap items-center gap-1 border-t border-white/10 pt-1.5">
            <span className="mr-0.5 text-[10px] text-zinc-400">Pesan:</span>
            {MESSAGE_APPS.map((app) => (
              <button
                key={app}
                type="button"
                onClick={() => pushMessage(app, messageLevel)}
                className={`${btnBase} ${btnIdle}`}
              >
                {app === "WhatsApp" ? "WA" : app === "Telegram" ? "TG" : app}
              </button>
            ))}
            {([1, 2, 3] as MessagePreviewLevel[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => {
                  if (activeMode !== "message") {
                    pushMessage("WhatsApp", lvl);
                  } else {
                    setMessageLevel(lvl);
                  }
                }}
                className={`${btnBase} ${
                  activeMode === "message" && messageLevel === lvl
                    ? btnActive
                    : btnIdle
                }`}
              >
                L{lvl}
              </button>
            ))}

            <span className="mx-0.5 text-white/15">|</span>

            <button
              type="button"
              onClick={() => {
                if (activeMode !== "media") showMedia(true);
                else toggleMediaPlay();
              }}
              className={`${btnBase} ${btnIdle}`}
            >
              {activeMode === "media" ? "Play/Pause" : "Media Exp"}
            </button>
            <button
              type="button"
              onClick={() => pushStackNotification()}
              className={`${btnBase} ${btnIdle}`}
            >
              +Stack
            </button>
          </div>

          {/* Row 3: System States */}
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            <span className="mr-0.5 text-[10px] text-zinc-400">Sys:</span>
            {(["charging", "download", "ai", "success"] as SystemStateKind[]).map(
              (kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => showSystemState(kind)}
                  className={`${btnBase} ${
                    activeMode === "system" && systemState.kind === kind
                      ? btnActive
                      : btnIdle
                  }`}
                >
                  {kind}
                </button>
              ),
            )}
            <button
              type="button"
              onClick={() => {
                if (activeMode !== "system" || systemState.kind !== "download") {
                  showSystemState("download", 25);
                } else {
                  setDownloadProgress((systemState.percent + 18) % 105);
                }
              }}
              className={`${btnBase} ${btnIdle}`}
            >
              DL +18%
            </button>
          </div>

          {/* Row 4: 6 Presets */}
          <div className="mt-1.5 flex flex-wrap items-center gap-1 border-t border-white/10 pt-1.5">
            <span className="mr-0.5 text-[10px] text-zinc-400">Preset:</span>
            {PRESET_LIST.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setPreset(preset.id as ThemePresetId)}
                className={`flex items-center gap-1 ${btnBase} ${
                  theme.preset === preset.id ? btnActive : btnIdle
                }`}
              >
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: preset.color }}
                />
                {preset.id}
              </button>
            ))}
          </div>

          {/* Row 5: 6 Animation Modes */}
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            <span className="mr-0.5 text-[10px] text-zinc-400">Glow:</span>
            {ANIMATION_MODES.map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setAnimationMode(mode)}
                className={`${btnBase} ${
                  theme.glow.animation === mode ? btnActive : btnIdle
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          {/* Row 6: Privacy Shield Modes & Excluded Apps */}
          <div className="mt-1.5 flex flex-wrap items-center gap-1 border-t border-white/10 pt-1.5">
            <span className="mr-0.5 flex items-center gap-1 text-[10px] text-zinc-400">
              <Shield className="h-2.5 w-2.5 text-sky-400" />
              Privacy:
            </span>
            {PRIVACY_MODES.map((pMode) => (
              <button
                key={pMode}
                type="button"
                onClick={() => setPrivacyMode(pMode)}
                className={`${btnBase} ${
                  privacyMode === pMode ? btnActive : btnIdle
                }`}
              >
                {pMode}
              </button>
            ))}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-1">
            <span className="mr-0.5 text-[10px] text-zinc-400">Abaikan:</span>
            {MESSAGE_APPS.map((app) => {
              const isExcluded = excludedApps.includes(app);
              return (
                <button
                  key={app}
                  type="button"
                  onClick={() => toggleExcludedApp(app)}
                  className={`${btnBase} ${
                    isExcluded
                      ? "bg-rose-500/25 text-rose-200 ring-1 ring-rose-400/45"
                      : btnIdle
                  }`}
                >
                  {app === "WhatsApp" ? "WA" : app === "Telegram" ? "TG" : app}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </motion.aside>
  );
}
