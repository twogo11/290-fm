"use client";

import { Heart, MoreHorizontal, Play } from "lucide-react";
import { formatDurationOrDash } from "@/lib/format";
import type { DisplayTrack } from "@/lib/metadata";
import { Equalizer } from "@/components/equalizer";
import { TrackArtwork } from "@/components/track-artwork";

export function TrackTable({
  album = false,
  tracks,
  currentTrackId,
  isPlaying,
  favorites,
  libraryReady,
  onPlay,
  onToggleFavorite,
  onOpenMenu,
}: {
  album?: boolean;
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
    <table className="w-full table-fixed border-collapse text-left">
      <thead>
        <tr className="border-b border-white/[0.07] text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/32">
          <th className="w-12 py-2.5 pl-3 text-center font-semibold">#</th>
          <th className="py-2.5 pl-2 pr-3 font-semibold">Title</th>
          {!album && (
            <th className="hidden w-[27%] py-2.5 pl-4 pr-3 font-semibold md:table-cell">
              Artist
            </th>
          )}
          <th className="w-[72px] py-2.5 pr-2 text-right font-semibold">Time</th>
          <th className="w-10 py-2.5 text-center">
            <span className="sr-only">Favorite</span>
          </th>
          <th className="w-11 py-2.5 pr-3 text-right">
            <span className="sr-only">More options</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {tracks.map((track, index) => {
          const isCurrent = currentTrackId === track.id;
          const isFavorite = favorites.has(track.id);
          const activePlaying = isCurrent && isPlaying;

          return (
            <tr
              key={track.id}
              data-active={album && isCurrent ? "true" : undefined}
              onContextMenu={(event) => {
                event.preventDefault();
                onOpenMenu(track, new DOMRect(event.clientX, event.clientY, 0, 0));
              }}
              className={`group border-b border-white/[0.045] transition-colors ${
                isCurrent ? "bg-white/[0.06]" : "hover:bg-white/[0.035]"
              }`}
            >
              <td className="py-2 pl-3 text-center align-middle">
                <button
                  type="button"
                  onClick={() => onPlay(track.id)}
                  disabled={!libraryReady}
                  aria-label={
                    isCurrent
                      ? `${isPlaying ? "Pause" : "Play"} ${track.title}`
                      : `Play ${track.title}`
                  }
                  className="mx-auto flex h-7 w-7 items-center justify-center rounded-full text-[12px] tabular-nums text-white/38 transition-colors outline-none hover:bg-white/[0.09] hover:text-white focus-visible:bg-white/10 focus-visible:text-white disabled:cursor-wait"
                >
                  {isCurrent ? (
                    <Equalizer playing={activePlaying} />
                  ) : (
                    <>
                      <span className="group-hover:hidden">{index + 1}</span>
                      <Play
                        size={12}
                        fill="currentColor"
                        className="hidden translate-x-[1px] group-hover:block"
                        aria-hidden="true"
                      />
                    </>
                  )}
                </button>
              </td>

              <td className="min-w-0 py-1.5 pl-2 pr-3">
                <div className="flex min-w-0 items-center gap-3">
                  {!album && (
                    <TrackArtwork
                      src={track.artworkUrl}
                      alt={`${track.title} artwork`}
                      className="h-10 w-10 shrink-0 rounded-[4px]"
                      iconClassName="h-4 w-4"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => onPlay(track.id)}
                    disabled={!libraryReady}
                    aria-current={album && isCurrent ? "true" : undefined}
                    aria-label={album ? `${activePlaying ? "Pause" : "Play"} ${track.title}` : undefined}
                    className="min-w-0 flex-1 text-left outline-none disabled:cursor-wait"
                  >
                    <span
                      className={`block truncate text-[13.5px] font-medium leading-[1.4] transition-colors ${
                        isCurrent
                          ? "text-[#FA2D48]"
                          : "text-white/90 group-hover:text-white"
                      }`}
                      title={track.title}
                    >
                      {track.title}
                    </span>
                  </button>
                </div>
              </td>

              {!album && (
                <td className="hidden py-1.5 pl-4 pr-3 align-middle md:table-cell">
                  <span
                    className="block truncate text-[13px] text-white/48"
                    title={track.artist}
                  >
                    {track.artist}
                  </span>
                </td>
              )}

              <td className="py-1.5 pr-2 text-right align-middle font-mono text-[11.5px] tabular-nums text-white/40">
                {formatDurationOrDash(track.durationMs)}
              </td>

              <td className="py-1.5 text-center align-middle">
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
                  className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full transition-all outline-none hover:bg-white/[0.08] focus-visible:opacity-100 disabled:cursor-wait ${
                    isFavorite
                      ? "text-[#FA2D48] opacity-100"
                      : "text-white/40 opacity-0 hover:text-white/85 group-hover:opacity-100"
                  }`}
                >
                  <Heart
                    size={14}
                    fill={isFavorite ? "currentColor" : "none"}
                    aria-hidden="true"
                  />
                </button>
              </td>

              <td className="py-1.5 pr-3 text-right align-middle">
                <button
                  type="button"
                  onClick={(event) =>
                    onOpenMenu(track, event.currentTarget.getBoundingClientRect())
                  }
                  disabled={!libraryReady}
                  aria-label={`More options for ${track.title}`}
                  title="More options"
                  className="flex h-7 w-7 items-center justify-center rounded-full text-white/40 transition-colors outline-none hover:bg-white/[0.08] hover:text-white focus-visible:opacity-100 disabled:cursor-wait md:opacity-0 md:group-hover:opacity-100"
                >
                  <MoreHorizontal size={15} aria-hidden="true" />
                </button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
