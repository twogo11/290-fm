import rawAlbums from "../../data/albums.json";

export interface AlbumTrackReference {
  trackId: string;
  title?: string;
}

export interface Album {
  id: string;
  title: string;
  artist: string;
  releaseDate?: string;
  artworkUrl?: string | null;
  animatedArtworkUrl?: string | null;
  /** Square, overhead record texture. Omit for the standard black pressing. */
  vinylArtworkUrl?: string | null;
  tracks: readonly AlbumTrackReference[];
}

export type PlaybackContext =
  | { type: "catalog" }
  | { type: "album"; albumId: string };

export const CATALOG_PLAYBACK_CONTEXT: PlaybackContext = { type: "catalog" };

export const ALBUMS: readonly Album[] = rawAlbums as Album[];

export const ALBUM_BY_ID: Readonly<Record<string, Album>> = Object.fromEntries(
  ALBUMS.map((album) => [album.id, album]),
);

export function getAlbum(albumId: string | null | undefined): Album | null {
  if (!albumId) return null;
  return ALBUM_BY_ID[albumId] ?? null;
}

export function getAlbumReleaseYear(album: Album): string {
  if (!album.releaseDate) return "";
  const match = /^(\d{4})/.exec(album.releaseDate.trim());
  return match ? match[1] : album.releaseDate;
}

export function getAlbumTrackIds(album: Album): string[] {
  return album.tracks.map((track) => track.trackId);
}

export function getAlbumTrackReference(
  albumId: string | null | undefined,
  trackId: string | null | undefined,
): AlbumTrackReference | null {
  if (!trackId) return null;
  const album = getAlbum(albumId);
  if (!album) return null;
  return album.tracks.find((track) => track.trackId === trackId) ?? null;
}

export function normalizePlaybackContext(
  context: PlaybackContext | null | undefined,
): PlaybackContext {
  if (!context || context.type !== "album") return { type: "catalog" };
  const album = getAlbum(context.albumId);
  return album ? { type: "album", albumId: album.id } : { type: "catalog" };
}

export function isSamePlaybackContext(a: PlaybackContext, b: PlaybackContext): boolean {
  if (a.type !== b.type) return false;
  return a.type === "catalog" || (b.type === "album" && a.albumId === b.albumId);
}
