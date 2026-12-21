import {
  Activity,
  BatteryCharging,
  Bell,
  Bluetooth,
  CheckCircle2,
  Cpu,
  Music2,
  Plug,
  RefreshCw,
  Server,
  Shield,
  Unplug,
  Wifi,
  AlertTriangle,
} from "lucide-react";
import { usePrivacyStore } from "../store/usePrivacyStore";
import type {
  ConnectivitySnapshot,
  PrivacyShieldMode,
} from "../types/aura";

interface ConnectivityDashboardTabProps {
  snapshot: ConnectivitySnapshot | null;
  onRefresh: () => void;
  onConnectorControl: (action: "connect" | "disconnect" | "reconnect") => void;
  onBridgeControl: (action: "connect" | "disconnect") => void;
  onRequestWinAccess: () => void;
  onReconcileNotifications: () => void;
}

function StatusPill({
  ok,
  label,
}: {
  ok: boolean;
  label: string;
}) {
  return (
    <span
      className={[
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold",
        ok
          ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
          : "border-amber-400/35 bg-amber-500/15 text-amber-200",
      ].join(" ")}
    >
      {ok ? (
        <CheckCircle2 className="h-3 w-3 text-emerald-300" />
      ) : (
        <AlertTriangle className="h-3 w-3 text-amber-300" />
      )}
      {label}
    </span>
  );
}

