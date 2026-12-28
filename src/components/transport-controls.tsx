"use client";

import {
  LoaderCircle,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
} from "lucide-react";
import type { RepeatMode } from "@/lib/player/store";
import { usePlayerStore } from "@/lib/player/store";

function repeatLabel(repeat: RepeatMode): string {
  if (repeat === "one") return "Repeat one";
  if (repeat === "all") return "Repeat all";
  return "Repeat off";
}

export function TransportControls({
  variant = "bar",
  showModes = variant === "bar",
}: {
  variant?: "bar" | "immersive";
  showModes?: boolean;
}) {
  const currentTrackId = usePlayerStore((state) =>
    state.currentIndex >= 0 ? (state.tracks[state.currentIndex]?.id ?? null) : null,
  );
  const isAttached = usePlayerStore((state) => state.isAttached);
  const isLoading = usePlayerStore((state) => state.isLoading);
  const isBuffering = usePlayerStore((state) => state.isBuffering);
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const shuffle = usePlayerStore((state) => state.shuffle);
  const repeat = usePlayerStore((state) => state.repeat);

  const toggle = usePlayerStore((state) => state.toggle);
  const next = usePlayerStore((state) => state.next);
  const previous = usePlayerStore((state) => state.previous);
  const toggleShuffle = usePlayerStore((state) => state.toggleShuffle);
  const cycleRepeat = usePlayerStore((state) => state.cycleRepeat);

  const immersive = variant === "immersive";
  const controlsDisabled = !isAttached || !currentTrackId;
  const busy = isLoading || (isBuffering && !isPlaying);

  const modeButton = immersive ? "h-9 w-9" : "h-8 w-8";
  const skipButton = immersive ? "h-10 w-10" : "h-9 w-9";
  const playButton = immersive ? "h-11 w-11 text-white" : "h-10 w-10 bg-white text-[#101013]";
  const skipIcon = immersive ? 22 : 20;
  const playIcon = immersive ? 29 : 18;

  return (
    <div className={immersive ? "flex items-center gap-4" : "flex items-center gap-3"}>
      <button
        type="button"
        hidden={!showModes}
        onClick={toggleShuffle}
        title={shuffle ? "Shuffle on" : "Shuffle off"}
        aria-label={shuffle ? "Shuffle on" : "Shuffle off"}
        aria-pressed={shuffle}
        className={`flex ${modeButton} items-center justify-center rounded-full transition-colors ${
          shuffle
            ? "bg-[#FA2D48]/15 text-[#FA2D48] hover:bg-[#FA2D48]/22"
            : "text-white/48 hover:bg-white/[0.07] hover:text-white/90"
        }`}
      >
        <Shuffle size={immersive ? 16 : 15} aria-hidden="true" />
      </button>

      <button
        type="button"
        onClick={previous}
        disabled={controlsDisabled}
        title="Previous track"
        aria-label="Previous track"
        className={`flex ${skipButton} items-center justify-center rounded-full text-white/82 transition-colors hover:bg-white/[0.07] hover:text-white disabled:cursor-not-allowed disabled:opacity-30`}
      >
        <SkipBack size={skipIcon} fill="currentColor" aria-hidden="true" />
      </button>

      <button
        type="button"
        onClick={toggle}
        disabled={controlsDisabled}
        title={isPlaying ? "Pause" : "Play"}
        aria-label={isPlaying ? "Pause" : "Play"}
        className={`flex ${playButton} items-center justify-center rounded-full transition-transform hover:scale-[1.08] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40`}
      >
        {busy ? (
          <LoaderCircle size={playIcon} className="animate-spin" aria-hidden="true" />
        ) : isPlaying ? (
          <Pause size={playIcon} fill="currentColor" aria-hidden="true" />
        ) : (
          <Play
            size={playIcon}
            fill="currentColor"
            className="translate-x-[1px]"
            aria-hidden="true"
          />
        )}
      </button>

      <button
        type="button"
        onClick={next}
        disabled={controlsDisabled}
        title="Next track"
        aria-label="Next track"
        className={`flex ${skipButton} items-center justify-center rounded-full text-white/82 transition-colors hover:bg-white/[0.07] hover:text-white disabled:cursor-not-allowed disabled:opacity-30`}
      >
        <SkipForward size={skipIcon} fill="currentColor" aria-hidden="true" />
      </button>

      <button
        type="button"
        hidden={!showModes}
        onClick={cycleRepeat}
        title={repeatLabel(repeat)}
        aria-label={repeatLabel(repeat)}
        aria-pressed={repeat !== "off"}
        className={`flex ${modeButton} items-center justify-center rounded-full transition-colors ${
          repeat !== "off"
            ? "bg-[#FA2D48]/15 text-[#FA2D48] hover:bg-[#FA2D48]/22"
            : "text-white/48 hover:bg-white/[0.07] hover:text-white/90"
        }`}
      >
        {repeat === "one" ? (
          <Repeat1 size={immersive ? 16 : 15} aria-hidden="true" />
        ) : (
          <Repeat size={immersive ? 16 : 15} aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
