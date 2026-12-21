import { motion } from "framer-motion";
import {
  ArrowDownToLine,
  BatteryCharging,
  Bluetooth,
  CheckCircle2,
  Monitor,
  Moon,
  Sparkles,
  Usb,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from "lucide-react";
import { useAuraStore } from "../../store/useAuraStore";

export function SystemStateIsland() {
  const systemState = useAuraStore((s) => s.systemState);
  const returnToIdle = useAuraStore((s) => s.returnToIdle);

  const { kind, title, subtitle, percent, indeterminate, muted } = systemState;

  if (kind === "charging") {
    return (
      <motion.div
        layout
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        transition={{ type: "spring", stiffness: 420, damping: 30 }}
        className="flex items-center gap-3 px-4 py-2.5"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
          <BatteryCharging className="h-4 w-4" />
        </span>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[12.5px] font-semibold text-white">
              {title}
            </span>
            <span className="text-[12px] font-bold text-emerald-400 tabular-nums">
              {percent}%
            </span>
          </div>
          <p className="text-[10.5px] text-zinc-400">{subtitle}</p>
        </div>

        <button
          type="button"
          onClick={returnToIdle}
          aria-label="Tutup status daya"
          className="ml-1 rounded-full p-1 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </motion.div>
    );
  }

  if (kind === "download") {
    return (
      <motion.div
        layout
        initial={{ opacity: 0, y: -4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ type: "spring", stiffness: 400, damping: 30 }}
        className="w-[332px] px-4 py-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sky-500/20 text-sky-400">
              <ArrowDownToLine className="h-3.5 w-3.5" />
            </span>
            <span className="text-[12.5px] font-semibold text-white">
              {title}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {!indeterminate && (
              <span className="text-[12px] font-semibold text-sky-300 tabular-nums">
                {percent}%
              </span>
            )}
            <button
              type="button"
              onClick={returnToIdle}
              aria-label="Tutup unduhan"
              className="rounded-full p-0.5 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <p className="mt-1 truncate text-[11px] text-zinc-400">{subtitle}</p>

        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          {indeterminate ? (
            <div className="h-full w-2/5 animate-pulse rounded-full bg-gradient-to-r from-sky-400 to-indigo-400" />
          ) : (
            <div
              className="h-full origin-left rounded-full bg-gradient-to-r from-sky-400 to-indigo-400 transition-transform duration-300"
              style={{
                width: "100%",
                transform: `scaleX(${Math.max(0.03, percent / 100)})`,
              }}
            />
          )}
        </div>
      </motion.div>
    );
  }

  if (kind === "audio") {
    const AudioIcon = muted || percent === 0 ? VolumeX : Volume2;
    return (
      <motion.div
        layout
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        transition={{ type: "spring", stiffness: 440, damping: 30 }}
        className="flex w-[276px] items-center gap-3 px-4 py-2.5"
      >
        <span
          className={[
            "flex h-7 w-7 shrink-0 items-center justify-center rounded-full",
            muted
              ? "bg-rose-500/20 text-rose-300"
              : "bg-sky-500/20 text-sky-300",
          ].join(" ")}
        >
          <AudioIcon className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[12px] font-semibold text-white">
              {title}
            </span>
            <span className="text-[11.5px] font-bold text-sky-300 tabular-nums">
              {muted ? "Mute" : `${percent}%`}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full origin-left rounded-full bg-gradient-to-r from-sky-400 to-indigo-400 transition-transform duration-150"
              style={{
                width: "100%",
                transform: `scaleX(${muted ? 0 : Math.max(0.02, percent / 100)})`,
              }}
            />
          </div>
        </div>
      </motion.div>
    );
  }

  if (
    kind === "bluetooth" ||
    kind === "network" ||
    kind === "usb" ||
    kind === "display" ||
    kind === "power"
  ) {
    const EventIcon =
      kind === "bluetooth"
        ? Bluetooth
        : kind === "network"
          ? Wifi
          : kind === "usb"
            ? Usb
            : kind === "display"
              ? Monitor
              : Moon;
    return (
      <motion.div
        layout
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        transition={{ type: "spring", stiffness: 430, damping: 29 }}
        className="flex max-w-[340px] items-center gap-2.5 px-4 py-2.5"
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sky-500/20 text-sky-300">
          <EventIcon className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12.5px] font-semibold text-white">
            {title}
          </p>
          <p className="truncate text-[10.5px] text-zinc-300/80">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={returnToIdle}
          aria-label="Tutup status sistem"
          className="ml-1 shrink-0 rounded-full p-1 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </motion.div>
    );
  }

  if (kind === "ai") {
    return (
      <motion.div
        layout
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        transition={{ type: "spring", stiffness: 420, damping: 30 }}
        className="flex items-center gap-3 px-4 py-2.5"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-violet-500/20 text-violet-300">
          <Sparkles className="h-4 w-4 animate-pulse" />
        </span>

        <div>
          <p className="text-[12.5px] font-semibold text-white">{title}</p>
          <p className="text-[10.5px] text-zinc-300/80">{subtitle}</p>
        </div>

        <button
          type="button"
          onClick={returnToIdle}
          aria-label="Tutup status AI"
          className="ml-1 rounded-full p-1 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </motion.div>
    );
  }

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ type: "spring", stiffness: 440, damping: 28 }}
      className="flex items-center gap-2.5 px-4 py-2.5"
    >
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
        <CheckCircle2 className="h-3.5 w-3.5" />
      </span>
      <div>
        <p className="text-[12.5px] font-semibold text-white">{title}</p>
        <p className="text-[10.5px] text-zinc-300/80">{subtitle}</p>
      </div>
    </motion.div>
  );
}
