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

function hslToHex(hsl: HSL): string {
  const { r, g, b } = hslToRgb(hsl);
  return rgbToHex(r, g, b);
}

/**
 * Extract a five-color ambient palette from RGBA pixel data (e.g. a 32x32
 * canvas sample). Deterministic, dependency-free and safe to unit test.
 */
export function extractPaletteFromPixels(data: Uint8ClampedArray | readonly number[]): ArtworkPalette {
  // Overlapping hue sectors keep close shades together, including across red.
  const sectors = Array.from({ length: 24 }, () => ({
    count: 0, weight: 0, hueDelta: 0, saturation: 0, light: 0,
  }));
  let count = 0;
  let luminance = 0;
  let saturation = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const { h, s, l } = rgbToHsl(r, g, b);
    count++;
    luminance += (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    saturation += s;
    const chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
    if (chroma < .055 || l < .07 || l > .93) continue;
    for (const center of [Math.floor(h / 15), Math.floor(h / 15) + 1]) {
      const sector = sectors[center % sectors.length];
      const delta = h - center * 15;
      const proximity = 1 - Math.abs(delta) / 15;
      if (proximity < .1) continue;
      const weight = proximity * chroma * (.35 + .65 * s) * (1 - Math.abs(l - .5));
      sector.count++;
      sector.weight += weight;
      sector.hueDelta += delta * weight;
      sector.saturation += s * weight;
      sector.light += l * weight;
    }
  }
  if (!count) return { ...FALLBACK_PALETTE, updatedAt: Date.now() };
  const avgLum = luminance / count;
  const avgSat = saturation / count;
  let best = 0;
  let tone = { h: 0, s: 0, l: clamp(avgLum, .38, .56) };
  sectors.forEach((sector, index) => {
    if (sector.count < Math.max(1, Math.ceil(count * .025))) return;
    // Sublinear coverage lets vivid accents compete with broad, dull backgrounds.
    const score = sector.weight / Math.pow(sector.count, .62);
    if (score <= best) return;
    best = score;
    tone = {
      h: index * 15 + sector.hueDelta / sector.weight,
      s: Math.min(.76, sector.saturation / sector.weight * 1.08),
      l: clamp(sector.light / sector.weight, .38, .58),
    };
  });
  const colors = [0, .065, -.065, -.035, .035].map((shift) =>
    hslToHex({ ...tone, l: tone.l + shift }),
  );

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
      name: "290fm-palettes-v3",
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
