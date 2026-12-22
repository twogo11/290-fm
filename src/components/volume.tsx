"use client";
import type { CSSProperties } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { usePlayerStore } from "@/lib/player/store";

export function mute() {
  const s = usePlayerStore.getState();
  s.setVolume(s.volume ? 0 : s.lastVolume);
}

export function Volume() {
  const volume = usePlayerStore((s) => s.volume);
  const setVolume = usePlayerStore((s) => s.setVolume);
  return (
    <div className="volume">
      <button
        type="button"
        onClick={mute}
        aria-label={volume ? "Mute" : "Unmute"}
        title={volume ? "Mute" : "Unmute"}
      >
        {volume ? <Volume2 size={17} /> : <VolumeX size={17} />}
      </button>
      <input
        type="range"
        min={0}
        max={100}
        value={volume}
        onChange={(e) => setVolume(e.target.valueAsNumber)}
        aria-label="Volume"
        aria-valuetext={volume + "%"}
        title={volume + "%"}
        className="player-range"
        style={{ "--progress": volume + "%" } as CSSProperties}
      />
    </div>
  );
}
