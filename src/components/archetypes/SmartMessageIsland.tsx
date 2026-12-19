import { useState } from "react";
import { motion } from "framer-motion";
import {
  BellOff,
  Eye,
  ExternalLink,
  Lock,
  Mail,
  MessageCircle,
  MessageSquare,
  Send,
  Shield,
  Sparkles,
  X,
} from "lucide-react";
import {
  MESSAGE_APP_ACCENTS,
  type MessageSourceApp,
  useAuraStore,
} from "../../store/useAuraStore";
import { usePrivacyStore } from "../../store/usePrivacyStore";
import { useThemeStore } from "../../store/useThemeStore";

function AppBadge({
  app,
  isStylePreview,
}: {
  app: MessageSourceApp;
  isStylePreview?: boolean;
}) {
  const accent = MESSAGE_APP_ACCENTS[app];
  const glowColor = useThemeStore((s) => s.theme.glow.color);

  if (isStylePreview) {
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

  const Icon =
    app === "WhatsApp"
      ? MessageCircle
      : app === "Gmail"
        ? Mail
        : app === "Telegram"
          ? Send
          : MessageSquare;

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

  const privacyMode = usePrivacyStore((s) => s.mode);
  const [hoveredReveal, setHoveredReveal] = useState(false);
  const [clickedReveal, setClickedReveal] = useState(false);

  if (!activeMessage) return null;

  const accent = MESSAGE_APP_ACCENTS[activeMessage.app];
  const themeGlowColor = useThemeStore((s) => s.theme.glow.color);

  // Mode: "private" -> only app name & glow
  if (privacyMode === "private" && !activeMessage.isStylePreview) {
    return (
      <motion.div
        layout
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        transition={{ type: "spring", stiffness: 440, damping: 32 }}
        className="flex items-center gap-2.5 px-3.5 py-2"
      >
        <AppBadge app={activeMessage.app} />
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

  if (messageLevel === 1) {
    return (
      <motion.div
        layout
        initial={{ opacity: 0, scale: 0.9, filter: "blur(6px)" }}
        animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
        exit={{ opacity: 0, scale: 0.92, filter: "blur(4px)" }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        onMouseEnter={() => setHoveredReveal(true)}
        onMouseLeave={() => setHoveredReveal(false)}
        onClick={() => {
          if (privacyMode === "sender" && !clickedReveal) {
            setClickedReveal(true);
          }
          advanceMessageLevel();
        }}
        className="flex cursor-pointer items-center gap-2.5 px-3.5 py-2"
      >
        <AppBadge
          app={activeMessage.app}
          isStylePreview={activeMessage.isStylePreview}
        />
        <span className="max-w-[140px] truncate text-[12.5px] font-semibold text-white">
          {activeMessage.sender}
        </span>
        <span className="h-3 w-px bg-white/15" />
        <span
          className="flex items-center gap-1 text-[11.5px] font-medium"
          style={{ color: accent.color }}
        >
          {privacyMode === "sender" && <Lock className="h-3 w-3" />}
          Pesan baru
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
        onMouseEnter={() => setHoveredReveal(true)}
        onMouseLeave={() => setHoveredReveal(false)}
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
            <AppBadge
              app={activeMessage.app}
              isStylePreview={activeMessage.isStylePreview}
            />
            <span className="truncate text-[12.5px] font-semibold text-white">
              {activeMessage.sender}
            </span>
            <span
              className="rounded-full px-1.5 py-0.5 text-[10px] font-medium"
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

        <p className="mt-1.5 line-clamp-2 text-[12px] leading-relaxed text-zinc-200/90">
          {isSenderOnlyMasked && !activeMessage.isStylePreview ? (
            <span className="inline-flex items-center gap-1.5 text-zinc-400 italic">
              <Eye className="h-3 w-3" />
              Isi disembunyikan • arahkan kursor atau klik untuk melihat
            </span>
          ) : (
            activeMessage.preview
          )}
        </p>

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
          <AppBadge
            app={activeMessage.app}
            isStylePreview={activeMessage.isStylePreview}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-[13px] font-semibold text-white">
                {activeMessage.sender}
              </span>
              <span
                className="rounded-full px-1.5 py-0.5 text-[10px] font-medium"
                style={{
                  backgroundColor: accent.badgeBg,
                  color: accent.color,
                }}
              >
                {activeMessage.app}
              </span>
            </div>
            <p className="truncate text-[11px] text-zinc-400">
              {activeMessage.subject} • {activeMessage.timestamp}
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

      <p
        onClick={() => {
          if (privacyMode === "sender") setClickedReveal((v) => !v);
        }}
        className="mt-2.5 text-[12.5px] leading-relaxed text-zinc-100/90"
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
