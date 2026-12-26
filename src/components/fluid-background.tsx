"use client";
import { useEffect, useState, type CSSProperties } from "react";
import { getCatalogTrack, type CatalogTrack } from "@/lib/catalog";
import { useArtworkPalette } from "@/lib/palette";
import { usePersonal } from "@/lib/personal";
import { usePlayerStore } from "@/lib/player/store";
import type { DisplayTrack } from "@/lib/metadata";

const neutral = ["#34343b", "#29292f", "#222229", "#1c1c21", "#35353c"];

function Visualizer({ track }: { track: CatalogTrack }) {
  const intensity = usePersonal((s) => s.intensity);
  const running = usePlayerStore((s) => s.isPlaying && !s.isBuffering && !s.isLoading);
  const preset = (track.visualizer?.preset || track.mood || track.genre || "default").toLowerCase();
  const quiet = ["sad", "ambient"].includes(preset);
  const warm = ["love", "romance"].includes(preset);
  const sharp = preset === "trap";
  return (
    <div
      className="edge"
      data-running={running}
      style={
        {
          opacity: Math.min(
            1,
            (intensity / 100) *
              (track.visualizer?.intensity ?? 1) *
              (quiet ? 0.5 : sharp ? 1.3 : 1),
          ),
          "--breath": sharp ? "5s" : quiet ? "14s" : warm ? "11s" : "8s",
          "--orbit": quiet ? "46s" : sharp ? "20s" : "32s",
        } as CSSProperties
      }
    >
      <div className="rim" />
      <div className="traveler" />
    </div>
  );
}

export function FluidBackground({
  track,
  active,
  home = false,
}: {
  track: DisplayTrack | null;
  active: boolean;
  home?: boolean;
}) {
  const item = getCatalogTrack(track?.id);
  const playing = usePlayerStore((s) => s.isPlaying && !s.isBuffering);
  const override = item?.palette?.filter((c) => /^#[0-9a-f]{6}$/i.test(c));
  const palette = useArtworkPalette(override?.length ? null : track?.artworkUrl);
  const colors = override?.length ? override : palette.fallback ? neutral : palette.colors;
  const [layers, setLayers] = useState([colors.join(",")]);
  const signature =
    track?.artworkUrl && !override?.length && palette.fallback && !palette.updatedAt
      ? layers.at(-1)!
      : colors.join(",");
  if (layers.at(-1) !== signature) setLayers([layers.at(-1)!, signature]);
  useEffect(() => {
    if (layers.length === 1) return;
    const timeout = setTimeout(() => setLayers([signature]), 1850);
    return () => clearTimeout(timeout);
  }, [layers, signature]);

  return (
    <div
      aria-hidden="true"
      className={home ? "atmosphere shell-sky" : "atmosphere"}
      data-active={active && playing}
      style={{ "--edge": colors[1] ?? colors[0] } as CSSProperties}
    >
      {layers.map((key) => {
        const shades = key.split(",");
        return (
          <div
            key={key}
            className="mesh"
            style={
              Object.fromEntries(
                Array.from({ length: 5 }, (_, i) => ["--c" + i, shades[i % shades.length]]),
              ) as CSSProperties
            }
          >
            <div />
            <div />
            <div />
          </div>
        );
      })}
      <div className="veil" />
      {!home && active && item && <Visualizer track={item} />}
    </div>
  );
}
