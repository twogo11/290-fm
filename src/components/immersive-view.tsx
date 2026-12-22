"use client";

import { Heart, ListMusic, Minimize2, Music2 } from "lucide-react";
import type { DisplayTrack } from "@/lib/metadata";
import { useTrackLyrics } from "@/lib/lyrics/remote";
import { usePlayerStore } from "@/lib/player/store";
import { FluidBackground } from "@/components/fluid-background";
import { ImmersiveLyrics } from "@/components/immersive-lyrics";
import { SeekBar } from "@/components/seek-bar";
import { TrackArtwork } from "@/components/track-artwork";
import { TransportControls } from "@/components/transport-controls";

function NowPlayingPanel({
  track,
  layout,
  favorite,
  queueCount,
  onToggleFavorite,
  onOpenQueue,
}: {
  track: DisplayTrack;
  layout: "side" | "centered";
  favorite: boolean;
  queueCount: number;
  onToggleFavorite: () => void;
  onOpenQueue: () => void;
}) {
  const centered = layout === "centered";

  return (
    <div
      className={`flex w-full flex-col ${
        centered ? "max-w-[540px] items-center text-center" : "max-w-[460px] items-start text-left"
      }`}
    >
      <div
        key={track.artworkUrl ?? track.id}
        className={`immersive-art relative aspect-square shrink-0 overflow-hidden rounded-[14px] bg-white/[0.05] shadow-[0_34px_90px_-22px_rgba(0,0,0,0.88)] ring-1 ring-white/[0.13] ${
          centered ? "w-[min(46vh,410px)]" : "w-[min(100%,calc(100vh-372px),460px)]"
        }`}
      >
        <TrackArtwork
          src={track.artworkUrl}
          alt={`${track.title} artwork`}
          loading="eager"
          className="h-full w-full"
          iconClassName="h-12 w-12"
        />
      </div>

      <div className={`mt-5 min-w-0 ${centered ? "w-full max-w-[500px]" : "w-full max-w-[440px]"}`}>
        <h1
          className="line-clamp-2 text-[clamp(1.4rem,1.9vw,1.85rem)] font-bold leading-[1.16] tracking-[-0.03em] text-white"
          title={track.title}
        >
          {track.title}
        </h1>
        <p
          className="mt-1.5 truncate text-[13.5px] leading-[1.4] text-white/52"
          title={track.artist}
        >
          {track.artist}
        </p>

        <div className="mt-5 flex w-full flex-col items-center">
          <TransportControls variant="immersive" />
          <SeekBar className="mt-4 w-full" />
          <div className="mt-4 flex items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onToggleFavorite}
              aria-pressed={favorite}
              aria-label={
                favorite
                  ? `Remove ${track.title} from favorites`
                  : `Add ${track.title} to favorites`
              }
              className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-[11.5px] font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-white/30 ${
                favorite
                  ? "border-[#FA2D48]/40 bg-[#FA2D48]/14 text-[#FA2D48] hover:bg-[#FA2D48]/20"
                  : "border-white/[0.13] bg-black/20 text-white/68 hover:border-white/25 hover:bg-black/35 hover:text-white"
              }`}
            >
              <Heart size={13} fill={favorite ? "currentColor" : "none"} aria-hidden="true" />
              {favorite ? "Favorited" : "Favorite"}
            </button>
            <button
              type="button"
              onClick={onOpenQueue}
              aria-label={`Open queue, ${queueCount} ${queueCount === 1 ? "track" : "tracks"}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/[0.13] bg-black/20 px-3.5 text-[11.5px] font-medium text-white/68 transition-colors outline-none hover:border-white/25 hover:bg-black/35 hover:text-white focus-visible:ring-2 focus-visible:ring-white/30"
            >
              <ListMusic size={14} aria-hidden="true" />
              Queue
              <span className="min-w-[17px] rounded-full bg-white/[0.1] px-1 py-px text-center font-mono text-[10px] tabular-nums text-white/62">
                {queueCount}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ImmersiveView({
  open,
  track,
  onClose,
  onOpenQueue,
}: {
  open: boolean;
  track: DisplayTrack | null;
  onClose: () => void;
  onOpenQueue: () => void;
}) {
  const lyrics = useTrackLyrics(track?.lyricsUrl ?? null);
  const favorites = usePlayerStore((state) => state.favorites);
  const queueCount = usePlayerStore((state) => state.tracks.length);
  const toggleFavorite = usePlayerStore((state) => state.toggleFavorite);

  const favorite = track ? favorites.includes(track.id) : false;
  const hasLyrics =
    Boolean(track) && lyrics.status === "ready" && lyrics.document !== null;
  const sideLayout = hasLyrics && track !== null && lyrics.document !== null;

  return (
    <section
      aria-label="Immersive player"
      aria-hidden={!open || undefined}
      inert={!open ? true : undefined}
      className={`immersive-view fixed inset-0 z-50 overflow-hidden text-white transition-[opacity,transform] duration-[420ms] ease-[cubic-bezier(0.22,0.61,0.36,1)] ${
        open
          ? "pointer-events-auto scale-100 opacity-100"
          : "pointer-events-none scale-[1.015] opacity-0"
      }`}
    >
      <FluidBackground artworkUrl={track?.artworkUrl ?? null} active={open} />

      <div className="relative z-10 flex h-full min-h-0 flex-col">
        <header className="flex h-16 shrink-0 items-center justify-between gap-4 px-[clamp(1.5rem,3.2vw,3rem)]">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex items-baseline rounded-[4px] outline-none focus-visible:ring-2 focus-visible:ring-white/50"
              aria-label="290 FM — exit immersive view"
              title="Back to library"
            >
              <span className="text-[18px] font-bold leading-none tracking-[-0.045em] text-white">
                290
              </span>
              <span className="ml-1.5 text-[10.5px] font-bold leading-none tracking-[0.12em] text-[#FA2D48]">
                FM
              </span>
            </button>
            <span className="h-3.5 w-px bg-white/15" aria-hidden="true" />
            <span className="truncate text-[10.5px] font-semibold uppercase tracking-[0.18em] text-white/42">
              Now Playing
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-4">
            <a
              href={track?.soundcloudUrl ?? "https://soundcloud.com"}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden text-[11px] text-white/36 underline decoration-white/15 underline-offset-2 transition-colors hover:text-white/70 sm:inline"
            >
              Powered by SoundCloud
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Exit immersive view"
              className="inline-flex h-8 items-center gap-2 rounded-full border border-white/[0.14] bg-black/25 px-3.5 text-[12px] font-medium text-white/86 backdrop-blur-md transition-colors outline-none hover:border-white/25 hover:bg-black/40 hover:text-white focus-visible:ring-2 focus-visible:ring-white/35"
            >
              <Minimize2 size={14} aria-hidden="true" />
              Exit
              <kbd className="hidden rounded border border-white/12 px-1 font-mono text-[9.5px] leading-[1.35] text-white/40 lg:inline">
                Esc
              </kbd>
            </button>
          </div>
        </header>

        {!track ? (
          <main className="flex min-h-0 flex-1 flex-col items-center justify-center px-8 pb-10 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full border border-white/10 bg-black/20 text-white/40">
              <Music2 size={22} strokeWidth={1.5} aria-hidden="true" />
            </div>
            <p className="mt-4 text-[17px] font-semibold text-white/88">Nothing playing</p>
            <button
              type="button"
              onClick={onClose}
              className="mt-5 inline-flex h-9 items-center rounded-full bg-white px-4 text-[12.5px] font-semibold text-zinc-950 transition-colors hover:bg-white/90"
            >
              Back to Library
            </button>
          </main>
        ) : sideLayout && lyrics.document ? (
          <main className="grid min-h-0 flex-1 grid-cols-[minmax(330px,35%)_minmax(0,1fr)] items-stretch gap-[clamp(2.25rem,5vw,5.5rem)] px-[clamp(2rem,4vw,4.5rem)] pb-6 pt-1">
            <section aria-label="Now playing" className="flex min-h-0 items-center justify-center">
              <NowPlayingPanel
                track={track}
                layout="side"
                favorite={favorite}
                queueCount={queueCount}
                onToggleFavorite={() => toggleFavorite(track.id)}
                onOpenQueue={onOpenQueue}
              />
            </section>
            <div className="min-h-0 min-w-0 py-1">
              <ImmersiveLyrics
                key={track.id}
                document={lyrics.document}
                active={open}
                trackKey={track.soundcloudUrl}
                title={track.title}
              />
            </div>
          </main>
        ) : (
          <main className="flex min-h-0 flex-1 items-center justify-center px-[clamp(1.5rem,4vw,4rem)] pb-8 pt-1">
            <NowPlayingPanel
              track={track}
              layout="centered"
              favorite={favorite}
              queueCount={queueCount}
              onToggleFavorite={() => toggleFavorite(track.id)}
              onOpenQueue={onOpenQueue}
            />
          </main>
        )}
      </div>
    </section>
  );
}
