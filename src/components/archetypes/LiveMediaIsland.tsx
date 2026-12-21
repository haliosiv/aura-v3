import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  ChevronUp,
  Music2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from "lucide-react";
import { useAuraStore } from "../../store/useAuraStore";

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function MiniEqualizer({
  isPlaying,
  color,
}: {
  isPlaying: boolean;
  color: string;
}) {
  return (
    <span className="flex h-3.5 items-end gap-[2px]" aria-hidden="true">
      {[0, 1, 2, 3].map((bar) => (
        <span
          key={bar}
          className={[
            "w-[2.5px] rounded-full origin-bottom",
            isPlaying ? `aura-eq-bar aura-eq-bar-${bar}` : "h-1.5 opacity-45",
          ].join(" ")}
          style={{
            backgroundColor: color,
            height: isPlaying ? "12px" : "5px",
          }}
        />
      ))}
    </span>
  );
}

export function LiveMediaIsland() {
  const media = useAuraStore((s) => s.media);
  const toggleMediaPlay = useAuraStore((s) => s.toggleMediaPlay);
  const toggleMediaExpanded = useAuraStore((s) => s.toggleMediaExpanded);
  const nextTrack = useAuraStore((s) => s.nextTrack);
  const prevTrack = useAuraStore((s) => s.prevTrack);
  const tickMediaProgress = useAuraStore((s) => s.tickMediaProgress);
  const seekMedia = useAuraStore((s) => s.seekMedia);
  const [artworkFailed, setArtworkFailed] = useState(false);

  useEffect(() => {
    setArtworkFailed(false);
  }, [media.artworkUrl]);

  useEffect(() => {
    if (!media.isPlaying) return;
    const intervalId = window.setInterval(() => {
      tickMediaProgress();
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [media.isPlaying, tickMediaProgress]);

  const progressPct =
    media.durationSec > 0
      ? Math.min(100, Math.max(0, (media.elapsedSec / media.durationSec) * 100))
      : 0;
  const canSeek = media.canSeek !== false && media.durationSec > 0;
  const canPrev = media.canPrevious !== false;
  const canNext = media.canNext !== false;
  const canPlayPause = media.canPlayPause !== false;

  if (!media.expanded) {
    return (
      <motion.div
        layout
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        transition={{ type: "spring", stiffness: 440, damping: 32 }}
        onClick={toggleMediaExpanded}
        className="flex cursor-pointer items-center gap-2.5 px-3 py-2"
      >
        {media.artworkUrl && !artworkFailed ? (
          <img
            src={media.artworkUrl}
            alt={media.title}
            onError={() => setArtworkFailed(true)}
            className="h-6 w-6 shrink-0 rounded-lg border border-white/15 object-cover shadow-inner"
          />
        ) : (
          <span
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-white/15 shadow-inner"
            style={{
              background: `linear-gradient(135deg, ${media.dominantColor}, ${media.secondaryColor})`,
            }}
          >
            <Music2 className="h-3.5 w-3.5 text-white drop-shadow" />
          </span>
        )}

        <span className="max-w-[148px] truncate text-[12.5px] font-medium text-white">
          {media.title}
        </span>

        <MiniEqualizer isPlaying={media.isPlaying} color={media.dominantColor} />
      </motion.div>
    );
  }

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ type: "spring", stiffness: 380, damping: 30 }}
      className="w-[368px] px-4 py-3.5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {media.artworkUrl && !artworkFailed ? (
            <img
              src={media.artworkUrl}
              alt={media.title}
              onError={() => setArtworkFailed(true)}
              className="h-11 w-11 shrink-0 rounded-xl border border-white/15 object-cover shadow-md"
            />
          ) : (
            <div
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/15 shadow-md"
              style={{
                background: `linear-gradient(135deg, ${media.dominantColor}, ${media.secondaryColor})`,
              }}
            >
              <Music2 className="h-5 w-5 text-white drop-shadow" />
            </div>
          )}

          <div className="min-w-0">
            <p className="truncate text-[13.5px] font-semibold text-white">
              {media.title}
            </p>
            <p className="truncate text-[11.5px] text-zinc-300/80">
              {media.artist || media.sourceApp || "Media"}
              {media.sourceApp && media.artist ? ` • ${media.sourceApp}` : ""}
            </p>
          </div>
        </div>

        <MiniEqualizer isPlaying={media.isPlaying} color={media.dominantColor} />
      </div>

      {/* Progress Bar */}
      <div className="mt-3">
        <button
          type="button"
          disabled={!canSeek}
          aria-label={
            canSeek ? "Geser posisi lagu" : "Seek tidak didukung sesi ini"
          }
          onClick={(e) => {
            if (!canSeek) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const pct = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
            seekMedia(pct);
          }}
          className={[
            "group relative flex h-3 w-full items-center",
            canSeek ? "cursor-pointer" : "cursor-default opacity-75",
          ].join(" ")}
        >
          <span className="h-1.5 w-full overflow-hidden rounded-full bg-white/12">
            <span
              className="block h-full origin-left rounded-full transition-transform duration-300"
              style={{
                width: "100%",
                transform: `scaleX(${progressPct / 100})`,
                background: `linear-gradient(90deg, ${media.dominantColor}, ${media.secondaryColor})`,
              }}
            />
          </span>
        </button>

        <div className="flex justify-between text-[10px] text-zinc-400 tabular-nums">
          <span>{formatDuration(media.elapsedSec)}</span>
          <span>{formatDuration(media.durationSec)}</span>
        </div>
      </div>

      {/* Transport Controls */}
      <div className="mt-2.5 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!canPrev}
            onClick={prevTrack}
            aria-label="Lagu sebelumnya"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/8 text-zinc-200 transition-colors hover:bg-white/16 hover:text-white disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
          >
            <SkipBack className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            disabled={!canPlayPause}
            onClick={toggleMediaPlay}
            aria-label={media.isPlaying ? "Jeda" : "Putar"}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-950 transition-transform hover:scale-105 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            style={{ backgroundColor: media.dominantColor }}
          >
            {media.isPlaying ? (
              <Pause className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Play className="h-3.5 w-3.5 translate-x-[0.5px] fill-current" />
            )}
          </button>

          <button
            type="button"
            disabled={!canNext}
            onClick={nextTrack}
            aria-label="Lagu berikutnya"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/8 text-zinc-200 transition-colors hover:bg-white/16 hover:text-white disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={toggleMediaExpanded}
          className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/6 px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-white/12 hover:text-white cursor-pointer"
        >
          <ChevronUp className="h-3.5 w-3.5" />
          Ringkas
        </button>
      </div>
    </motion.div>
  );
}
