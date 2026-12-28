"use client";

import { Volume } from "./volume";
import { AudioLines, Heart, ListMusic, Maximize2, Music2 } from "lucide-react";
import { useCurrentTrackView } from "@/lib/player/use-current-track";
import { usePlayerStore } from "@/lib/player/store";
import { usePersonal } from "@/lib/personal";
import { SeekBar } from "@/components/seek-bar";
import { TrackArtwork } from "@/components/track-artwork";
import { TransportControls } from "@/components/transport-controls";

export function PlayerBar({
  immersiveOpen,
  queueOpen,
  onOpenQueue,
  onOpenImmersive,
}: {
  immersiveOpen: boolean;
  queueOpen: boolean;
  onOpenQueue: () => void;
  onOpenImmersive: () => void;
}) {
  const track = useCurrentTrackView();
  const playing = usePlayerStore((state) => state.isPlaying);
  const reduced = usePersonal((state) => state.reduced);
  const queueCount = usePlayerStore((state) => state.tracks.length);

  const favorites = usePlayerStore((state) => state.favorites);

  const toggleFavorite = usePlayerStore((state) => state.toggleFavorite);

  const isFavorite = track ? favorites.includes(track.id) : false;
  const canOpenImmersive = Boolean(track);
  return (
    <footer
      aria-hidden={immersiveOpen || undefined}
      inert={immersiveOpen ? true : undefined}
      className="player-footer relative z-30 shrink-0 px-5"
    >
      <div className="grid h-full grid-cols-[minmax(0,1fr)_minmax(320px,42%)_minmax(0,1fr)] items-center gap-6">
        {/* Track identity */}
        <div className="flex min-w-0 items-center gap-3.5">
          {track ? (
            <button
              type="button"
              onClick={onOpenImmersive}
              aria-label="Open immersive view"
              title="Open immersive view"
              className="group relative block h-[54px] w-[54px] shrink-0 overflow-hidden rounded-[5px] bg-[#1c1c21] ring-1 ring-white/[0.1] outline-none focus-visible:ring-2 focus-visible:ring-[#FA2D48]"
            >
              <TrackArtwork
                src={track.artworkUrl}
                alt={`${track.title} artwork`}
                loading="eager"
                className="h-full w-full"
                iconClassName="h-5 w-5"
                animatedSrc={track.animatedArtworkUrl}
                animatedActive={!immersiveOpen && !reduced}
                playing={playing}
              />
              <span
                aria-hidden="true"
                className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100"
              >
                <Maximize2 size={16} className="text-white" />
              </span>
            </button>
          ) : (
            <div className="flex h-[54px] w-[54px] shrink-0 items-center justify-center rounded-[5px] bg-white/[0.045] text-white/25 ring-1 ring-white/[0.07]">
              <Music2 size={20} strokeWidth={1.5} aria-hidden="true" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              {track ? (
                <button
                  type="button"
                  onClick={onOpenImmersive}
                  className="min-w-0 truncate rounded-[4px] text-left text-[13.5px] font-medium leading-[1.35] text-white/92 transition-colors hover:text-white hover:underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-[#FA2D48]/70"
                  title={track.title}
                >
                  {track.title}
                </button>
              ) : (
                <span className="truncate text-[13.5px] font-medium leading-[1.35] text-white/80">
                  Nothing playing
                </span>
              )}
              {track ? (
                <button
                  type="button"
                  onClick={() => toggleFavorite(track.id)}
                  aria-label={
                    isFavorite
                      ? `Remove ${track.title} from favorites`
                      : `Add ${track.title} to favorites`
                  }
                  aria-pressed={isFavorite}
                  title={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-colors outline-none hover:bg-white/[0.08] focus-visible:bg-white/[0.1] ${
                    isFavorite ? "text-[#FA2D48]" : "text-white/40 hover:text-white/85"
                  }`}
                >
                  <Heart size={13} fill={isFavorite ? "currentColor" : "none"} aria-hidden="true" />
                </button>
              ) : null}
            </div>
            <p className="truncate text-[11.5px] leading-[1.45] text-white/42">
              {track ? track.artist : "Choose a song from your library"}
            </p>
          </div>
        </div>

        {/* Transport + timeline */}
        <div className="flex min-w-0 flex-col items-center gap-[7px]">
          <TransportControls variant="bar" />
          <SeekBar className="w-full max-w-[580px]" />
        </div>

        {/* Volume + surfaces */}
        <div className="flex min-w-0 items-center justify-end gap-2">
          <Volume />
          <button
            type="button"
            onClick={onOpenQueue}
            aria-label={`Open queue, ${queueCount} ${queueCount === 1 ? "track" : "tracks"}`}
            aria-expanded={queueOpen}
            title="Queue"
            className={`inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-white/30 ${
              queueOpen
                ? "bg-white/[0.11] text-white"
                : "text-white/62 hover:bg-white/[0.065] hover:text-white"
            }`}
          >
            <ListMusic size={15.5} aria-hidden="true" />
            <span className="hidden lg:inline">Queue</span>
            <span className="min-w-[17px] rounded-full bg-white/[0.09] px-1 py-px text-center font-mono text-[10px] tabular-nums text-white/62">
              {queueCount}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenImmersive}
            disabled={!canOpenImmersive}
            aria-label="Open immersive lyrics view"
            title="Lyrics"
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.055] px-3 text-[11.5px] font-medium text-white/86 transition-colors outline-none hover:border-white/[0.18] hover:bg-white/[0.095] hover:text-white focus-visible:ring-2 focus-visible:ring-[#FA2D48]/65 disabled:cursor-not-allowed disabled:opacity-35"
          >
            <AudioLines size={15} aria-hidden="true" />
            Lyrics
          </button>
        </div>
      </div>
    </footer>
  );
}
