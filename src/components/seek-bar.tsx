"use client";

import type { CSSProperties } from "react";
import { formatRemaining, formatTime } from "@/lib/format";
import { usePlayerStore } from "@/lib/player/store";

export function SeekBar({ className = "" }: { className?: string }) {
  const currentTrackId = usePlayerStore((state) =>
    state.currentIndex >= 0 ? (state.tracks[state.currentIndex]?.id ?? null) : null,
  );
  const isAttached = usePlayerStore((state) => state.isAttached);
  const isLoading = usePlayerStore((state) => state.isLoading);
  const positionMs = usePlayerStore((state) => state.positionMs);
  const durationMs = usePlayerStore((state) => state.durationMs);
  const seek = usePlayerStore((state) => state.seek);

  const disabled = !isAttached || !currentTrackId || isLoading || durationMs <= 0;
  const displayPosition =
    durationMs > 0 ? Math.min(Math.max(positionMs, 0), durationMs) : Math.max(positionMs, 0);
  const progress = durationMs > 0 ? Math.min(100, (displayPosition / durationMs) * 100) : 0;

  return (
    <div
      className={`flex w-full items-center gap-2.5 font-mono text-[11px] tabular-nums text-white/45 ${className}`}
    >
      <span className="w-8 shrink-0 text-right">{formatTime(displayPosition)}</span>
      <input
        type="range"
        min={0}
        max={durationMs > 0 ? durationMs : 1}
        step={100}
        value={durationMs > 0 ? displayPosition : 0}
        onChange={(event) => seek(Number(event.target.value))}
        disabled={disabled}
        aria-label="Seek position"
        aria-valuetext={`${formatTime(displayPosition)} of ${durationMs > 0 ? formatTime(durationMs) : "unknown duration"}`}
        className="player-range min-w-0 flex-1"
        style={{ "--progress": `${progress}%` } as CSSProperties}
      />
      <span className="w-9 shrink-0 text-right">
        {durationMs > 0 ? formatRemaining(durationMs - displayPosition) : "-:--"}
      </span>
    </div>
  );
}
