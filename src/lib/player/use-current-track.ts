"use client";

import { useMemo } from "react";
import { useDisplayTrack, type DisplayTrack } from "@/lib/metadata";
import { usePlayerStore } from "@/lib/player/store";

/**
 * Current queue entry merged with the live metadata cache. Player state stores
 * a snapshot for persistence; the metadata cache can resolve after hydration,
 * so display components read the merged result here.
 */
export function useCurrentTrackView(): DisplayTrack | null {
  const trackId = usePlayerStore((state) =>
    state.currentIndex >= 0 ? (state.tracks[state.currentIndex]?.id ?? null) : null,
  );
  const storedTrack = usePlayerStore((state) =>
    state.currentIndex >= 0 ? state.tracks[state.currentIndex] : undefined,
  );
  const display = useDisplayTrack(trackId);

  return useMemo(() => {
    if (display) return display;
    if (!storedTrack) return null;
    return {
      id: storedTrack.id,
      soundcloudUrl: storedTrack.url,
      lyricsUrl: storedTrack.lyricsUrl,
      title: storedTrack.title,
      artist: storedTrack.artist,
      artworkUrl: storedTrack.artworkUrl,
      animatedArtworkUrl: null,
      durationMs: storedTrack.durationMs,
      album: null,
      soundcloudId: null,
      metadataResolved: false,
    };
  }, [display, storedTrack]);
}

export function useCurrentTrackId(): string | null {
  return usePlayerStore((state) =>
    state.currentIndex >= 0 ? (state.tracks[state.currentIndex]?.id ?? null) : null,
  );
}
