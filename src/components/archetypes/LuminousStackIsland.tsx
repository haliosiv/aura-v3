import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Layers, PauseCircle, Trash2, X } from "lucide-react";
import { openNotificationCenter } from "../../lib/aura";
import { resolveAppVisualIdentity } from "../../lib/notifications";
import { useAuraStore } from "../../store/useAuraStore";
import { usePrivacyStore } from "../../store/usePrivacyStore";

export function LuminousStackIsland() {
  const notifications = useAuraStore((s) => s.notifications);
  const stackExpanded = useAuraStore((s) => s.stackExpanded);
  const stackHoverPaused = useAuraStore((s) => s.stackHoverPaused);
  const toggleStackExpanded = useAuraStore((s) => s.toggleStackExpanded);
  const dismissStackItem = useAuraStore((s) => s.dismissStackItem);
  const clearStack = useAuraStore((s) => s.clearStack);
  const setStackHoverPaused = useAuraStore((s) => s.setStackHoverPaused);
  const getEffectiveModeForApp = usePrivacyStore(
    (s) => s.getEffectiveModeForApp,
  );

  const visibleCollapsed = notifications.slice(0, 3);
  const extraCount = Math.max(0, notifications.length - 1);
  const visibleExpanded = notifications.slice(0, 5);
  const overflowCount = Math.max(0, notifications.length - 5);
  const topItem = visibleCollapsed[0];

  // Reset hover-reveal state when the top notification changes so content never leaks
  useEffect(() => {
    setStackHoverPaused(false);
  }, [topItem?.id, setStackHoverPaused]);

  if (!stackExpanded) {
    const extraLayers = Math.min(2, Math.max(0, visibleCollapsed.length - 1));
    const topMode = topItem
      ? getEffectiveModeForApp([
          topItem.appId,
          topItem.aumid,
          topItem.packageIdentity,
          topItem.app,
        ])
      : "full";
    const isTopRedacted = topMode === "private" || topMode === "app";

    return (
      <motion.div
        layout
        initial={{ opacity: 0, y: -4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ type: "spring", stiffness: 410, damping: 30 }}
        onMouseEnter={() => setStackHoverPaused(true)}
        onMouseLeave={() => setStackHoverPaused(false)}
        onClick={toggleStackExpanded}
        className="relative w-[340px] cursor-pointer px-4 py-3"
      >
        {/* Visual stack backing layers (max 3 total layers including primary card) */}
        {extraLayers >= 1 && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3 -bottom-1.5 h-3 rounded-b-2xl border border-blue-300/15 bg-[#0f172a]/70 backdrop-blur-md"
          />
        )}
        {extraLayers >= 2 && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-6 -bottom-3 h-3 rounded-b-2xl border border-violet-300/12 bg-[#0f172a]/45 backdrop-blur-sm"
          />
        )}

        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-500/25 text-sky-300">
              <Layers className="h-3.5 w-3.5" />
            </span>
            <span className="truncate text-[12.5px] font-semibold text-white">
              {topItem
                ? isTopRedacted
                  ? topItem.app
                  : topItem.sender
                : "Luminous Stack"}
            </span>
          </div>

          {extraCount > 0 && (
            <span className="shrink-0 rounded-full border border-indigo-300/25 bg-indigo-500/25 px-2 py-0.5 text-[10.5px] font-semibold text-sky-200 tabular-nums">
              +{extraCount} lainnya
            </span>
          )}
        </div>

        {topItem && (
          <p className="mt-1.5 truncate text-[11.5px] text-zinc-200/85">
            {isTopRedacted
              ? "Detail notifikasi disembunyikan"
              : topMode === "sender" && !stackHoverPaused
                ? "Isi tersembunyi • arahkan kursor untuk buka"
                : topItem.preview || topItem.title}
          </p>
        )}

        <div className="mt-1.5 flex items-center justify-between text-[10px] text-zinc-400">
          <span>Klik untuk buka tumpukan</span>
          {stackHoverPaused && (
            <span className="flex items-center gap-1 text-sky-300">
              <PauseCircle className="h-3 w-3" />
              Auto-dismiss dijeda
            </span>
          )}
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ type: "spring", stiffness: 360, damping: 29 }}
      onMouseEnter={() => setStackHoverPaused(true)}
      onMouseLeave={() => setStackHoverPaused(false)}
      className="w-[412px] px-3.5 py-3"
    >
      {/* Stack Header */}
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2">
          <Layers className="h-3.5 w-3.5 text-sky-300" />
          <span className="text-[12px] font-semibold text-white">
            Luminous Stack ({notifications.length})
          </span>
          {stackHoverPaused && (
            <span className="flex items-center gap-1 rounded-full bg-sky-400/15 px-2 py-0.5 text-[10px] font-medium text-sky-200">
              <PauseCircle className="h-2.5 w-2.5" />
              Auto-dismiss dijeda
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={openNotificationCenter}
            className="rounded-lg px-2 py-0.5 text-[10.5px] font-medium text-sky-300 transition-colors hover:bg-white/10 hover:text-sky-200 cursor-pointer"
          >
            Pusat
          </button>
          <button
            type="button"
            onClick={toggleStackExpanded}
            className="rounded-lg px-2 py-0.5 text-[10.5px] font-medium text-zinc-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
          >
            Ringkas
          </button>
          <button
            type="button"
            onClick={clearStack}
            className="flex items-center gap-1 rounded-lg bg-white/8 px-2 py-0.5 text-[10.5px] font-medium text-zinc-200 transition-colors hover:bg-rose-500/25 hover:text-rose-200 cursor-pointer"
          >
            <Trash2 className="h-3 w-3" />
            Bersihkan
          </button>
        </div>
      </div>

      {/* Scrollable Soft Blue-Violet Glass List (max 5 visible cards) */}
      <div className="aura-stack-scroll flex max-h-[214px] flex-col gap-1.5 overflow-y-auto pr-1">
        <AnimatePresence initial={false}>
          {visibleExpanded.map((item) => {
            const accent = resolveAppVisualIdentity(
              item.app,
              item.category,
              item.accentColor,
            );
            const itemMode = getEffectiveModeForApp([
              item.appId,
              item.aumid,
              item.packageIdentity,
              item.app,
            ]);
            const itemRedacted = itemMode === "private" || itemMode === "app";
            return (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0, y: -6, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, x: 16, scale: 0.96 }}
                transition={{ duration: 0.18 }}
                className="group flex items-start justify-between gap-2.5 rounded-2xl border border-indigo-300/15 bg-gradient-to-br from-sky-500/10 via-indigo-500/10 to-violet-500/12 px-3 py-2 backdrop-blur-md transition-colors hover:border-sky-300/30"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {item.icon ? (
                      <img
                        src={item.icon}
                        alt={item.app}
                        className="h-3.5 w-3.5 shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <span
                        className="inline-block h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: accent.color }}
                      />
                    )}
                    <span className="truncate text-[11.5px] font-semibold text-white">
                      {itemRedacted ? item.app : item.sender}
                    </span>
                    <span className="text-[10px] text-zinc-400">
                      • {item.app} • {item.timestamp}
                    </span>
                  </div>
                  <p className="mt-0.5 line-clamp-1 text-[11px] text-zinc-200/85">
                    {itemRedacted
                      ? "Konten disembunyikan oleh Privacy Shield"
                      : item.preview || item.title}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => dismissStackItem(item.id)}
                  aria-label={`Tutup notifikasi ${item.sender}`}
                  className="shrink-0 rounded-full p-1 text-zinc-400 transition-colors hover:bg-white/15 hover:text-white cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>

        {overflowCount > 0 && (
          <p className="py-0.5 text-center text-[10px] text-zinc-400">
            +{overflowCount} notifikasi lainnya di antrean
          </p>
        )}
      </div>
    </motion.div>
  );
}
