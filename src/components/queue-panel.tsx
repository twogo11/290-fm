"use client";

import { useEffect, useMemo, useRef } from "react";
import { ListMusic, X } from "lucide-react";
import { formatDurationOrDash } from "@/lib/format";
import { useDisplayTracks, type DisplayTrack } from "@/lib/metadata";
import { resolvePlaybackTrack } from "@/lib/player/playback-context";
import type { PlayerTrack } from "@/lib/player/store";
import { usePlayerStore } from "@/lib/player/store";
import { Equalizer } from "@/components/equalizer";
import { TrackArtwork } from "@/components/track-artwork";

function QueueRow({
  track,
  queueIndex,
  display,
  isCurrent,
  isPlaying,
  onPlay,
  onRemove,
}: {
  track: PlayerTrack;
  queueIndex: number;
  display: DisplayTrack | undefined;
  isCurrent: boolean;
  isPlaying: boolean;
  onPlay: (index: number) => void;
  onRemove: (index: number) => void;
}) {
  const title = display?.title ?? track.title;
  const artist = display?.artist ?? track.artist;
  const artworkUrl = display?.artworkUrl ?? track.artworkUrl;
  const durationMs = display?.durationMs || track.durationMs;

  return (
    <li
      className={`group flex items-center gap-2.5 rounded-[7px] px-2 py-1.5 transition-colors ${
        isCurrent ? "bg-white/[0.075]" : "hover:bg-white/[0.04]"
      }`}
    >
      <button
        type="button"
        onClick={() => onPlay(queueIndex)}
        className="relative h-10 w-10 shrink-0 overflow-hidden rounded-[4px] ring-1 ring-white/[0.07] outline-none focus-visible:ring-2 focus-visible:ring-[#FA2D48]"
        aria-label={isCurrent ? `${isPlaying ? "Pause" : "Play"} ${title}` : `Play ${title}`}
      >
        <TrackArtwork
          src={artworkUrl}
          alt={`${title} artwork`}
          className="h-full w-full"
          iconClassName="h-4 w-4"
        />
        {isCurrent ? (
          <span className="absolute inset-0 flex items-center justify-center bg-black/48">
            <Equalizer playing={isPlaying} />
          </span>
        ) : null}
      </button>

      <button
        type="button"
        onClick={() => onPlay(queueIndex)}
        className="min-w-0 flex-1 text-left outline-none"
      >
        <span
          className={`block truncate text-[13px] font-medium leading-[1.4] ${
            isCurrent ? "text-[#FA2D48]" : "text-white/88 group-hover:text-white"
          }`}
          title={title}
        >
          {title}
        </span>
        <span
          className="mt-0.5 block truncate text-[11.5px] leading-[1.35] text-white/40"
          title={artist}
        >
          {artist}
        </span>
      </button>

      <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-white/32">
        {formatDurationOrDash(durationMs)}
      </span>

      <button
        type="button"
        onClick={() => onRemove(queueIndex)}
        aria-label={`Remove ${title} from queue`}
        title="Remove from queue"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white/32 transition-colors hover:bg-white/[0.08] hover:text-white/85 outline-none focus-visible:bg-white/[0.08] focus-visible:text-white md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
      >
        <X size={14} aria-hidden="true" />
      </button>
    </li>
  );
}