function formatIsoTime(iso: string | null | undefined): string {
  if (!iso) return "Belum ada event";
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function ConnectivityDashboardTab({
  snapshot,
  onRefresh,
  onConnectorControl,
  onBridgeControl,
  onRequestWinAccess,
  onReconcileNotifications,
}: ConnectivityDashboardTabProps) {
  const privacyMode = usePrivacyStore((s) => s.mode);
  const excludedApps = usePrivacyStore((s) => s.excludedApps);
  const appModeOverrides = usePrivacyStore((s) => s.appModeOverrides);
  const setAppPrivacyOverride = usePrivacyStore((s) => s.setAppPrivacyOverride);
  const toggleExcludedApp = usePrivacyStore((s) => s.toggleExcludedApp);

  const connector = snapshot?.connector;
  const listenerAllowed = connector?.state === "allowed";
  const processRunning = Boolean(snapshot?.connectorProcessRunning);
  const bridgeActive = Boolean(snapshot?.bridge.active);
  const mediaConnected = Boolean(snapshot?.media.connected);

  const findProvider = (id: string) =>
    snapshot?.providers.find((p) => p.id === id);

  const batteryProv = findProvider("battery");
  const powerProv = findProvider("power");
  const networkProv = findProvider("network");
  const bluetoothProv = findProvider("bluetooth");

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      {/* Top Diagnostics Header */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#438DFF]" />
              <h2 className="text-[13.5px] font-semibold text-white">
                Connectivity & Diagnostics Dashboard
              </h2>
            </div>
            <p className="mt-1 text-[11px] text-zinc-400">
              Event terverifikasi terakhir:{" "}
              <span className="font-medium text-zinc-200 tabular-nums">
                {formatIsoTime(snapshot?.lastSuccessfulEventAt)}
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-1.5 text-[11.5px] font-medium text-zinc-200 transition-colors hover:bg-white/10 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh Diagnostik
          </button>
        </div>
      </section>

      {/* 9 Real Integration Status Cards */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {/* 1. Windows Notification Listener */}
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 backdrop-blur-md">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-sky-300" />
              <h3 className="text-[12.5px] font-semibold text-white">
                Windows Notification Listener
              </h3>
            </div>
            <StatusPill
              ok={listenerAllowed}
              label={connector?.state ?? "memuat"}
            />
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-zinc-300">
            {connector?.message ?? "Memeriksa status listener..."}
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={onReconcileNotifications}
              className="rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white/10 cursor-pointer"
            >
              Sinkronkan
            </button>
          </div>
        </section>

        {/* 2. Notification Access Permission */}
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 backdrop-blur-md">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-violet-300" />
              <h3 className="text-[12.5px] font-semibold text-white">
                Izin Akses Notifikasi
              </h3>
            </div>
            <StatusPill
              ok={connector?.accessStatus === "Allowed"}
              label={connector?.accessStatus ?? "Tidak diketahui"}
            />
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">
            MSIX:{" "}
            <span className="text-zinc-200">
              {connector?.packagedIdentity ? "Terpaket" : "Unpackaged"}
            </span>
            {connector?.hresult ? ` • HRESULT ${connector.hresult}` : ""}
          </p>
          {!listenerAllowed && (
            <p className="mt-1.5 rounded-lg border border-amber-400/20 bg-amber-500/10 px-2.5 py-1.5 text-[10.5px] text-amber-200">
              Buka Windows Settings → Privacy &amp; security → Notifications atau klik Minta Izin.
            </p>
          )}
          <div className="mt-2.5">
            <button
              type="button"
              onClick={onRequestWinAccess}
              className="rounded-lg border border-blue-400/35 bg-blue-500/15 px-2.5 py-1 text-[11px] font-medium text-blue-200 hover:bg-blue-500/25 cursor-pointer"
            >
              Minta Izin Notifikasi
            </button>
          </div>
        </section>

        {/* 3. Windows Native Connector */}
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 backdrop-blur-md">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-sky-300" />
              <h3 className="text-[12.5px] font-semibold text-white">
                Windows Native Connector
              </h3>
            </div>
            <StatusPill
              ok={processRunning}
              label={processRunning ? "Berjalan" : "Terhenti"}
            />
          </div>
          <p className="mt-2 text-[11px] text-zinc-400">
            Proses C# WinRT/MSIX untuk notifikasi, SMTC media, &amp; hardware events.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {processRunning ? (
              <>
                <button
                  type="button"
                  onClick={() => onConnectorControl("reconnect")}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white/10 cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  Hubungkan Ulang
                </button>
                <button
                  type="button"
                  onClick={() => onConnectorControl("disconnect")}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/15 px-2.5 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                >
                  <Unplug className="h-3 w-3" />
                  Putuskan
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => onConnectorControl("connect")}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
              >
                <Plug className="h-3 w-3" />
                Sambungkan
              </button>
            )}
          </div>
        </section>

        {/* 4. Local Secure Bridge */}
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 backdrop-blur-md">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4 text-indigo-300" />
              <h3 className="text-[12.5px] font-semibold text-white">
                Local Secure Bridge
              </h3>
            </div>
            <StatusPill
              ok={bridgeActive}
              label={bridgeActive ? "Aktif" : "Nonaktif"}
            />
          </div>
          <p className="mt-2 text-[11px] text-zinc-400">
            http://{snapshot?.bridge.host ?? "127.0.0.1"}:
            {snapshot?.bridge.port ?? 47821} • Token:{" "}
            {snapshot?.bridge.tokenRequired ? "Wajib" : "Opsional"}
          </p>
          <p className="mt-0.5 text-[10.5px] text-zinc-500">
            Event terakhir: {formatIsoTime(snapshot?.bridge.lastEventAt)}
            {snapshot?.bridge.lastError ? ` • ${snapshot.bridge.lastError}` : ""}
          </p>
          <div className="mt-2.5">
            {bridgeActive ? (
              <button
                type="button"
                onClick={() => onBridgeControl("disconnect")}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/15 px-2.5 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-500/25 cursor-pointer"
              >
                <Unplug className="h-3 w-3" />
                Putuskan Bridge
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onBridgeControl("connect")}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
              >
                <Plug className="h-3 w-3" />
                Aktifkan Bridge
              </button>
            )}
          </div>
        </section>

        {/* 5. Media Session Integration */}
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 backdrop-blur-md">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Music2 className="h-4 w-4 text-sky-300" />
              <h3 className="text-[12.5px] font-semibold text-white">
                Media Session (SMTC)
              </h3>
            </div>
            <StatusPill
              ok={mediaConnected}
              label={mediaConnected ? "Sesi Aktif" : "Tidak Ada Sesi"}
            />
          </div>
          <p className="mt-2 truncate text-[11px] text-zinc-300">
            {mediaConnected
              ? `${snapshot?.media.sourceApp ?? "Media"}: ${snapshot?.media.title ?? ""}`
              : `Sesi terdeteksi: ${snapshot?.media.sessionsCount ?? 0}`}
          </p>
          <p className="mt-0.5 text-[10.5px] text-zinc-500">
            Update terakhir: {formatIsoTime(snapshot?.media.lastEventAt)}
          </p>
        </section>

        {/* 6. Battery & Power */}
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 backdrop-blur-md">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BatteryCharging className="h-4 w-4 text-emerald-300" />
              <h3 className="text-[12.5px] font-semibold text-white">
                Baterai &amp; Daya
              </h3>
            </div>
            <StatusPill
              ok={Boolean(batteryProv?.available && powerProv?.available)}
              label={
                batteryProv?.available && powerProv?.available
                  ? "Terverifikasi"
                  : "Tidak Tersedia"
              }
            />
          </div>
          <p className="mt-2 text-[11px] text-zinc-400">
            {batteryProv?.reason ?? "Memeriksa powerMonitor..."}
          </p>
        </section>

        {/* 7. Network Connectivity */}
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 backdrop-blur-md">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wifi className="h-4 w-4 text-sky-300" />
              <h3 className="text-[12.5px] font-semibold text-white">
                Konektivitas Jaringan
              </h3>
            </div>
            <StatusPill
              ok={Boolean(networkProv?.available)}
              label={networkProv?.available ? "Terverifikasi" : "Tidak Tersedia"}
            />
          </div>
          <p className="mt-2 text-[11px] text-zinc-400">
            {networkProv?.reason ?? "Memeriksa adapter jaringan..."}
          </p>
        </section>

        {/* 8. Bluetooth Monitoring */}
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 backdrop-blur-md">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bluetooth className="h-4 w-4 text-indigo-300" />
              <h3 className="text-[12.5px] font-semibold text-white">
                Monitoring Bluetooth
              </h3>
            </div>
            <StatusPill
              ok={Boolean(bluetoothProv?.available)}
              label={
                bluetoothProv?.available ? "Terverifikasi" : "Tidak Tersedia"
              }
            />
          </div>
          <p className="mt-2 text-[11px] text-zinc-400">
            {bluetoothProv?.reason ?? "Memeriksa adaptor Bluetooth..."}
          </p>
        </section>
      </div>

      {/* 9. Privacy Shield Summary */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-md">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#438DFF]" />
            <h3 className="text-[12.5px] font-semibold text-white">
              Privacy Shield &amp; Windows Focus
            </h3>
          </div>
          <StatusPill ok={true} label={`Mode: ${privacyMode}`} />
        </div>
        <p className="mt-1.5 text-[11px] text-zinc-400">
          Aplikasi dikecualikan: {excludedApps.length} • Focus/DND Windows:{" "}
          <span className="text-zinc-200">
            {connector?.focusSupported
              ? `${connector.focusState} (${connector.focusMessage ?? ""})`
              : "Tidak didukung pada sesi ini"}
          </span>
        </p>
      </section>

      {/* Detected Application List & Per-App Notification Preferences */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-md">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-[13px] font-semibold text-white">
              Aplikasi Terdeteksi &amp; Preferensi Per Aplikasi
            </h3>
            <p className="text-[11px] text-zinc-400">
              Diisi otomatis dari identitas aplikasi nyata yang terdeteksi di Windows
            </p>
          </div>
          <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10.5px] font-medium text-zinc-300 tabular-nums">
            {snapshot?.detectedApps.length ?? 0} aplikasi
          </span>
        </div>

        {!snapshot?.detectedApps.length ? (
          <p className="rounded-xl border border-white/8 bg-black/20 px-3 py-4 text-center text-[11.5px] text-zinc-500">
            Belum ada aplikasi terdeteksi pada sesi ini.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {snapshot.detectedApps.map((app) => {
              const key = app.appId.toLowerCase();
              const currentOverride = appModeOverrides[key] ?? "default";
              const isExcluded = excludedApps.some(
                (x) =>
                  x.toLowerCase() === app.displayName.toLowerCase() ||
                  x.toLowerCase() === key,
              );
              return (
                <div
                  key={app.appId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/25 px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[12px] font-semibold text-white">
                        {app.displayName}
                      </span>
                      <span className="rounded-full border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[9.5px] uppercase text-zinc-400">
                        {app.appType}
                      </span>
                    </div>
                    <p className="truncate text-[10px] text-zinc-500">
                      {app.packageIdentity ?? app.aumid ?? app.appId}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      aria-label={`Mode privasi untuk ${app.displayName}`}
                      value={currentOverride}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAppPrivacyOverride(
                          app.appId,
                          val === "default"
                            ? null
                            : (val as Exclude<PrivacyShieldMode, "presentation">),
                        );
                      }}
                      className="rounded-lg border border-white/15 bg-[#0B1320] px-2 py-1 text-[11px] text-zinc-200 focus:border-[#438DFF] focus:outline-none"
                    >
                      <option value="default">Ikuti Global</option>
                      <option value="full">Full Preview</option>
                      <option value="sender">Sender Only</option>
                      <option value="app">App Only</option>
                      <option value="private">Private Mode</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => toggleExcludedApp(app.appId)}
                      className={[
                        "rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                        isExcluded
                          ? "border-rose-400/40 bg-rose-500/20 text-rose-200"
                          : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10",
                      ].join(" ")}
                    >
                      {isExcluded ? "Dikecualikan" : "Kecualikan"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
