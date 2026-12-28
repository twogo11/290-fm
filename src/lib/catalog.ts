import rawTracks from "../../data/tracks.json";

/**
 * JSON-driven music catalog. `data/tracks.json` is the single source of truth
 * for every track exposed anywhere in the app.
 */
export interface CatalogTrack {
  id: string;
  soundcloudUrl: string;
  lyricsUrl: string | null;
  // Optional metadata overrides.
  title?: string;
  artist?: string;
  artworkUrl?: string | null;
  animatedArtworkUrl?: string | null;
  album?: string;
  durationMs?: number;
  mood?: string;
  genre?: string;
  bpm?: number | null;
  beatOffsetMs?: number | null;
  beatMapUrl?: string | null;
  beatsMs?: number[];
  visualizer?: { preset?: string; intensity?: number };
  palette?: string[];
  playlists?: string[];
}

export const CATALOG: readonly CatalogTrack[] = rawTracks as CatalogTrack[];

export const CATALOG_BY_ID: Readonly<Record<string, CatalogTrack>> = Object.fromEntries(
  CATALOG.map((track) => [track.id, track]),
);

export const CATALOG_IDS: readonly string[] = CATALOG.map((track) => track.id);

export function isCatalogTrackId(value: unknown): value is string {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(CATALOG_BY_ID, value);
}

export function getCatalogTrack(trackId: string | null | undefined): CatalogTrack | null {
  if (!trackId) return null;
  return CATALOG_BY_ID[trackId] ?? null;
}