export function QueuePanel({
  open,
  onClose,
  onQueueEmptied,
}: {
  open: boolean;
  onClose: () => void;
  onQueueEmptied?: () => void;
}) {
  const tracks = usePlayerStore((state) => state.tracks);
  const currentIndex = usePlayerStore((state) => state.currentIndex);
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const playTrackAt = usePlayerStore((state) => state.playTrackAt);
  const removeFromQueue = usePlayerStore((state) => state.removeFromQueue);
  const clearQueue = usePlayerStore((state) => state.clearQueue);
  const playbackContext = usePlayerStore((state) => state.playbackContext);

  const displayTracks = useDisplayTracks();
  const displayById = useMemo(
    () =>
      new Map(
        displayTracks.map((track) => [
          track.id,
          resolvePlaybackTrack(track, playbackContext),
        ]),
      ),
    [displayTracks, playbackContext],
  );

  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();
    return () => {
      previousFocus?.focus?.();
    };
  }, [open]);

  const currentTrack = currentIndex >= 0 ? tracks[currentIndex] : undefined;
  const upNext = tracks
    .map((track, index) => ({ track, index }))
    .filter((item) => item.index > currentIndex);
  const earlier = tracks
    .map((track, index) => ({ track, index }))
    .filter((item) => item.index < currentIndex);

  const handleRemove = (index: number) => {
    const willEmpty = tracks.length <= 1;
    removeFromQueue(index);
    if (willEmpty) onQueueEmptied?.();
  };

  const handleClear = () => {
    clearQueue();
    onQueueEmptied?.();
  };

  const renderRow = (item: { track: PlayerTrack; index: number }) => (
    <QueueRow
      key={`${item.track.id}-${item.index}`}
      track={item.track}
      queueIndex={item.index}
      display={displayById.get(item.track.id)}
      isCurrent={item.index === currentIndex}
      isPlaying={isPlaying}
      onPlay={playTrackAt}
      onRemove={handleRemove}
    />
  );

  return (
    <div
      className={`fixed inset-0 z-[70] ${open ? "pointer-events-auto" : "pointer-events-none"}`}
      aria-hidden={!open || undefined}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close queue"
        onClick={onClose}
        className={`absolute inset-0 cursor-default bg-black/55 transition-opacity duration-300 ${
          open ? "opacity-100" : "opacity-0"
        }`}
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Playback queue"
        inert={!open ? true : undefined}
        className={`queue-panel absolute right-0 top-0 flex h-full w-[min(390px,100vw)] flex-col border-l border-white/[0.085] bg-[#121215]/97 shadow-[-24px_0_64px_rgba(0,0,0,0.5)] backdrop-blur-2xl transition-transform duration-[360ms] ease-[cubic-bezier(0.22,0.61,0.36,1)] ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <header className="flex h-[62px] shrink-0 items-center justify-between border-b border-white/[0.07] px-5">
          <div className="flex items-baseline gap-2">
            <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-white">Queue</h2>
            <span className="text-[11.5px] text-white/38">
              {tracks.length} {tracks.length === 1 ? "track" : "tracks"}
            </span>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close queue"
            className="flex h-8 w-8 items-center justify-center rounded-full text-white/50 transition-colors hover:bg-white/[0.08] hover:text-white outline-none focus-visible:ring-2 focus-visible:ring-white/30"
          >
            <X size={17} aria-hidden="true" />
          </button>
        </header>

        {tracks.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/[0.055] text-white/35">
              <ListMusic size={20} strokeWidth={1.7} aria-hidden="true" />
            </div>
            <p className="mt-4 text-[14px] font-semibold text-white/84">Queue is empty</p>
            <p className="mt-1.5 text-[12px] leading-relaxed text-white/40">
              Play a song from your library to fill the queue.
            </p>
          </div>
        ) : (
          <div className="queue-scroll min-h-0 flex-1 overflow-y-auto px-3 py-4">
            {currentTrack ? (
              <section aria-label="Now playing">
                <h3 className="px-2 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.15em] text-white/32">
                  Now Playing
                </h3>
                <ul>{renderRow({ track: currentTrack, index: currentIndex })}</ul>
              </section>
            ) : null}

            {upNext.length > 0 ? (
              <section aria-label="Next up" className="mt-5">
                <h3 className="px-2 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.15em] text-white/32">
                  Next Up
                </h3>
                <ul className="space-y-0.5">{upNext.map(renderRow)}</ul>
              </section>
            ) : null}

            {earlier.length > 0 ? (
              <section aria-label="Earlier in queue" className="mt-5">
                <h3 className="px-2 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.15em] text-white/32">
                  Earlier in Queue
                </h3>
                <ul className="space-y-0.5 opacity-72">{earlier.map(renderRow)}</ul>
              </section>
            ) : null}
          </div>
        )}

        <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-white/[0.07] px-5 py-3.5">
          <a
            href="https://soundcloud.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] text-white/30 underline decoration-white/12 underline-offset-2 transition-colors hover:text-white/60"
          >
            Powered by SoundCloud
          </a>
          <button
            type="button"
            onClick={handleClear}
            disabled={tracks.length === 0}
            className="rounded-full border border-white/[0.09] px-3 py-1.5 text-[11.5px] font-medium text-white/55 transition-colors hover:border-white/[0.18] hover:text-white outline-none focus-visible:ring-2 focus-visible:ring-white/25 disabled:cursor-not-allowed disabled:opacity-30"
          >
            Clear queue
          </button>
        </footer>
      </aside>
    </div>
  );
}
