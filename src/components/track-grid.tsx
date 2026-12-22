"use client";

import { Heart, MoreHorizontal, Pause, Play } from "lucide-react";
import type { DisplayTrack } from "@/lib/metadata";
import { Equalizer } from "@/components/equalizer";
import { TrackArtwork } from "@/components/track-artwork";

export function TrackGrid({
  tracks,
  currentTrackId,
  isPlaying,
  favorites,
  libraryReady,
  onPlay,
  onToggleFavorite,
  onOpenMenu,
}: {
  tracks: DisplayTrack[];
  currentTrackId: string | null;
  isPlaying: boolean;
  favorites: ReadonlySet<string>;
  libraryReady: boolean;
  onPlay: (trackId: string) => void;
  onToggleFavorite: (trackId: string) => void;
  onOpenMenu: (track: DisplayTrack, anchor: DOMRect) => void;
}) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(172px,1fr))] gap-x-5 gap-y-7">
      {tracks.map((track) => {
        const isCurrent = currentTrackId === track.id;
        const isFavorite = favorites.has(track.id);
        const activePlaying = isCurrent && isPlaying;

        return (
          <article
            key={track.id}
            className="group min-w-0"
            onContextMenu={(event) => {
              event.preventDefault();
              onOpenMenu(
                track,
                new DOMRect(event.clientX, event.clientY, 0, 0),
              );
            }}
          >
            <div
              className={`relative aspect-square rounded-[7px] ${
                isCurrent
                  ? "ring-2 ring-[#FA2D48] ring-offset-2 ring-offset-[#0c0c0f]"
                  : "ring-1 ring-white/[0.06]"
              }`}
            >
              <button
                type="button"
                onClick={() => onPlay(track.id)}
                disabled={!libraryReady}
                aria-label={
                  isCurrent
                    ? `${isPlaying ? "Pause" : "Play"} ${track.title}`
                    : `Play ${track.title}`
                }
                className="absolute inset-0 block h-full w-full overflow-hidden rounded-[7px] text-left outline-none disabled:cursor-wait"
              >
                <TrackArtwork
                  src={track.artworkUrl}
                  alt={`${track.title} artwork`}
                  className="h-full w-full transition-transform duration-500 ease-out group-hover:scale-[1.025]"
                />
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-[7px] bg-black/0 transition-colors duration-200 group-hover:bg-black/25 group-focus-within:bg-black/20"
                />
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute bottom-2.5 right-2.5 flex h-9 w-9 translate-y-1 items-center justify-center rounded-full bg-white text-[#111114] opacity-0 shadow-[0_6px_18px_rgba(0,0,0,0.55)] transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100 ${
                    isCurrent ? "translate-y-0 opacity-100" : ""
                  }`}
                >
                  {activePlaying ? (
                    <Pause size={15} fill="currentColor" aria-hidden="true" />
                  ) : (
                    <Play
                      size={15}
                      fill="currentColor"
                      className="translate-x-[1px]"
                      aria-hidden="true"
                    />
                  )}
                </span>
              </button>

              <button
                type="button"
                onClick={(event) =>
                  onOpenMenu(track, event.currentTarget.getBoundingClientRect())
                }
                disabled={!libraryReady}
                aria-label={`More options for ${track.title}`}
                title="More options"
                className="absolute right-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white/90 opacity-0 backdrop-blur-sm transition-all hover:bg-black/80 hover:text-white focus-visible:opacity-100 group-hover:opacity-100 disabled:cursor-wait"
              >
                <MoreHorizontal size={15} aria-hidden="true" />
              </button>
            </div>

            <div className="mt-2.5 flex items-start justify-between gap-1.5">
              <button
                type="button"
                onClick={() => onPlay(track.id)}
                disabled={!libraryReady}
                className="min-w-0 flex-1 text-left outline-none disabled:cursor-wait"
              >
                <span
                  className={`block truncate text-[13px] font-medium leading-[1.35] ${
                    isCurrent ? "text-[#FA2D48]" : "text-[#f5f5f7]/90 group-hover:text-white"
                  }`}
                  title={track.title}
                >
                  {track.title}
                </span>
                <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] leading-[1.35] text-white/45">
                  {isCurrent ? <Equalizer playing={activePlaying} /> : null}
                  <span className="truncate" title={track.artist}>
                    {track.artist}
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => onToggleFavorite(track.id)}
                disabled={!libraryReady}
                aria-label={
                  isFavorite
                    ? `Remove ${track.title} from favorites`
                    : `Add ${track.title} to favorites`
                }
                aria-pressed={isFavorite}
                title={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-all hover:bg-white/[0.08] focus-visible:opacity-100 disabled:cursor-wait ${
                  isFavorite
                    ? "text-[#FA2D48] opacity-100"
                    : "text-white/40 opacity-0 hover:text-white/85 group-hover:opacity-100"
                }`}
              >
                <Heart
                  size={13}
                  fill={isFavorite ? "currentColor" : "none"}
                  aria-hidden="true"
                />
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
