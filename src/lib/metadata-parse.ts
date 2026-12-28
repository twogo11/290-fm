/**
 * Pure metadata helpers shared by the metadata cache and display components.
 * No browser or network access here so the rules stay easy to test.
 */
import type { CatalogTrack } from "./catalog";

export interface ResolvedMetadata {
  title?: string;
  /** SoundCloud uploader name, not an assumed performing-artist credit. */
  artist?: string;
  artworkUrl?: string | null;
  durationMs?: number;
  soundcloudId?: string | null;
  album?: string;
  source?: "oembed" | "widget";
  updatedAt?: number;
  failedAt?: number;
}

export interface DisplayTrack {
  id: string;
  soundcloudUrl: string;
  lyricsUrl: string | null;
  title: string;
  artist: string;
  artworkUrl: string | null;
  animatedArtworkUrl: string | null;
  vinylArtworkUrl?: string | null;
  durationMs: number;
  album: string | null;
  soundcloudId: string | null;
  metadataResolved: boolean;
}

function urlSegments(url: string): string[] {
  try {
    return new URL(url).pathname.split("/").filter(Boolean);
  } catch {
    return [];
  }
}

function humanizeSlug(slug: string): string {
  let decoded = slug;
  try {
    decoded = decodeURIComponent(slug);
  } catch {
    // Keep the raw slug if it is not valid URL encoding.
  }
  return decoded
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b[a-z]/g, (char) => char.toUpperCase());
}

export function fallbackTitleFromUrl(url: string): string {
  const segments = urlSegments(url);
  const slug = segments[segments.length - 1];
  return slug ? humanizeSlug(slug) : "Untitled";
}

export function fallbackArtistFromUrl(url: string): string {
  const segments = urlSegments(url);
  return segments[0] ? humanizeSlug(segments[0]) : "Unknown artist";
}

/** Request the 500px SoundCloud artwork variant when a smaller variant is given. */
export function normalizeArtworkUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  return trimmed
    .replace(/^http:\/\//i, "https://")
    .replace(/-large\.(jpg|jpeg|png|webp)/i, "-t500x500.$1")
    .replace(/-t300x300\./, "-t500x500.");
}

export function parseOEmbedTrackId(html: unknown): string | null {
  if (typeof html !== "string") return null;
  const match = html.match(/tracks(?:%2F|\/)(\d+)/i);
  return match ? match[1] : null;
}

/** SoundCloud's oEmbed title is "<title> by <uploader>"; keep the real title only. */
export function stripAuthorSuffix(title: string, author: string | undefined): string {
  const cleanTitle = title.trim();
  const cleanAuthor = author?.trim();
  if (!cleanAuthor) return cleanTitle;
  const suffix = ` by ${cleanAuthor}`;
  if (
    cleanTitle.length > suffix.length &&
    cleanTitle.toLowerCase().endsWith(suffix.toLowerCase())
  ) {
    return cleanTitle.slice(0, -suffix.length).trim() || cleanTitle;
  }
  return cleanTitle;
}

export function parseOEmbedPayload(payload: unknown): ResolvedMetadata | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;

  const rawTitle = typeof record.title === "string" ? record.title.trim() : "";
  const author = typeof record.author_name === "string" ? record.author_name.trim() : "";
  const title = stripAuthorSuffix(rawTitle, author) || undefined;
  if (!title && !author) return null;

  const thumbnail =
    typeof record.thumbnail_url === "string" ? record.thumbnail_url : null;
  const duration =
    typeof record.duration === "number" && Number.isFinite(record.duration) && record.duration > 0
      ? Math.round(record.duration)
      : undefined;

  return {
    title,
    artist: author || undefined,
    artworkUrl: normalizeArtworkUrl(thumbnail),
    soundcloudId: parseOEmbedTrackId(record.html),
    durationMs: duration,
  };
}

/**
 * Merge catalog overrides, cached SoundCloud metadata and slug fallbacks.
 * Missing values stay missing; nothing is invented.
 */
export function mergeTrackMetadata(
  track: CatalogTrack,
  resolved?: ResolvedMetadata,
): DisplayTrack {
  const title =
    track.title?.trim() || resolved?.title?.trim() || fallbackTitleFromUrl(track.soundcloudUrl);
  const artist =
    track.artist?.trim() || resolved?.artist?.trim() || fallbackArtistFromUrl(track.soundcloudUrl);

  const artworkUrl = normalizeArtworkUrl(
    track.artworkUrl !== undefined ? track.artworkUrl : resolved?.artworkUrl,
  );

  const overrideDuration =
    typeof track.durationMs === "number" && Number.isFinite(track.durationMs) && track.durationMs > 0
      ? Math.round(track.durationMs)
      : 0;
  const resolvedDuration =
    typeof resolved?.durationMs === "number" &&
    Number.isFinite(resolved.durationMs) &&
    resolved.durationMs > 0
      ? Math.round(resolved.durationMs)
      : 0;

  const album = track.album?.trim() || resolved?.album?.trim() || null;
  const animatedArtworkUrl =
    typeof track.animatedArtworkUrl === "string" && track.animatedArtworkUrl.trim()
      ? track.animatedArtworkUrl.trim()
      : null;

  return {
    id: track.id,
    soundcloudUrl: track.soundcloudUrl,
    lyricsUrl: track.lyricsUrl ?? null,
    title,
    artist,
    artworkUrl,
    animatedArtworkUrl,
    durationMs: overrideDuration || resolvedDuration,
    album,
    soundcloudId: resolved?.soundcloudId ?? null,
    metadataResolved: Boolean(resolved?.title || resolved?.artist || resolved?.artworkUrl),
  };
}
