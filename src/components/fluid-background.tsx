"use client";

import { useState, type CSSProperties } from "react";
import { useArtworkPalette, type ArtworkPalette } from "@/lib/palette";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function parseHexRgb(hex: string): { r: number; g: number; b: number } | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const value = Number.parseInt(match[1], 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

/**
 * Tunes the extracted palette into ambient field colors. Brighter and more
 * saturated artwork produces slightly richer fields; muted art stays quieter.
 */
function tunedRgb(hex: string, brightness: number, saturation: number): string {
  const rgb = parseHexRgb(hex) ?? { r: 125, g: 35, b: 52 };
  const gray = 0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b;
  const r = clamp((gray + (rgb.r - gray) * saturation) * brightness, 0, 255);
  const g = clamp((gray + (rgb.g - gray) * saturation) * brightness, 0, 255);
  const b = clamp((gray + (rgb.b - gray) * saturation) * brightness, 0, 255);
  return `${Math.round(r)} ${Math.round(g)} ${Math.round(b)}`;
}

function layerStyle(palette: ArtworkPalette): CSSProperties {
  const colors = Array.from({ length: 5 }, (_, index) => {
    return palette.colors[index] ?? palette.colors[palette.colors.length - 1] ?? "#4b2630";
  });
  const brightness = 0.9 + clamp(palette.luminance, 0, 1) * 0.3;
  const saturation = 0.88 + clamp(palette.saturation, 0, 1) * 0.34;
  return {
    "--f1": tunedRgb(colors[0], brightness, saturation),
    "--f2": tunedRgb(colors[1], brightness * 0.96, saturation),
    "--f3": tunedRgb(colors[2], brightness, saturation * 0.96),
    "--f4": tunedRgb(colors[3], brightness * 1.04, saturation),
    "--f5": tunedRgb(colors[4], brightness * 0.94, saturation),
  } as CSSProperties;
}

function paletteSignature(palette: ArtworkPalette): string {
  return `${palette.colors.join(",")}|${palette.luminance}|${palette.saturation}|${palette.fallback ? "f" : "x"}`;
}

function FluidFields() {
  return (
    <>
      <div className="fluid-field fluid-field-a" />
      <div className="fluid-field fluid-field-b" />
      <div className="fluid-field fluid-field-c" />
      <div className="fluid-field fluid-field-d" />
      <div className="fluid-field fluid-field-e" />
    </>
  );
}

interface LayerState {
  current: ArtworkPalette;
  previous: ArtworkPalette | null;
  generation: number;
}

/**
 * Fluidity background for the immersive screen. Five large overlapping radial
 * color fields drift slowly using compositor-only transforms. Palette changes
 * crossfade between two static gradient layers; React never updates per frame.
 */
export function FluidBackground({
  artworkUrl,
  active,
}: {
  artworkUrl: string | null;
  active: boolean;
}) {
  const palette = useArtworkPalette(artworkUrl);
  const signature = paletteSignature(palette);

  const [layers, setLayers] = useState<LayerState>(() => ({
    current: palette,
    previous: null,
    generation: 0,
  }));

  // Adjusting state during render (React's documented pattern for derived
  // state from props) swaps in a fresh crossfade layer without an extra effect.
  if (paletteSignature(layers.current) !== signature) {
    setLayers({
      current: palette,
      previous: layers.current,
      generation: layers.generation + 1,
    });
  }

  const lum = clamp(layers.current.luminance, 0, 1);
  const veilBase = clamp(0.34 + lum * 0.4, 0.38, 0.66);
  const veil = {
    left: clamp(veilBase + 0.12, 0, 0.82),
    middle: clamp(veilBase - 0.1, 0, 0.7),
    right: clamp(veilBase + 0.02, 0, 0.78),
  };

  return (
    <div
      aria-hidden="true"
      data-active={active ? "true" : "false"}
      className="fluid-backdrop pointer-events-none absolute inset-0 overflow-hidden bg-[#07070a]"
    >
      {layers.previous ? (
        <div className="fluid-palette" style={layerStyle(layers.previous)}>
          <FluidFields />
        </div>
      ) : null}
      <div
        key={layers.generation}
        className="fluid-palette fluid-palette-enter"
        style={layerStyle(layers.current)}
      >
        <FluidFields />
      </div>

      <div
        className="absolute inset-0 transition-[background] duration-700 ease-out"
        style={{
          background: `linear-gradient(90deg, rgba(5, 5, 8, ${veil.left.toFixed(3)}) 0%, rgba(5, 5, 8, ${veil.middle.toFixed(3)}) 46%, rgba(5, 5, 8, ${veil.right.toFixed(3)}) 100%)`,
        }}
      />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(5,5,8,0.42)_0%,rgba(5,5,8,0.08)_24%,rgba(5,5,8,0.06)_64%,rgba(5,5,8,0.62)_100%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(92%_78%_at_50%_46%,transparent_36%,rgba(0,0,0,0.44)_100%)]" />
    </div>
  );
}
