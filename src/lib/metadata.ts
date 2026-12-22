"use client";

import { useMemo } from "react";
import snapshot from "../../data/soundcloud-metadata.json";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { CATALOG, CATALOG_BY_ID, CATALOG_IDS, isCatalogTrackId } from "@/lib/catalog";
import {
  mergeTrackMetadata,
  parseOEmbedPayload,
  type DisplayTrack,
  type ResolvedMetadata,
} from "@/lib/metadata-parse";

export type { DisplayTrack, ResolvedMetadata };
export {
  fallbackArtistFromUrl,
  fallbackTitleFromUrl,
  mergeTrackMetadata,
  normalizeArtworkUrl,
  parseOEmbedPayload,
  parseOEmbedTrackId,
  stripAuthorSuffix,
} from "@/lib/metadata-parse";

const MAX_CONCURRENT_REQUESTS = 3;
const REQUEST_TIMEOUT_MS = 15_000;
const FAILURE_RETRY_MS = 6 * 60 * 60 * 1000;

interface MetadataState {
  byTrackId: Record<string, ResolvedMetadata>;
  hasHydrated: boolean;
  setHydrated: (value: boolean) => void;
  record: (trackId: string, patch: ResolvedMetadata) => void;
  recordFailure: (trackId: string, timestamp: number) => void;
  prune: (validIds: ReadonlySet<string>) => void;
}

// Match on URL so changing a catalog entry cannot attach another upload's metadata.
const byUrl: Record<string, ResolvedMetadata> = snapshot;
const initialMetadata: Record<string, ResolvedMetadata> = {};
for (const track of CATALOG) {
  const entry = byUrl[track.soundcloudUrl];
  if (entry) initialMetadata[track.id] = entry;
}

export const useMetadataStore = create<MetadataState>()(
  persist(
    (set) => ({
      byTrackId: initialMetadata,
      hasHydrated: false,

      setHydrated(value) {
        set({ hasHydrated: value });
      },

      record(trackId, patch) {
        set((state) => {
          const previous = state.byTrackId[trackId] ?? {};
          const next: ResolvedMetadata = { ...previous };
          for (const key of Object.keys(patch) as Array<keyof ResolvedMetadata>) {
            const value = patch[key];
            if (value !== undefined) {
              (next as Record<string, unknown>)[key] = value;
            }
          }
          next.updatedAt = Date.now();
          delete next.failedAt;
          return { byTrackId: { ...state.byTrackId, [trackId]: next } };
        });
      },

      recordFailure(trackId, timestamp) {
        set((state) => {
          const previous = state.byTrackId[trackId];
          if (previous?.title || previous?.artist || previous?.artworkUrl) return state;
          return {
            byTrackId: {
              ...state.byTrackId,
              [trackId]: { ...(previous ?? {}), failedAt: timestamp, updatedAt: timestamp },
            },
          };
        });
      },

      prune(validIds) {
        set((state) => {
          const next: Record<string, ResolvedMetadata> = {};
          for (const [id, value] of Object.entries(state.byTrackId)) {
            if (validIds.has(id)) next[id] = value;
          }
          return { byTrackId: next };
        });
      },
    }),
    {
      name: "290fm-metadata-v1",
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      merge: (persisted, current) => {
        const cached = (persisted as Partial<MetadataState> | null)?.byTrackId ?? {};
        const byTrackId = { ...initialMetadata };
        for (const [id, entry] of Object.entries(cached)) {
          const seed = initialMetadata[id];
          if (!seed) byTrackId[id] = entry;
          else if (entry.source === "widget" && entry.soundcloudId === seed.soundcloudId) {
            byTrackId[id] = { ...seed, ...entry };
          }
        }
        return { ...current, byTrackId };
      },
      partialize: (state) => ({ byTrackId: state.byTrackId }),
    },
  ),
);

let hydratePromise: Promise<void> | null = null;

/** Hydrate the persistent metadata cache and drop entries no longer in the catalog. */
export function hydrateMetadataStore(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  const state = useMetadataStore.getState();
  if (state.hasHydrated) return Promise.resolve();
  if (hydratePromise) return hydratePromise;

  hydratePromise = Promise.resolve(useMetadataStore.persist.rehydrate())
    .catch(() => undefined)
    .then(() => {
      const validIds = new Set(CATALOG_IDS);
      const current = useMetadataStore.getState();
      const hasStale = Object.keys(current.byTrackId).some((id) => !validIds.has(id));
      if (hasStale) current.prune(validIds);
      current.setHydrated(true);
      hydratePromise = null;
    });

  return hydratePromise;
}

