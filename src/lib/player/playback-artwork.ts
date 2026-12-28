import type { Album, PlaybackContext } from "../albums";

export interface PlaybackTrackLike {
  id: string;
  title: string;
  artist: string;
  artworkUrl: string | null;
  animatedArtworkUrl: string | null;
  album: string | null;
}

/**
 * Pure context resolver used by the current-track view and tests. Album
 * artwork and labels only apply while that album is the active playback
 * context; standalone playback keeps the track's own metadata and artwork.
 */
export function resolvePlaybackTrackWithAlbum<T extends PlaybackTrackLike>(
  track: T,
  context: PlaybackContext,
  album: Album | null,
): T {
  if (context.type !== "album" || !album || album.id !== context.albumId) return track;

  const reference = album.tracks.find((entry) => entry.trackId === track.id);
  if (!reference) return track;

  return {
    ...track,
    title: reference.title?.trim() || track.title,
    artist: album.artist || track.artist,
    artworkUrl: album.artworkUrl ?? track.artworkUrl,
    animatedArtworkUrl: album.animatedArtworkUrl?.trim() || track.animatedArtworkUrl,
    vinylArtworkUrl: album.vinylArtworkUrl?.trim() || null,
    album: album.title || track.album,
  };
}
