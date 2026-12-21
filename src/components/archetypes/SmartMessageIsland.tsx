import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Bell,
  BellOff,
  Calendar,
  Cpu,
  Eye,
  ExternalLink,
  Lock,
  Mail,
  MessageCircle,
  Shield,
  Sparkles,
  X,
} from "lucide-react";
import { resolveAppVisualIdentity } from "../../lib/notifications";
import { useAuraStore } from "../../store/useAuraStore";
import { usePrivacyStore } from "../../store/usePrivacyStore";
import { useThemeStore } from "../../store/useThemeStore";
import type { UniversalNotification } from "../../types/aura";

function AppBadge({
  notification,
}: {
  notification: UniversalNotification;
}) {
  const [iconFailed, setIconFailed] = useState(false);
  const glowColor = useThemeStore((s) => s.theme.glow.color);

  useEffect(() => {
    setIconFailed(false);
  }, [notification.id, notification.icon]);

  if (notification.isStylePreview) {
    return (
      <span
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/15"
        style={{
          backgroundColor: `${glowColor}28`,
          color: glowColor,
        }}
      >
        <Sparkles className="h-3.5 w-3.5" />
      </span>
    );
  }

  const accent = resolveAppVisualIdentity(
    notification.app,
    notification.category,
    notification.accentColor,
  );

  if (notification.icon && !iconFailed) {
    return (
      <img
        src={notification.icon}
        alt={notification.app}
        onError={() => setIconFailed(true)}
        className="h-6 w-6 shrink-0 rounded-full border border-white/15 object-cover"
      />
    );
  }

  const Icon =
    accent.iconKey === "mail"
      ? Mail
      : accent.iconKey === "message"
        ? MessageCircle
        : accent.iconKey === "system"
          ? Cpu
          : accent.iconKey === "alert"
            ? AlertTriangle
            : accent.iconKey === "calendar"
              ? Calendar
              : Bell;

  return (
    <span
      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/10"
      style={{ backgroundColor: accent.badgeBg, color: accent.color }}
    >
      <Icon className="h-3.5 w-3.5" />
    </span>
  );
}

