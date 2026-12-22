"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export interface ArtworkPalette {
  /** Five representative, ambient-tuned colors as #rrggbb. */
  colors: string[];
  /** Average luminance of the source artwork (0..1). */
  luminance: number;
  /** Average saturation of the source artwork (0..1). */
  saturation: number;
  fallback: boolean;
  updatedAt?: number;
}

export const FALLBACK_PALETTE: ArtworkPalette = {
  colors: ["#7d2334", "#392138", "#1f2a3c", "#4e2b30", "#272532"],
  luminance: 0.28,
  saturation: 0.42,
  fallback: true,
};

interface HSL {
  h: number;
  s: number;
  l: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function rgbToHsl(r: number, g: number, b: number): HSL {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const delta = max - min;
  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let h: number;
  if (max === rn) h = (gn - bn) / delta + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / delta + 2;
  else h = (rn - gn) / delta + 4;
  return { h: h * 60, s, l };
}

function hslToRgb({ h, s, l }: HSL): { r: number; g: number; b: number } {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hue < 60) [rp, gp, bp] = [c, x, 0];
  else if (hue < 120) [rp, gp, bp] = [x, c, 0];
  else if (hue < 180) [rp, gp, bp] = [0, c, x];
  else if (hue < 240) [rp, gp, bp] = [0, x, c];
  else if (hue < 300) [rp, gp, bp] = [x, 0, c];
  else [rp, gp, bp] = [c, 0, x];
  return {
    r: Math.round((rp + m) * 255),
    g: Math.round((gp + m) * 255),
    b: Math.round((bp + m) * 255),
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b]
    .map((value) => clamp(Math.round(value), 0, 255).toString(16).padStart(2, "0"))
    .join("")}`;
}

export function hexToRgba(hex: string, alpha: number): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return `rgba(255, 255, 255, ${alpha})`;
  const value = Number.parseInt(match[1], 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function ambientHsl(hsl: HSL): HSL {
  return {
    h: hsl.h,
    s: clamp(hsl.s * 1.18 + 0.06, 0.1, 0.86),
    l: clamp(hsl.l < 0.3 ? 0.42 : hsl.l > 0.72 ? 0.62 : hsl.l, 0.38, 0.66),
  };
}

function hslToHex(hsl: HSL): string {
  const { r, g, b } = hslToRgb(hsl);
  return rgbToHex(r, g, b);
}

/**
 * Extract a five-color ambient palette from RGBA pixel data (e.g. a 32x32
 * canvas sample). Deterministic, dependency-free and safe to unit test.
 */
export function extractPaletteFromPixels(data: Uint8ClampedArray | readonly number[]): ArtworkPalette {
  const hue: number[] = [];
  const sat: number[] = [];
  const light: number[] = [];
  const lum: number[] = [];
  const pixels: Array<{ r: number; g: number; b: number; h: number; s: number; l: number; lum: number }> = [];

  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const hsl = rgbToHsl(r, g, b);
    const pixelLum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    pixels.push({ r, g, b, h: hsl.h, s: hsl.s, l: hsl.l, lum: pixelLum });
    hue.push(hsl.h);
    sat.push(hsl.s);
    light.push(hsl.l);
    lum.push(pixelLum);
  }

  if (pixels.length === 0) {
    return { ...FALLBACK_PALETTE, updatedAt: Date.now() };
  }

  const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const avgLum = average(lum);
  const avgSat = average(sat);

  let usable = pixels.filter((pixel) => pixel.lum > 0.045 && pixel.lum < 0.965);
  if (usable.length < Math.max(12, pixels.length * 0.08)) usable = pixels;

  const K = 5;
  const sorted = [...usable].sort((a, b) => a.h - b.h || a.l - b.l);
  const centroids: Array<{ r: number; g: number; b: number }> = [];
  for (let k = 0; k < K; k += 1) {
    const pick = sorted[Math.min(sorted.length - 1, Math.floor(((k + 0.5) / K) * sorted.length))];
    centroids.push({ r: pick.r, g: pick.g, b: pick.b });
  }

  const counts = new Array<number>(K).fill(0);
  for (let iteration = 0; iteration < 10; iteration += 1) {
    const sums = Array.from({ length: K }, () => ({ r: 0, g: 0, b: 0, count: 0 }));
    for (const pixel of usable) {
      let best = 0;
      let bestDistance = Number.POSITIVE_INFINITY;
      for (let k = 0; k < K; k += 1) {
        const dr = pixel.r - centroids[k].r;
        const dg = pixel.g - centroids[k].g;
        const db = pixel.b - centroids[k].b;
        const distance = dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = k;
        }
      }
      sums[best].r += pixel.r;
      sums[best].g += pixel.g;
      sums[best].b += pixel.b;
      sums[best].count += 1;
    }
    for (let k = 0; k < K; k += 1) {
      counts[k] = sums[k].count;
      if (sums[k].count > 0) {
        centroids[k] = {
          r: sums[k].r / sums[k].count,
          g: sums[k].g / sums[k].count,
          b: sums[k].b / sums[k].count,
        };
      }
    }
  }

  const ordered = centroids
    .map((centroid, index) => ({ ...centroid, count: counts[index] }))
    .sort((a, b) => b.count - a.count);

  const colors: string[] = [];
  const chosen: HSL[] = [];
  for (const centroid of ordered) {
    if (colors.length >= 5) break;
    const hsl = ambientHsl(
      rgbToHsl(Math.round(centroid.r), Math.round(centroid.g), Math.round(centroid.b)),
    );
    const isDuplicate = chosen.some(
      (existing) =>
        Math.abs(existing.h - hsl.h) < 8 &&
        Math.abs(existing.s - hsl.s) < 0.08 &&
        Math.abs(existing.l - hsl.l) < 0.05,
    );
    if (isDuplicate) continue;
    chosen.push(hsl);
    colors.push(hslToHex(hsl));
  }

  let variant = 0;
  while (colors.length < 5) {
    const base = chosen.length > 0 ? chosen[variant % chosen.length] : { h: 350, s: 0.45, l: 0.46 };
    const shifted: HSL = {
      h: (base.h + 31 * (variant + 1)) % 360,
      s: clamp(base.s * 1.08 + 0.05, 0.12, 0.82),
      l: clamp(base.l + (variant % 2 === 0 ? 0.07 : -0.05), 0.34, 0.68),
    };
    chosen.push(shifted);
    colors.push(hslToHex(shifted));
    variant += 1;
  }

  return {
    colors,
    luminance: Math.round(avgLum * 1000) / 1000,
    saturation: Math.round(avgSat * 1000) / 1000,
    fallback: false,
    updatedAt: Date.now(),
  };
}

interface PaletteState {
  palettes: Record<string, ArtworkPalette>;
  hasHydrated: boolean;
  setHydrated: (value: boolean) => void;
  setPalette: (artworkUrl: string, palette: ArtworkPalette) => void;
}

export const usePaletteStore = create<PaletteState>()(
  persist(
    (set) => ({
      palettes: {},
      hasHydrated: false,
      setHydrated(value) {
        set({ hasHydrated: value });
      },
      setPalette(artworkUrl, palette) {
        set((state) => ({
          palettes: { ...state.palettes, [artworkUrl]: palette },
        }));
      },
    }),
    {
      name: "290fm-palettes-v1",
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      partialize: (state) => ({ palettes: state.palettes }),
    },
  ),
);

let paletteHydratePromise: Promise<void> | null = null;

export function hydratePaletteStore(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (usePaletteStore.getState().hasHydrated) return Promise.resolve();
  if (paletteHydratePromise) return paletteHydratePromise;
  paletteHydratePromise = Promise.resolve(usePaletteStore.persist.rehydrate())
    .catch(() => undefined)
    .then(() => {
      usePaletteStore.getState().setHydrated(true);
      paletteHydratePromise = null;
    });
  return paletteHydratePromise;
}

const extractionPromises = new Map<string, Promise<ArtworkPalette>>();

function fallbackResult(): ArtworkPalette {
  return { ...FALLBACK_PALETTE, updatedAt: Date.now() };
}

async function extractPaletteFromUrl(artworkUrl: string): Promise<ArtworkPalette> {
  const existing = extractionPromises.get(artworkUrl);
  if (existing) return existing;

  const task = new Promise<ArtworkPalette>((resolve) => {
    if (typeof window === "undefined") {
      resolve(fallbackResult());
      return;
    }
    const image = new window.Image();
    image.crossOrigin = "anonymous";
    image.decoding = "async";
    let settled = false;
    const finish = (palette: ArtworkPalette) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(palette);
    };
    const timer = window.setTimeout(() => finish(fallbackResult()), 8000);

    image.onload = () => {
      try {
        const size = 32;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("2D canvas unavailable");
        context.drawImage(image, 0, 0, size, size);
        const data = context.getImageData(0, 0, size, size).data;
        finish(extractPaletteFromPixels(data));
      } catch {
        // CORS-tainted canvas or unsupported image: use the graceful fallback.
        finish(fallbackResult());
      }
    };
    image.onerror = () => finish(fallbackResult());
    image.src = artworkUrl;
  }).finally(() => {
    extractionPromises.delete(artworkUrl);
  });

  extractionPromises.set(artworkUrl, task);
  return task;
}

/**
 * Returns the cached ambient palette for an artwork URL, extracting it once
 * when needed. Falls back to a stable palette for missing/CORS-restricted art.
 */
export function useArtworkPalette(artworkUrl: string | null | undefined): ArtworkPalette {
  const normalized = artworkUrl ?? null;
  const stored = usePaletteStore((state) => (normalized ? state.palettes[normalized] : undefined));

  useEffect(() => {
    if (!normalized) return;
    let cancelled = false;
    void hydratePaletteStore().then(() => {
      if (cancelled) return;
      if (usePaletteStore.getState().palettes[normalized]) return;
      void extractPaletteFromUrl(normalized).then((palette) => {
        if (!normalized) return;
        if (usePaletteStore.getState().palettes[normalized]) return;
        usePaletteStore.getState().setPalette(normalized, palette);
      });
    });
    return () => {
      cancelled = true;
    };
  }, [normalized]);

  return stored ?? FALLBACK_PALETTE;
}
