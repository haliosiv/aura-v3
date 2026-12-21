import { useMemo, useState, type KeyboardEvent } from "react";
import {
  Bell,
  BellOff,
  ChevronDown,
  ChevronUp,
  Info,
  Search,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import {
  getAppGroupKey,
  groupNotificationsByApp,
} from "../lib/notificationRouter";
import { resolveAppVisualIdentity } from "../lib/notifications";
import type { UniversalNotification } from "../types/aura";

interface NotificationCenterTabProps {
  notifications: UniversalNotification[];
  mutedUntilByApp: Record<string, number>;
  onDismissLocal: (id: string) => void;
  onClearAll: () => void;
  onMuteApp: (app: string) => void;
  onUnmuteApp: (app: string) => void;
}

function AppGroupIcon({ item }: { item: UniversalNotification }) {
  const [failed, setFailed] = useState(false);
  const accent = resolveAppVisualIdentity(
    item.app,
    item.category,
    item.accentColor,
  );

  if (item.icon && !failed) {
    return (
      <img
        src={item.icon}
        alt={item.app}
        onError={() => setFailed(true)}
        className="h-6 w-6 shrink-0 rounded-full border border-white/15 object-cover"
      />
    );
  }

  return (
    <span
      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/15"
      style={{ backgroundColor: accent.badgeBg, color: accent.color }}
    >
      <Bell className="h-3.5 w-3.5" />
    </span>
  );
}

export function NotificationCenterTab({
  notifications,
  mutedUntilByApp,
  onDismissLocal,
  onClearAll,
  onMuteApp,
  onUnmuteApp,
}: NotificationCenterTabProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedAppKey, setSelectedAppKey] = useState<string>("all");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const now = Date.now();

  const appFilterOptions = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number }>();
    for (const item of notifications) {
      const key = getAppGroupKey(item);
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, { key, label: item.app, count: 1 });
      }
    }
    return Array.from(map.values());
  }, [notifications]);

  const filteredNotifications = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return notifications.filter((item) => {
      if (selectedAppKey !== "all" && getAppGroupKey(item) !== selectedAppKey) {
        return false;
      }
      if (!query) return true;
      return (
        item.app.toLowerCase().includes(query) ||
        item.title.toLowerCase().includes(query) ||
        item.body.toLowerCase().includes(query) ||
        item.sender.toLowerCase().includes(query) ||
        (item.aumid?.toLowerCase().includes(query) ?? false)
      );
    });
  }, [notifications, searchQuery, selectedAppKey]);

  const grouped = useMemo(
    () => groupNotificationsByApp(filteredNotifications),
    [filteredNotifications],
  );
  const groupEntries = Object.entries(grouped);

  const activeMutedApps = Object.entries(mutedUntilByApp).filter(
    ([, until]) => until > now,
  );

  const toggleCard = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCardKeyDown = (e: KeyboardEvent<HTMLDivElement>, id: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggleCard(id);
    }
  };

  const resetFilters = () => {
    setSearchQuery("");
    setSelectedAppKey("all");
  };

  return (
    <div
      className="mx-auto flex max-w-3xl flex-col gap-4"
      role="region"
      aria-label="Pusat Notifikasi Aura"
    >
      {/* Top Bar: Memory-only & Local vs Windows distinction */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-[13.5px] font-semibold text-white">
                Pusat Notifikasi Aura
              </h2>
              <span className="rounded-full border border-sky-400/25 bg-sky-500/15 px-2 py-0.5 text-[10px] font-medium text-sky-200">
                Memory-Only ({notifications.length})
              </span>
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-400">
              <Info className="h-3.5 w-3.5 shrink-0 text-sky-300" />
              <span>
                Menutup atau membersihkan riwayat di sini hanya menghapus data lokal Aura dan{" "}
                <strong className="font-medium text-zinc-200">
                  tidak menghapus notifikasi asli Windows
                </strong>
                .
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={onClearAll}
            disabled={notifications.length === 0}
            className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-1.5 text-[11.5px] font-medium text-zinc-200 transition-colors hover:border-rose-400/40 hover:bg-rose-500/20 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Bersihkan Riwayat Aura
          </button>
        </div>

        {/* Search & App Filters */}
        <div className="mt-3.5 flex flex-col gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && searchQuery) {
                  e.stopPropagation();
                  setSearchQuery("");
                }
              }}
              aria-label="Cari notifikasi"
              placeholder="Cari judul, isi, pengirim, atau nama aplikasi..."
              className="w-full rounded-xl border border-white/10 bg-black/30 py-2 pl-9 pr-8 text-[12px] text-white placeholder:text-zinc-500 focus:border-[#438DFF]/60 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Hapus pencarian"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {appFilterOptions.length > 0 && (
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Filter berdasarkan aplikasi"
            >
              <button
                type="button"
                onClick={() => setSelectedAppKey("all")}
                className={[
                  "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                  selectedAppKey === "all"
                    ? "border-[#438DFF] bg-[#438DFF]/20 text-white"
                    : "border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.08]",
                ].join(" ")}
              >
                Semua ({notifications.length})
              </button>
              {appFilterOptions.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setSelectedAppKey(opt.key)}
                  className={[
                    "max-w-[180px] truncate rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                    selectedAppKey === opt.key
                      ? "border-[#438DFF] bg-[#438DFF]/20 text-white"
                      : "border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.08]",
                  ].join(" ")}
                >
                  {opt.label} ({opt.count})
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Active Muted Apps Bar */}
        {activeMutedApps.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2.5">
            <span className="text-[10.5px] text-zinc-400">
              Disenyapkan (1 jam):
            </span>
            {activeMutedApps.map(([appKey]) => (
              <button
                key={appKey}
                type="button"
                onClick={() => onUnmuteApp(appKey)}
                className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/15 px-2.5 py-0.5 text-[10.5px] font-medium text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                title="Klik untuk mengaktifkan kembali notifikasi aplikasi ini"
              >
                <Volume2 className="h-3 w-3" />
                {appKey} • Aktifkan
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Empty States */}
      {notifications.length === 0 ? (
        <section className="flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/[0.02] px-6 py-12 text-center backdrop-blur-md">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05] text-sky-300">
            <Bell className="h-5 w-5" />
          </span>
          <h3 className="mt-3 text-[13.5px] font-semibold text-white">
            Belum Ada Notifikasi Nyata
          </h3>
          <p className="mt-1 max-w-md text-[11.5px] leading-relaxed text-zinc-400">
            Notifikasi dari Windows 11 Native Connector atau Aura Connect akan muncul di sini dan
            disimpan di memori sementara (tidak ditulis ke disk).
          </p>
        </section>
      ) : groupEntries.length === 0 ? (
        <section className="flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/[0.02] px-6 py-10 text-center backdrop-blur-md">
          <h3 className="text-[13px] font-semibold text-white">
            Tidak ada notifikasi yang cocok
          </h3>
          <p className="mt-1 text-[11.5px] text-zinc-400">
            Coba ubah kata kunci pencarian atau filter aplikasi.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-3 rounded-xl border border-[#438DFF]/40 bg-[#438DFF]/15 px-3 py-1.5 text-[11.5px] font-medium text-sky-200 hover:bg-[#438DFF]/25 cursor-pointer"
          >
            Reset Filter
          </button>
        </section>
      ) : (
        <div className="flex flex-col gap-3">
          {groupEntries.map(([appKey, items]) => {
            const first = items[0];
            const isMuted = (mutedUntilByApp[first.app.toLowerCase()] ?? 0) > now;
            return (
              <section
                key={appKey}
                className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 backdrop-blur-md"
              >
                {/* Application Group Header */}
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <AppGroupIcon item={first} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[12.5px] font-semibold text-white">
                          {first.app}
                        </span>
                        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium text-zinc-300 tabular-nums">
                          {items.length}
                        </span>
                        {first.appType && first.appType !== "unknown" && (
                          <span className="rounded-full border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[9.5px] uppercase text-zinc-400">
                            {first.appType}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      isMuted ? onUnmuteApp(first.app) : onMuteApp(first.app)
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10.5px] font-medium text-zinc-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    {isMuted ? (
                      <>
                        <Volume2 className="h-3 w-3 text-amber-300" />
                        Aktifkan Lagi
                      </>
                    ) : (
                      <>
                        <BellOff className="h-3 w-3" />
                        Senyapkan 1 Jam
                      </>
                    )}
                  </button>
                </div>

                {/* Cards inside group */}
                <div className="flex flex-col gap-2">
                  {items.map((item) => {
                    const isExpanded = Boolean(expandedIds[item.id]);
                    return (
                      <div
                        key={item.id}
                        role="button"
                        tabIndex={0}
                        aria-expanded={isExpanded}
                        onClick={() => toggleCard(item.id)}
                        onKeyDown={(e) => handleCardKeyDown(e, item.id)}
                        className="group min-w-0 overflow-hidden rounded-xl border border-white/10 bg-black/25 p-3 text-left transition-colors hover:border-sky-300/30 focus:border-[#438DFF] focus:outline-none cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="max-w-full break-words text-[12px] font-semibold text-white">
                                {item.title}
                              </span>
                              {item.hasExplicitSender &&
                                item.sender !== item.title && (
                                  <span className="truncate text-[10.5px] text-sky-300">
                                    • {item.sender}
                                  </span>
                                )}
                              <span className="text-[10px] text-zinc-500 tabular-nums">
                                • {item.timestamp}
                              </span>
                            </div>

                            {!isExpanded ? (
                              <p className="mt-1 line-clamp-2 break-words text-[11.5px] text-zinc-300">
                                {item.body || item.preview || "Tidak ada isi teks."}
                              </p>
                            ) : (
                              <div className="mt-2 space-y-2 border-t border-white/8 pt-2">
                                <p className="whitespace-pre-wrap break-words text-[11.5px] leading-relaxed text-zinc-200">
                                  {item.body || item.preview || "Tidak ada isi teks."}
                                </p>
                                <div className="flex flex-wrap items-center gap-2 text-[10px] text-zinc-400">
                                  <span>Sumber: {item.source}</span>
                                  <span>• Kategori: {item.category}</span>
                                  {item.packageIdentity && (
                                    <span className="break-all">
                                      • Package: {item.packageIdentity}
                                    </span>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            <span className="rounded-md p-1 text-zinc-400 group-hover:text-zinc-200">
                              {isExpanded ? (
                                <ChevronUp className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" />
                              )}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDismissLocal(item.id);
                              }}
                              aria-label={`Tutup notifikasi ${item.title} di Aura (lokal)`}
                              title="Tutup di Aura (lokal saja)"
                              className="rounded-full p-1 text-zinc-400 transition-colors hover:bg-rose-500/20 hover:text-rose-200 cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
