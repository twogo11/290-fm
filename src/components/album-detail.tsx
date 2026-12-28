"use client";

import type { CSSProperties } from "react";
import { ChevronLeft, Pause, Play, Shuffle } from "lucide-react";
import type { Album } from "@/lib/albums";
import { getAlbumReleaseYear } from "@/lib/albums";
import type { DisplayTrack } from "@/lib/metadata";
import { AlbumTracklist } from "@/components/album-tracklist";
import { TrackArtwork } from "@/components/track-artwork";

export function AlbumDetail({
  album,
  tracks,
  currentTrackId,
  isPlaying,
  isAlbumContext,
  favorites,
  libraryReady,
  onBack,
  onPlayPause,
  onShuffle,
  onPlayTrack,
  onToggleFavorite,
  onOpenMenu,
}: {
  album: Album;
  tracks: DisplayTrack[];
  currentTrackId: string | null;
  isPlaying: boolean;
  isAlbumContext: boolean;
  favorites: ReadonlySet<string>;
  libraryReady: boolean;
  onBack: () => void;
  onPlayPause: () => void;
  onShuffle: () => void;
  onPlayTrack: (trackId: string) => void;
  onToggleFavorite: (trackId: string) => void;
  onOpenMenu: (track: DisplayTrack, anchor: DOMRect) => void;
}) {
  const year = getAlbumReleaseYear(album);
  const coverUrl = album.artworkUrl ?? tracks[0]?.artworkUrl ?? null;
  const isAlbumPlaying = isAlbumContext && isPlaying;
  const activeTrackId = isAlbumContext ? currentTrackId : null;
  const playLabel = isAlbumPlaying
    ? `Pause album ${album.title}`
    : `Play album ${album.title}`;

  return (
    <div
      className="album-view album-detail"
      style={coverUrl ? { "--album-art": `url(${JSON.stringify(coverUrl)})` } as CSSProperties : undefined}
    >
      <button type="button" onClick={onBack} className="album-back">
        <ChevronLeft size={15} aria-hidden="true" />
        Albums
      </button>

      <header className="album-hero">
        <div className="album-cover">
          <TrackArtwork
            src={coverUrl}
            alt={`${album.title} album cover`}
            loading="eager"
            className="h-full w-full"
            iconClassName="h-10 w-10"
          />
        </div>

        <div className="album-hero-info">
          <h1 className="album-title">{album.title}</h1>
          <p className="album-artist">{album.artist}</p>
          <p className="album-meta">
            {year && (
              <>
                <span>{year}</span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>
              {tracks.length} {tracks.length === 1 ? "song" : "songs"}
            </span>
          </p>

          <div className="album-controls">
            <button
              type="button"
              onClick={onPlayPause}
              disabled={!libraryReady}
              aria-label={playLabel}
              title={playLabel}
              className="album-play-button"
            >
              {isAlbumPlaying ? (
                <Pause size={19} fill="currentColor" aria-hidden="true" />
              ) : (
                <Play
                  size={19}
                  fill="currentColor"
                  className="translate-x-[1px]"
                  aria-hidden="true"
                />
              )}
            </button>
            <button
              type="button"
              onClick={onShuffle}
              disabled={!libraryReady}
              aria-label={`Shuffle album ${album.title}`}
              title={`Shuffle album ${album.title}`}
              className="album-shuffle-button"
            >
              <Shuffle size={14} aria-hidden="true" />
              Shuffle
            </button>
          </div>
        </div>
      </header>

      <section aria-label={`${album.title} tracklist`}>
        <AlbumTracklist
          tracks={tracks}
          activeTrackId={activeTrackId}
          isPlaying={isPlaying}
          favorites={favorites}
          libraryReady={libraryReady}
          onPlay={onPlayTrack}
          onToggleFavorite={onToggleFavorite}
          onOpenMenu={onOpenMenu}
        />
      </section>
    </div>
  );
}
