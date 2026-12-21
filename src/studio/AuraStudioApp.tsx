import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import {
  Activity,
  Bell,
  Check,
  Code2,
  Palette,
  Plus,
  RotateCcw,
  Shield,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import {
  controlLocalBridge,
  controlWindowsConnector,
  dispatchNotificationCenterAction,
  getConnectivitySnapshot,
  getInitialConfig,
  getNotificationHistory,
  getWindowsConnectorStatus,
  reconcileWindowsNotifications,
  requestWindowsNotificationAccess,
  subscribeAuraEvents,
  triggerIslandBurst,
  triggerIslandStylePreview,
} from "../lib/aura";
import { ConnectivityDashboardTab } from "./ConnectivityDashboardTab";
import { NotificationCenterTab } from "./NotificationCenterTab";
import type {
  ConnectivitySnapshot,
  UniversalNotification,
  WindowsConnectorStatus,
} from "../types/aura";
import {
  usePrivacyStore,
  type PrivacyShieldMode,
} from "../store/usePrivacyStore";
import {
  AURA_PRESETS,
  hexToRgba,
  useThemeStore,
  validateAuraTheme,
  type GlowAnimationMode,
  type ThemePresetId,
} from "../store/useThemeStore";

type StudioTab =
  | "notifications"
  | "connectivity"
  | "visual"
  | "privacy"
  | "custom";

const PRESET_LIST = Object.values(AURA_PRESETS);

const ANIMATION_OPTIONS: Array<{
  id: GlowAnimationMode;
  label: string;
  desc: string;
}> = [
  { id: "auto", label: "Auto", desc: "Adaptif per arketipe" },
  { id: "breathing", label: "Breathing", desc: "Denyut halus ritmis" },
  { id: "wave", label: "Wave", desc: "Gelombang horizontal" },
  { id: "orbital", label: "Orbital", desc: "Cincin conic-gradient" },
  { id: "audio", label: "Audio", desc: "Pulse equalizer" },
  { id: "idle", label: "Idle", desc: "Tenang hemat GPU" },
];

const PRIVACY_OPTIONS: Array<{
  id: PrivacyShieldMode;
  title: string;
  desc: string;
}> = [
  {
    id: "full",
    title: "Full Preview",
    desc: "Tampilkan pengirim, subjek, dan isi pesan lengkap sesuai level.",
  },
  {
    id: "sender",
    title: "Sender Only",
    desc: "Sembunyikan isi pesan sampai kursor diarahkan atau diklik.",
  },
  {
    id: "app",
    title: "App Only",
    desc: "Redaksi isi & pengirim di main process; tampilkan nama aplikasi saja.",
  },
  {
    id: "private",
    title: "Private Mode",
    desc: "Redaksi seluruh detail sensitif sebelum dikirim ke renderer.",
  },
  {
    id: "presentation",
    title: "Presentation Mode",
    desc: "Sembunyikan overlay Island sepenuhnya saat berbagi layar.",
  },
];

const SUGGESTED_APPS = ["WhatsApp", "Gmail", "Telegram", "Discord"];

export function AuraStudioApp() {
  const [activeTab, setActiveTab] = useState<StudioTab>("visual");
  const [newAppInput, setNewAppInput] = useState("");

  const theme = useThemeStore((s) => s.theme);
  const burstId = useThemeStore((s) => s.burstId);
  const setPreset = useThemeStore((s) => s.setPreset);
  const setAnimationMode = useThemeStore((s) => s.setAnimationMode);
  const updateGlow = useThemeStore((s) => s.updateGlow);
  const applyCustomTheme = useThemeStore((s) => s.applyCustomTheme);
  const triggerGlowBurst = useThemeStore((s) => s.triggerGlowBurst);
  const resetTheme = useThemeStore((s) => s.resetTheme);

  const privacyMode = usePrivacyStore((s) => s.mode);
  const excludedApps = usePrivacyStore((s) => s.excludedApps);
  const setPrivacyMode = usePrivacyStore((s) => s.setPrivacyMode);
  const addExcludedApp = usePrivacyStore((s) => s.addExcludedApp);
  const removeExcludedApp = usePrivacyStore((s) => s.removeExcludedApp);
  const toggleExcludedApp = usePrivacyStore((s) => s.toggleExcludedApp);

  const [jsonDraft, setJsonDraft] = useState(() =>
    JSON.stringify(theme, null, 2),
  );
  const [jsonDirty, setJsonDirty] = useState(false);
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [jsonApplied, setJsonApplied] = useState(false);
  const [connectorStatus, setConnectorStatus] =
    useState<WindowsConnectorStatus | null>(null);
  const [connectivitySnapshot, setConnectivitySnapshot] =
    useState<ConnectivitySnapshot | null>(null);
  const [historyNotifications, setHistoryNotifications] = useState<
    UniversalNotification[]
  >([]);
  const [mutedUntilByApp, setMutedUntilByApp] = useState<
    Record<string, number>
  >({});

  useEffect(() => {
    let mounted = true;

    void getInitialConfig().then((config) => {
      if (!mounted || !config) return;
      useThemeStore.getState().applyRemoteTheme(config.theme);
      usePrivacyStore.getState().applyRemotePrivacy(config.privacy);
      setJsonDraft(JSON.stringify(config.theme, null, 2));
      setJsonDirty(false);
    });

    void getWindowsConnectorStatus().then((status) => {
      if (mounted && status) {
        setConnectorStatus(status);
      }
    });

    void getConnectivitySnapshot().then((snap) => {
      if (mounted && snap) {
        setConnectivitySnapshot(snap);
      }
    });

    void getNotificationHistory().then((snapshot) => {
      if (!mounted || !snapshot) return;
      setHistoryNotifications(snapshot.notifications);
      setMutedUntilByApp(snapshot.mutedUntilByApp);
    });

    const unsubscribe = subscribeAuraEvents({
      onThemeSynced: (remoteTheme) => {
        useThemeStore.getState().applyRemoteTheme(remoteTheme);
      },
      onPrivacySynced: (remotePrivacy) => {
        usePrivacyStore.getState().applyRemotePrivacy(remotePrivacy);
      },
      onConnectorStatus: (status) => {
        if (mounted) {
          setConnectorStatus(status);
          void getConnectivitySnapshot().then((snap) => {
            if (mounted && snap) setConnectivitySnapshot(snap);
          });
        }
      },
      onConnectivityUpdated: (snap) => {
        if (mounted) {
          setConnectivitySnapshot(snap);
          setConnectorStatus(snap.connector);
        }
      },
      onOpenNotificationCenter: () => {
        if (mounted) {
          setActiveTab("notifications");
        }
      },
      onNotificationHistorySynced: (snapshot) => {
        if (!mounted) return;
        setHistoryNotifications(snapshot.notifications);
        setMutedUntilByApp(snapshot.mutedUntilByApp);
      },
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!jsonDirty) {
      setJsonDraft(JSON.stringify(theme, null, 2));
    }
  }, [theme, jsonDirty]);

  const getAnimationLabel = (mode: GlowAnimationMode): string =>
    ANIMATION_OPTIONS.find((opt) => opt.id === mode)?.label ?? mode;

  const handleSelectPreset = (presetId: ThemePresetId) => {
    setPreset(presetId);
    const preset = AURA_PRESETS[presetId];
    triggerGlowBurst();
    triggerIslandStylePreview({
      presetName: preset.name,
      animationLabel: getAnimationLabel(theme.glow.animation),
    });
  };

  const handleSelectAnimation = (mode: GlowAnimationMode) => {
    setAnimationMode(mode);
    triggerGlowBurst();
    triggerIslandStylePreview({
      presetName: AURA_PRESETS[theme.preset].name,
      animationLabel: getAnimationLabel(mode),
    });
  };

  const handleTestRipple = () => {
    triggerGlowBurst();
    triggerIslandBurst();
    triggerIslandStylePreview({
      presetName: AURA_PRESETS[theme.preset].name,
      animationLabel: getAnimationLabel(theme.glow.animation),
    });
  };

  const handleAddExcludedApp = (event: FormEvent) => {
    event.preventDefault();
    if (!newAppInput.trim()) return;
    addExcludedApp(newAppInput);
    setNewAppInput("");
  };

  const handleApplyJson = () => {
    setJsonError(null);
    setJsonApplied(false);

    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonDraft);
    } catch (err) {
      setJsonError(
        err instanceof Error ? `JSON tidak valid: ${err.message}` : "JSON tidak valid.",
      );
      return;
    }

    const validation = validateAuraTheme(parsed);
    if (!validation.ok) {
      setJsonError(validation.error);
      return;
    }

    applyCustomTheme(validation.theme);
    setJsonDraft(JSON.stringify(validation.theme, null, 2));
    setJsonDirty(false);
    setJsonApplied(true);
    triggerGlowBurst();
    triggerIslandBurst();
  };

  const handleResetDefault = () => {
    resetTheme();
    setJsonDirty(false);
    setJsonError(null);
    setJsonApplied(false);
    triggerGlowBurst();
    triggerIslandBurst();
  };

  const previewStyle = {
    "--glow-color": theme.glow.color,
    "--glow-secondary": theme.glow.secondary,
    "--glow-intensity": theme.glow.enabled ? String(theme.glow.intensity) : "0",
    "--motion-duration": `${theme.glow.duration}ms`,
    "--glass-bg": hexToRgba(theme.background, 0.88),
    "--edge-border-width": `${theme.border.width}px`,
    "--edge-border-color": `rgba(255, 255, 255, ${theme.border.opacity})`,
    borderRadius: `${theme.border.radius}px`,
    boxShadow: theme.glow.enabled
      ? `0 10px 28px rgba(0,0,0,0.55), 0 6px ${theme.glow.spread}px ${hexToRgba(
          theme.glow.color,
          0.28 * theme.glow.intensity,
        )}`
      : undefined,
  } as CSSProperties;

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#080F19] text-zinc-100 select-none">
      {/* Ambient studio background glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-45"
        style={{
          background:
            "radial-gradient(60% 45% at 15% 0%, rgba(67,141,255,0.18), transparent 70%), radial-gradient(55% 45% at 88% 12%, rgba(139,92,246,0.16), transparent 72%)",
        }}
      />

      {/* Header */}
      <header className="relative z-10 flex items-center justify-between border-b border-white/10 bg-white/[0.02] px-6 py-4 backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#438DFF]/35 bg-[#438DFF]/15 text-[#438DFF] shadow-[0_0_18px_rgba(67,141,255,0.22)]">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-[15px] font-semibold tracking-tight text-white">
              Aura Studio
            </h1>
            <p className="text-[11px] text-zinc-400">
              Luminous Edge Glass • Sinkronisasi Real-Time ke Island
            </p>
          </div>
        </div>

        {/* Live Miniature Preview */}
        <div
          style={previewStyle}
          className={[
            "luminous-glass-shell relative flex items-center gap-2.5 px-3.5 py-1.5",
            theme.glow.enabled ? `aura-motion-${theme.glow.animation}` : "aura-motion-idle",
          ].join(" ")}
        >
          <span
            aria-hidden="true"
            className="luminous-ambient-reflection pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
          />
          {theme.glow.enabled && theme.glow.animation === "orbital" && (
            <span
              aria-hidden="true"
              className="luminous-orbital-ring pointer-events-none absolute -inset-px overflow-hidden rounded-[inherit]"
            >
              <span className="luminous-orbital-spinner" />
            </span>
          )}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
          >
            {theme.glow.enabled && (
              <>
                <span className="luminous-inner-glow absolute inset-x-0 bottom-0 h-[78%]" />
                <span className="luminous-edge-line absolute inset-x-3 bottom-0 h-[1.5px] rounded-full" />
              </>
            )}
            {theme.glow.enabled && burstId > 0 && (
              <span key={burstId} className="absolute inset-0">
                <span className="luminous-burst-ripple absolute inset-x-0 bottom-0 h-full" />
                <span className="luminous-burst-edge absolute inset-x-2 bottom-0 h-[2px] rounded-full" />
              </span>
            )}
          </span>
          <span
            className="relative z-10 h-2 w-2 rounded-full"
            style={{
              backgroundColor: theme.glow.color,
              boxShadow: `0 0 8px ${theme.glow.color}`,
            }}
          />
          <span className="relative z-10 text-[11.5px] font-medium text-white/95">
            {AURA_PRESETS[theme.preset].name}
          </span>
        </div>
      </header>

      {/* Navigation Tabs */}
      <nav className="relative z-10 flex gap-2 border-b border-white/10 px-6 pt-3">
        {(
          [
            {
              id: "notifications",
              label: `Notifikasi (${historyNotifications.length})`,
              icon: Bell,
            },
            { id: "connectivity", label: "Konektivitas", icon: Activity },
            { id: "visual", label: "Visual & Glow", icon: Palette },
            { id: "privacy", label: "Privacy Shield", icon: Shield },
            { id: "custom", label: "Custom Script", icon: Code2 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={[
                "flex items-center gap-2 rounded-t-xl border-b-2 px-4 py-2 text-[12.5px] font-medium transition-colors cursor-pointer",
                active
                  ? "border-[#438DFF] bg-white/[0.06] text-white"
                  : "border-transparent text-zinc-400 hover:bg-white/[0.03] hover:text-zinc-200",
              ].join(" ")}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* Main Scrollable Content */}
      <main className="aura-stack-scroll relative z-10 flex-1 overflow-y-auto px-6 py-5">
        {activeTab === "notifications" && (
          <NotificationCenterTab
            notifications={historyNotifications}
            mutedUntilByApp={mutedUntilByApp}
            onDismissLocal={(id) =>
              dispatchNotificationCenterAction({ type: "dismiss", id })
            }
            onClearAll={() =>
              dispatchNotificationCenterAction({ type: "clear" })
            }
            onMuteApp={(app) =>
              dispatchNotificationCenterAction({ type: "mute", app })
            }
            onUnmuteApp={(app) =>
              dispatchNotificationCenterAction({ type: "unmute", app })
            }
          />
        )}

        {activeTab === "connectivity" && (
          <ConnectivityDashboardTab
            snapshot={connectivitySnapshot}
            onRefresh={() => {
              void getConnectivitySnapshot().then((snap) => {
                if (snap) setConnectivitySnapshot(snap);
              });
            }}
            onConnectorControl={(action) => {
              void controlWindowsConnector(action).then((snap) => {
                if (snap) setConnectivitySnapshot(snap);
              });
            }}
            onBridgeControl={(action) => {
              void controlLocalBridge(action).then((snap) => {
                if (snap) setConnectivitySnapshot(snap);
              });
            }}
            onRequestWinAccess={() => {
              void requestWindowsNotificationAccess();
            }}
            onReconcileNotifications={() => {
              void reconcileWindowsNotifications();
            }}
          />
        )}

        {activeTab === "visual" && (
          <div className="mx-auto flex max-w-3xl flex-col gap-5">
            {/* 6 Presets */}
            <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-md">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 className="text-[13px] font-semibold text-white">
                    Preset Visual Aura
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    Pilih palet Luminous Edge Glass untuk Island desktop
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleTestRipple}
                  className="flex items-center gap-1.5 rounded-xl border border-[#438DFF]/40 bg-[#438DFF]/20 px-3 py-1.5 text-[11.5px] font-semibold text-sky-200 transition-colors hover:bg-[#438DFF]/30 cursor-pointer"
                >
                  <Zap className="h-3.5 w-3.5" />
                  Preview Motion
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {PRESET_LIST.map((preset) => {
                  const selected = theme.preset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset.id as ThemePresetId)}
                      className={[
                        "flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer",
                        selected
                          ? "border-[#438DFF]/70 bg-[#438DFF]/15 shadow-[0_0_18px_rgba(67,141,255,0.16)]"
                          : "border-white/10 bg-white/[0.02] hover:border-white/20 hover:bg-white/[0.05]",
                      ].join(" ")}
                    >
                      <span
                        className="h-5 w-5 shrink-0 rounded-full border border-white/20"
                        style={{
                          background: `linear-gradient(135deg, ${preset.color}, ${preset.secondary})`,
                        }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12px] font-semibold text-white">
                          {preset.name}
                        </span>
                        <span className="block text-[10px] text-zinc-400">
                          {preset.color}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 6 Animation Modes */}
            <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-md">
              <h2 className="text-[13px] font-semibold text-white">
                Mode Animasi Glow
              </h2>
              <p className="mb-3 text-[11px] text-zinc-400">
                Engine GPU compositor (`transform` &amp; `opacity`)
              </p>

              <div className="grid grid-cols-3 gap-2">
                {ANIMATION_OPTIONS.map((item) => {
                  const selected = theme.glow.animation === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectAnimation(item.id)}
                      className={[
                        "rounded-xl border px-3 py-2 text-left transition-all cursor-pointer",
                        selected
                          ? "border-[#8B5CF6]/70 bg-[#8B5CF6]/18 text-white"
                          : "border-white/10 bg-white/[0.02] text-zinc-300 hover:border-white/20 hover:bg-white/[0.05]",
                      ].join(" ")}
                    >
                      <div className="text-[12px] font-semibold">{item.label}</div>
                      <div className="text-[10px] text-zinc-400">{item.desc}</div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Sliders & Toggles */}
            <section className="grid grid-cols-2 gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-md">
              <div className="flex flex-col gap-3.5">
                <label className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[11.5px]">
                    <span className="font-medium text-zinc-200">Intensity</span>
                    <span className="font-mono text-sky-300">
                      {theme.glow.intensity.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={theme.glow.intensity}
                    onChange={(e) =>
                      updateGlow({ intensity: Number(e.target.value) })
                    }
                    className="accent-[#438DFF] cursor-pointer"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[11.5px]">
                    <span className="font-medium text-zinc-200">Spread</span>
                    <span className="font-mono text-sky-300">
                      {theme.glow.spread}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={32}
                    step={1}
                    value={theme.glow.spread}
                    onChange={(e) =>
                      updateGlow({ spread: Number(e.target.value) })
                    }
                    className="accent-[#438DFF] cursor-pointer"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[11.5px]">
                    <span className="font-medium text-zinc-200">Duration</span>
                    <span className="font-mono text-sky-300">
                      {theme.glow.duration} ms
                    </span>
                  </div>
                  <input
                    type="range"
                    min={800}
                    max={4000}
                    step={50}
                    value={theme.glow.duration}
                    onChange={(e) =>
                      updateGlow({ duration: Number(e.target.value) })
                    }
                    className="accent-[#8B5CF6] cursor-pointer"
                  />
                </label>
              </div>

              <div className="flex flex-col justify-center gap-3">
                <button
                  type="button"
                  onClick={() => updateGlow({ enabled: !theme.glow.enabled })}
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-left transition-colors hover:bg-white/[0.06] cursor-pointer"
                >
                  <div>
                    <div className="text-[12px] font-semibold text-white">
                      Glow Aktif
                    </div>
                    <div className="text-[10.5px] text-zinc-400">
                      Aktifkan pancaran Luminous Edge
                    </div>
                  </div>
                  <span
                    className={[
                      "inline-flex h-5 w-9 items-center rounded-full p-0.5 transition-colors",
                      theme.glow.enabled ? "bg-[#438DFF]" : "bg-white/15",
                    ].join(" ")}
                  >
                    <span
                      className={[
                        "h-4 w-4 rounded-full bg-white transition-transform",
                        theme.glow.enabled ? "translate-x-4" : "translate-x-0",
                      ].join(" ")}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    updateGlow({ cursorReactive: !theme.glow.cursorReactive })
                  }
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-left transition-colors hover:bg-white/[0.06] cursor-pointer"
                >
                  <div>
                    <div className="text-[12px] font-semibold text-white">
                      Cursor-Reactive Glow
                    </div>
                    <div className="text-[10.5px] text-zinc-400">
                      Cahaya mengikuti posisi pointer di Island
                    </div>
                  </div>
                  <span
                    className={[
                      "inline-flex h-5 w-9 items-center rounded-full p-0.5 transition-colors",
                      theme.glow.cursorReactive
                        ? "bg-[#8B5CF6]"
                        : "bg-white/15",
                    ].join(" ")}
                  >
                    <span
                      className={[
                        "h-4 w-4 rounded-full bg-white transition-transform",
                        theme.glow.cursorReactive
                          ? "translate-x-4"
                          : "translate-x-0",
                      ].join(" ")}
                    />
                  </span>
                </button>
              </div>
            </section>
          </div>
        )}

        {activeTab === "privacy" && (
          <div className="mx-auto flex max-w-3xl flex-col gap-5">
            <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-md">
              <h2 className="text-[13px] font-semibold text-white">
                Mode Aura Privacy Shield
              </h2>
              <p className="mb-3 text-[11px] text-zinc-400">
                Atur bagaimana konten notifikasi ditampilkan pada Island overlay
              </p>

              <div className="grid grid-cols-2 gap-2.5">
                {PRIVACY_OPTIONS.map((opt) => {
                  const selected = privacyMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPrivacyMode(opt.id)}
                      className={[
                        "rounded-xl border p-3 text-left transition-all cursor-pointer",
                        selected
                          ? "border-[#438DFF]/70 bg-[#438DFF]/15"
                          : "border-white/10 bg-white/[0.02] hover:border-white/20 hover:bg-white/[0.05]",
                      ].join(" ")}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[12.5px] font-semibold text-white">
                          {opt.title}
                        </span>
                        {selected && (
                          <Check className="h-3.5 w-3.5 text-sky-400" />
                        )}
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                        {opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-md">
              <h2 className="text-[13px] font-semibold text-white">
                Daftar Aplikasi Diabaikan (excludedApps)
              </h2>
              <p className="mb-3 text-[11px] text-zinc-400">
                Notifikasi dari aplikasi di daftar ini tidak akan dimunculkan
              </p>

              <form onSubmit={handleAddExcludedApp} className="flex gap-2">
                <input
                  type="text"
                  value={newAppInput}
                  onChange={(e) => setNewAppInput(e.target.value)}
                  placeholder="Nama aplikasi (misal: Slack, Discord)"
                  className="flex-1 rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-[12px] text-white placeholder-zinc-500 outline-none focus:border-[#438DFF] select-text"
                />
                <button
                  type="submit"
                  className="flex items-center gap-1.5 rounded-xl bg-[#438DFF] px-3.5 py-2 text-[12px] font-semibold text-white transition-opacity hover:opacity-90 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah
                </button>
              </form>

              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[10.5px] text-zinc-400">
                  Cepat:
                </span>
                {SUGGESTED_APPS.map((appName) => {
                  const excluded = excludedApps.some(
                    (x) => x.toLowerCase() === appName.toLowerCase(),
                  );
                  return (
                    <button
                      key={appName}
                      type="button"
                      onClick={() => toggleExcludedApp(appName)}
                      className={[
                        "rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer",
                        excluded
                          ? "border-rose-400/50 bg-rose-500/20 text-rose-200"
                          : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10",
                      ].join(" ")}
                    >
                      {excluded ? `✓ ${appName}` : `+ ${appName}`}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                {excludedApps.length === 0 ? (
                  <span className="text-[11.5px] text-zinc-500 italic">
                    Belum ada aplikasi yang dikecualikan.
                  </span>
                ) : (
                  excludedApps.map((appName) => (
                    <span
                      key={appName}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/8 px-3 py-1 text-[11.5px] font-medium text-zinc-100"
                    >
                      {appName}
                      <button
                        type="button"
                        onClick={() => removeExcludedApp(appName)}
                        aria-label={`Hapus ${appName}`}
                        className="rounded-full p-0.5 text-zinc-400 transition-colors hover:bg-rose-500/30 hover:text-rose-200 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </span>
                  ))
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-md">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[13px] font-semibold text-white">
                    Windows 11 Native Connector
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    Listener resmi WinRT UserNotificationListener (MSIX)
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void requestWindowsNotificationAccess()}
                    className="rounded-xl border border-blue-400/35 bg-blue-500/15 px-3 py-1.5 text-[11.5px] font-medium text-blue-200 transition-colors hover:bg-blue-500/25 cursor-pointer"
                  >
                    Minta Izin Notifikasi
                  </button>
                  <button
                    type="button"
                    onClick={() => void reconcileWindowsNotifications()}
                    className="rounded-xl border border-white/15 bg-white/[0.05] px-3 py-1.5 text-[11.5px] font-medium text-zinc-200 transition-colors hover:bg-white/10 cursor-pointer"
                  >
                    Sinkronkan
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 rounded-xl border border-white/10 bg-black/25 p-3 text-[11.5px] sm:grid-cols-3">
                <div>
                  <span className="text-zinc-400">Status: </span>
                  <span
                    className={[
                      "font-semibold",
                      connectorStatus?.state === "allowed"
                        ? "text-emerald-300"
                        : connectorStatus?.state === "denied" ||
                            connectorStatus?.state === "revoked" ||
                            connectorStatus?.state === "error" ||
                            connectorStatus?.state === "no_package_identity"
                          ? "text-rose-300"
                          : "text-amber-300",
                    ].join(" ")}
                  >
                    {connectorStatus?.state ?? "memuat..."}
                  </span>
                </div>
                <div>
                  <span className="text-zinc-400">Identitas MSIX: </span>
                  <span className="font-medium text-zinc-100">
                    {connectorStatus
                      ? connectorStatus.packagedIdentity
                        ? "Terpaket"
                        : "Unpackaged"
                      : "-"}
                  </span>
                </div>
                <div>
                  <span className="text-zinc-400">AccessStatus: </span>
                  <span className="font-medium text-zinc-100">
                    {connectorStatus?.accessStatus ?? "-"}
                  </span>
                </div>
              </div>

              <p className="mt-2.5 text-[11.5px] leading-relaxed text-zinc-300">
                {connectorStatus?.message ??
                  "Memeriksa status Windows Notification Listener..."}
              </p>
              <div className="mt-2 rounded-xl border border-white/8 bg-black/20 px-3 py-2 text-[11px] text-zinc-300">
                <span className="text-zinc-400">Windows Focus / DND: </span>
                <span className="font-medium text-white">
                  {connectorStatus?.focusSupported
                    ? connectorStatus.focusState
                    : "Tidak didukung / tidak tersedia"}
                </span>
                {connectorStatus?.focusMessage && (
                  <p className="mt-0.5 text-[10.5px] text-zinc-400">
                    {connectorStatus.focusMessage}
                  </p>
                )}
              </div>
              {connectorStatus?.hresult && (
                <p className="mt-1 text-[10.5px] font-mono text-zinc-500">
                  HRESULT: {connectorStatus.hresult}
                </p>
              )}
            </section>
          </div>
        )}

        {activeTab === "custom" && (
          <div className="mx-auto flex max-w-3xl flex-col gap-4">
            <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-md">
              <div className="mb-2.5 flex items-center justify-between">
                <div>
                  <h2 className="text-[13px] font-semibold text-white">
                    Custom Theme JSON (Skema Aura V3)
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    Edit langsung objek `theme` (material, preset, background,
                    border, glow)
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetDefault}
                    className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-[11.5px] font-medium text-zinc-200 transition-colors hover:bg-white/10 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset ke Default
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyJson}
                    className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#438DFF] to-[#8B5CF6] px-3.5 py-1.5 text-[11.5px] font-semibold text-white shadow-md transition-opacity hover:opacity-95 cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Apply JSON
                  </button>
                </div>
              </div>

              <textarea
                value={jsonDraft}
                onChange={(e) => {
                  setJsonDraft(e.target.value);
                  setJsonDirty(true);
                  setJsonError(null);
                  setJsonApplied(false);
                }}
                spellCheck={false}
                rows={15}
                className="w-full rounded-xl border border-white/15 bg-[#050A12] p-3 font-mono text-[12px] leading-relaxed text-sky-100 outline-none focus:border-[#438DFF] select-text"
              />

              {jsonError && (
                <p className="mt-2 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-2 text-[11.5px] text-rose-200">
                  {jsonError}
                </p>
              )}

              {jsonApplied && !jsonError && (
                <p className="mt-2 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 py-2 text-[11.5px] text-emerald-200">
                  Tema JSON valid dan telah disinkronkan ke Island secara real-time.
                </p>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