/** Called when the single playback widget reports authoritative sound metadata. */
export function recordWidgetMetadata(
  trackId: string,
  patch: {
    title?: string;
    artist?: string;
    artworkUrl?: string | null;
    durationMs?: number;
    soundcloudId?: string | null;
  },
): void {
  if (typeof window === "undefined" || !isCatalogTrackId(trackId)) return;
  const clean: ResolvedMetadata = {};
  if (patch.title?.trim()) clean.title = patch.title.trim();
  if (patch.artist?.trim()) clean.artist = patch.artist.trim();
  if (patch.artworkUrl !== undefined) clean.artworkUrl = patch.artworkUrl;
  if (typeof patch.durationMs === "number" && patch.durationMs > 0) {
    clean.durationMs = Math.round(patch.durationMs);
  }
  if (patch.soundcloudId) clean.soundcloudId = patch.soundcloudId;
  if (Object.keys(clean).length === 0) return;

  void hydrateMetadataStore().then(() => {
    if (!isCatalogTrackId(trackId)) return;
    useMetadataStore.getState().record(trackId, { ...clean, source: "widget" });
  });
}

// Bounded metadata-loading queue (official SoundCloud oEmbed, no API key).
const pendingQueue: string[] = [];
const enqueued = new Set<string>();
const inFlight = new Set<string>();
let activeRequests = 0;

function needsOEmbed(trackId: string): boolean {
  const metadata = useMetadataStore.getState().byTrackId[trackId];
  if (!metadata) return true;
  if (metadata.failedAt && Date.now() - metadata.failedAt < FAILURE_RETRY_MS) return false;
  return !(metadata.title || metadata.artist || metadata.artworkUrl);
}

async function resolveTrackMetadata(trackId: string): Promise<void> {
  const track = CATALOG_BY_ID[trackId];
  if (!track) return;

  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    const endpoint = `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(
      track.soundcloudUrl,
    )}`;
    const response = await fetch(endpoint, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error(`oEmbed request failed with status ${response.status}`);
    const payload: unknown = await response.json();
    const parsed = parseOEmbedPayload(payload);
    if (!parsed) throw new Error("oEmbed response contained no usable metadata");
    if (!isCatalogTrackId(trackId)) return;
    useMetadataStore.getState().record(trackId, { ...parsed, source: "oembed" });
  } catch {
    if (!isCatalogTrackId(trackId)) return;
    if (timedOut || !controller.signal.aborted) {
      useMetadataStore.getState().recordFailure(trackId, Date.now());
    }
  } finally {
    clearTimeout(timeout);
    inFlight.delete(trackId);
    activeRequests -= 1;
    pumpMetadataQueue();
  }
}

function pumpMetadataQueue(): void {
  while (activeRequests < MAX_CONCURRENT_REQUESTS && pendingQueue.length > 0) {
    const trackId = pendingQueue.shift() as string;
    enqueued.delete(trackId);
    if (!isCatalogTrackId(trackId) || inFlight.has(trackId) || !needsOEmbed(trackId)) {
      continue;
    }
    activeRequests += 1;
    inFlight.add(trackId);
    void resolveTrackMetadata(trackId);
  }
}

/** Enqueue metadata resolution for specific catalog tracks. Safe to call repeatedly. */
export function requestTrackMetadata(trackIds: readonly string[]): void {
  if (typeof window === "undefined") return;
  for (const trackId of trackIds) {
    if (!isCatalogTrackId(trackId)) continue;
    if (enqueued.has(trackId) || inFlight.has(trackId)) continue;
    if (!needsOEmbed(trackId)) continue;
    enqueued.add(trackId);
    pendingQueue.push(trackId);
  }
  pumpMetadataQueue();
}

export function useDisplayTrack(trackId: string | null | undefined): DisplayTrack | null {
  const resolved = useMetadataStore((state) =>
    trackId ? state.byTrackId[trackId] : undefined,
  );
  return useMemo(() => {
    if (!trackId) return null;
    const track = CATALOG_BY_ID[trackId];
    if (!track) return null;
    return mergeTrackMetadata(track, resolved);
  }, [trackId, resolved]);
}

export function useDisplayTracks(): DisplayTrack[] {
  const byTrackId = useMetadataStore((state) => state.byTrackId);
  return useMemo(
    () => CATALOG.map((track) => mergeTrackMetadata(track, byTrackId[track.id])),
    [byTrackId],
  );
}
