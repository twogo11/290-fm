"use client";

import { useEffect, useState } from "react";
import { parseLyricsText, type LyricsTextDocument } from "./lrc";

export interface LyricsLoadState {
  status: "loading" | "ready" | "none";
  url: string | null;
  document: Extract<LyricsTextDocument, { kind: "synced" | "plain" }> | null;
}

const STORAGE_KEY = "290fm-lyrics-cache-v1";
const MAX_PERSISTED_ENTRIES = 40;

interface CachedLyricsEntry {
  text: string;
  fetchedAt: number;
}

const memoryCache = new Map<string, LyricsTextDocument>();

function remember(url: string, document: LyricsTextDocument) {
  memoryCache.set(url, document);
  if (memoryCache.size > MAX_PERSISTED_ENTRIES) {
    const oldest = memoryCache.keys().next();
    if (!oldest.done) memoryCache.delete(oldest.value);
  }
}

function readPersistentCache(): Record<string, CachedLyricsEntry> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as Record<string, CachedLyricsEntry>;
  } catch {
    return {};
  }
}

function readCachedText(url: string): string | null {
  const entry = readPersistentCache()[url];
  return entry && typeof entry.text === "string" ? entry.text : null;
}

function writeCachedText(url: string, text: string): void {
  if (typeof window === "undefined") return;
  try {
    const cache = readPersistentCache();
    cache[url] = { text, fetchedAt: Date.now() };
    const entries = Object.entries(cache)
      .sort((a, b) => (b[1].fetchedAt ?? 0) - (a[1].fetchedAt ?? 0))
      .slice(0, MAX_PERSISTED_ENTRIES);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Storage may be full or unavailable; the in-memory cache still works.
  }
}

/**
 * Loads lyrics directly from a remote URL. Successful results are cached by
 * URL (memory + localStorage); HTTP/CORS failures reject and are not cached.
 */
export async function loadLyricsDocument(
  url: string,
  signal?: AbortSignal,
): Promise<LyricsTextDocument> {
  const cached = memoryCache.get(url);
  if (cached) return cached;

  const cachedText = readCachedText(url);
  if (cachedText !== null) {
    const document = parseLyricsText(cachedText);
    if (document.kind !== "empty") {
      remember(url, document);
      return document;
    }
  }

  const response = await fetch(url, { signal, cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Lyrics request failed with status ${response.status}`);
  }
  const text = await response.text();
  if (signal?.aborted) {
    throw new DOMException("Lyrics request aborted", "AbortError");
  }
  const document = parseLyricsText(text);
  if (document.kind !== "empty") {
    remember(url, document);
    writeCachedText(url, text);
  }
  return document;
}

/**
 * Loads lyrics for the active track. Changing the URL aborts the previous
 * request and stale responses can never overwrite the current track.
 */
export function useTrackLyrics(lyricsUrl: string | null | undefined): LyricsLoadState {
  const url = lyricsUrl ?? null;
  const [result, setResult] = useState<{
    url: string;
    status: "ready" | "none";
    document: Extract<LyricsTextDocument, { kind: "synced" | "plain" }> | null;
  } | null>(null);

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    let active = true;

    void loadLyricsDocument(url, controller.signal)
      .then((document) => {
        if (!active || controller.signal.aborted) return;
        if (document.kind === "empty") {
          setResult({ url, status: "none", document: null });
        } else {
          setResult({ url, status: "ready", document });
        }
      })
      .catch(() => {
        if (!active || controller.signal.aborted) return;
        setResult({ url, status: "none", document: null });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [url]);

  if (!url) {
    return { status: "none", url: null, document: null };
  }
  if (!result || result.url !== url) {
    return { status: "loading", url, document: null };
  }
  return { status: result.status, url, document: result.document };
}
