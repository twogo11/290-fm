"use client";

import type { Album } from "@/lib/albums";
import { getAlbumReleaseYear } from "@/lib/albums";
import type { DisplayTrack } from "@/lib/metadata";
import { TrackArtwork } from "@/components/track-artwork";

export function AlbumLibrary({
  albums,
  onOpenAlbum,
}: {
  albums: ReadonlyArray<{ album: Album; tracks: DisplayTrack[] }>;
  onOpenAlbum: (albumId: string) => void;
}) {
  return (
    <div className="album-view album-library-grid">
      {albums.map(({ album, tracks }) => {
        const year = getAlbumReleaseYear(album);
        const coverUrl = album.artworkUrl ?? tracks[0]?.artworkUrl ?? null;
        return (
          <button
            key={album.id}
            type="button"
            onClick={() => onOpenAlbum(album.id)}
            aria-label={`Open album ${album.title} by ${album.artist}`}
            className="album-card"
          >
            <div className="album-card-art">
              <TrackArtwork
                src={coverUrl}
                alt={`${album.title} album cover`}
                loading="eager"
                className="h-full w-full"
                iconClassName="h-9 w-9"
              />
              <span aria-hidden="true" className="album-card-overlay" />
            </div>
            <span className="album-card-title" title={album.title}>
              {album.title}
            </span>
            <span className="album-card-meta">
              <span className="album-card-artist" title={album.artist}>
                {album.artist}
              </span>
              {year && <span className="album-card-year">{year}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