export function SmartMessageIsland() {
  const activeMessage = useAuraStore((s) => s.activeMessage);
  const messageLevel = useAuraStore((s) => s.messageLevel);
  const advanceMessageLevel = useAuraStore((s) => s.advanceMessageLevel);
  const openConversation = useAuraStore((s) => s.openConversation);
  const muteMessageApp = useAuraStore((s) => s.muteMessageApp);
  const dismissMessage = useAuraStore((s) => s.dismissMessage);
  const setMessageHoverPaused = useAuraStore((s) => s.setMessageHoverPaused);

  const getEffectiveModeForApp = usePrivacyStore(
    (s) => s.getEffectiveModeForApp,
  );
  const [hoveredReveal, setHoveredReveal] = useState(false);
  const [clickedReveal, setClickedReveal] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);

  // Reset per-message reveal state so sequential notifications in "sender" mode never leak
  useEffect(() => {
    setHoveredReveal(false);
    setClickedReveal(false);
    setImageFailed(false);
  }, [activeMessage?.id]);

  if (!activeMessage) return null;

  const privacyMode = getEffectiveModeForApp([
    activeMessage.appId,
    activeMessage.aumid,
    activeMessage.packageIdentity,
    activeMessage.app,
  ]);

  const accent = resolveAppVisualIdentity(
    activeMessage.app,
    activeMessage.category,
    activeMessage.accentColor,
  );
  const themeGlowColor = useThemeStore((s) => s.theme.glow.color);

  // Mode: "private" or "app" -> only app identity / private shield & glow
  if (
    (privacyMode === "private" || privacyMode === "app") &&
    !activeMessage.isStylePreview
  ) {
    return (
      <motion.div
        layout
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        transition={{ type: "spring", stiffness: 440, damping: 32 }}
        className="flex items-center gap-2.5 px-3.5 py-2"
      >
        <AppBadge notification={activeMessage} />
        <span className="text-[12.5px] font-semibold text-white">
          {activeMessage.app}
        </span>
        <span className="h-3 w-px bg-white/15" />
        <span className="flex items-center gap-1 text-[11px] font-medium text-zinc-400">
          <Shield className="h-3 w-3" style={{ color: accent.color }} />
          Notifikasi tersembunyi
        </span>
        <button
          type="button"
          onClick={dismissMessage}
          aria-label="Tutup notifikasi"
          className="ml-1 rounded-full p-0.5 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </motion.div>
    );
  }

  const isSenderOnlyMasked =
    privacyMode === "sender" && !hoveredReveal && !clickedReveal;

  const hasBodyText = activeMessage.body.trim().length > 0;
  const headingText =
    activeMessage.sender && activeMessage.sender !== activeMessage.app
      ? activeMessage.sender
      : activeMessage.title;

  const progressPct = activeMessage.progress
    ? Math.max(
        0,
        Math.min(
          100,
          (activeMessage.progress.value /
            Math.max(1, activeMessage.progress.max ?? 100)) *
            100,
        ),
      )
    : null;

  if (messageLevel === 1) {
    return (
      <motion.div
        layout
        initial={{ opacity: 0, scale: 0.9, filter: "blur(6px)" }}
        animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
        exit={{ opacity: 0, scale: 0.92, filter: "blur(4px)" }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        onMouseEnter={() => {
          setHoveredReveal(true);
          setMessageHoverPaused(true);
        }}
        onMouseLeave={() => {
          setHoveredReveal(false);
          setMessageHoverPaused(false);
        }}
        onClick={() => {
          if (privacyMode === "sender" && !clickedReveal) {
            setClickedReveal(true);
          }
          advanceMessageLevel();
        }}
        className="flex cursor-pointer items-center gap-2.5 px-3.5 py-2"
      >
        <AppBadge notification={activeMessage} />
        <span className="max-w-[148px] truncate text-[12.5px] font-semibold text-white">
          {headingText}
        </span>
        <span className="h-3 w-px bg-white/15" />
        <span
          className="flex items-center gap-1 text-[11.5px] font-medium"
          style={{ color: accent.color }}
        >
          {privacyMode === "sender" && <Lock className="h-3 w-3" />}
          {activeMessage.priority === "urgent" || activeMessage.priority === "high"
            ? "Prioritas"
            : "Notifikasi baru"}
        </span>
      </motion.div>
    );
  }

  if (messageLevel === 2) {
    const badgeBg = activeMessage.isStylePreview
      ? `${themeGlowColor}26`
      : accent.badgeBg;
    const badgeColor = activeMessage.isStylePreview
      ? themeGlowColor
      : accent.color;

    return (
      <motion.div
        layout
        initial={{ opacity: 0, y: -8, scale: 0.9, filter: "blur(6px)" }}
        animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
        exit={{ opacity: 0, y: -6, scale: 0.92, filter: "blur(4px)" }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        onMouseEnter={() => {
          setHoveredReveal(true);
          setMessageHoverPaused(true);
        }}
        onMouseLeave={() => {
          setHoveredReveal(false);
          setMessageHoverPaused(false);
        }}
        onClick={() => {
          if (privacyMode === "sender" && !clickedReveal) {
            setClickedReveal(true);
          } else {
            advanceMessageLevel();
          }
        }}
        className="w-[348px] cursor-pointer px-4 py-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <AppBadge notification={activeMessage} />
            <span className="truncate text-[12.5px] font-semibold text-white">
              {headingText}
            </span>
            <span
              className="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium"
              style={{
                backgroundColor: badgeBg,
                color: badgeColor,
              }}
            >
              {activeMessage.isStylePreview ? "Aura Style" : activeMessage.app}
            </span>
          </div>
          <span className="shrink-0 text-[10.5px] text-zinc-400">
            {activeMessage.timestamp}
          </span>
        </div>

        {(hasBodyText || activeMessage.title !== headingText) && (
          <p className="mt-1.5 line-clamp-2 whitespace-pre-line text-[12px] leading-relaxed text-zinc-200/90">
            {isSenderOnlyMasked && !activeMessage.isStylePreview ? (
              <span className="inline-flex items-center gap-1.5 text-zinc-400 italic">
                <Eye className="h-3 w-3" />
                Isi disembunyikan • arahkan kursor atau klik untuk melihat
              </span>
            ) : (
              activeMessage.preview || activeMessage.title
            )}
          </p>
        )}

        {progressPct !== null && (
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full origin-left rounded-full transition-transform duration-300"
              style={{
                width: "100%",
                transform: `scaleX(${Math.max(0.03, progressPct / 100)})`,
                backgroundColor: badgeColor,
              }}
            />
          </div>
        )}

        <div className="mt-1.5 flex items-center justify-between text-[10px] text-zinc-400/80">
          <span>
            {activeMessage.isStylePreview
              ? "Klik untuk detail penuh"
              : privacyMode === "sender"
                ? "Privacy: Sender Only"
                : "Klik untuk detail lengkap"}
          </span>
          <span>
            {activeMessage.isStylePreview ? "Live Preview" : "Level 2 • Snapshot"}
          </span>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -8, scale: 0.92, filter: "blur(6px)" }}
      animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
      exit={{ opacity: 0, y: -6, scale: 0.94, filter: "blur(4px)" }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      onMouseEnter={() => setHoveredReveal(true)}
      onMouseLeave={() => setHoveredReveal(false)}
      className="w-[384px] px-4 py-3.5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <AppBadge notification={activeMessage} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-[13px] font-semibold text-white">
                {headingText}
              </span>
              <span
                className="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium"
                style={{
                  backgroundColor: accent.badgeBg,
                  color: accent.color,
                }}
              >
                {activeMessage.app}
              </span>
              {(activeMessage.priority === "high" ||
                activeMessage.priority === "urgent") && (
                <span className="shrink-0 rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase text-amber-300">
                  {activeMessage.priority}
                </span>
              )}
            </div>
            <p className="truncate text-[11px] text-zinc-400">
              {activeMessage.subject || activeMessage.title} •{" "}
              {activeMessage.timestamp}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={dismissMessage}
          aria-label="Tutup pesan"
          className="rounded-full p-1 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {hasBodyText && (
        <p
          onClick={() => {
            if (privacyMode === "sender") setClickedReveal((v) => !v);
          }}
          className="mt-2.5 whitespace-pre-line text-[12.5px] leading-relaxed text-zinc-100/90"
        >
          {isSenderOnlyMasked ? (
            <span className="inline-flex cursor-pointer items-center gap-1.5 text-zinc-400 italic">
              <Eye className="h-3.5 w-3.5" />
              Isi disembunyikan (Sender Only) — arahkan kursor atau klik
            </span>
          ) : (
            activeMessage.body
          )}
        </p>
      )}

      {activeMessage.image && !imageFailed && !isSenderOnlyMasked && (
        <img
          src={activeMessage.image}
          alt={activeMessage.title}
          onError={() => setImageFailed(true)}
          className="mt-2.5 max-h-28 w-full rounded-xl border border-white/10 object-cover"
        />
      )}

      {progressPct !== null && (
        <div className="mt-2.5">
          <div className="mb-1 flex justify-between text-[10px] text-zinc-400">
            <span>{activeMessage.progress?.status ?? "Progres"}</span>
            <span className="tabular-nums">{Math.round(progressPct)}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full origin-left rounded-full transition-transform duration-300"
              style={{
                width: "100%",
                transform: `scaleX(${Math.max(0.03, progressPct / 100)})`,
                backgroundColor: accent.color,
              }}
            />
          </div>
        </div>
      )}

      <div className="mt-3 flex items-center gap-1.5">
        <button
          type="button"
          onClick={openConversation}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/12 px-2.5 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-white/18 cursor-pointer"
        >
          <ExternalLink className="h-3 w-3" />
          Buka Percakapan
        </button>
        <button
          type="button"
          onClick={() => muteMessageApp(activeMessage.app)}
          className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <BellOff className="h-3 w-3" />
          Senyapkan 1 Jam
        </button>
        <button
          type="button"
          onClick={dismissMessage}
          className="rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-zinc-400 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
        >
          Tutup
        </button>
      </div>
    </motion.div>
  );
}
