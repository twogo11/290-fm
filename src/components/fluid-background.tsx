"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Sparkle } from "lucide-react";
import { getCatalogTrack, type CatalogTrack } from "@/lib/catalog";
import { useArtworkPalette } from "@/lib/palette";
import { usePersonal } from "@/lib/personal";
import { pulseAge } from "@/lib/listening";
import { LyricsClock } from "@/lib/lyrics/sync";
import { usePlayerStore } from "@/lib/player/store";
import type { DisplayTrack } from "@/lib/metadata";

const neutral = ["#34343b", "#29292f", "#222229", "#1c1c21", "#35353c"];
const empty: number[] = [];

function Visualizer({ track }: { track: CatalogTrack }) {
  const mode = usePersonal((s) => s.mode);
  const reduced = usePersonal((s) => s.reduced);
  const intensity = usePersonal((s) => s.intensity);
  const running = usePlayerStore((s) => s.isPlaying && !s.isBuffering && !s.isLoading);
  const [remote, setRemote] = useState<number[]>(empty);
  const glow = useRef<HTMLDivElement>(null);
  const preset = (track.visualizer?.preset || track.mood || track.genre || "default").toLowerCase();
  const quiet = ["sad", "ambient"].includes(preset);
  const warm = ["love", "romance"].includes(preset);
  const sharp = preset === "trap";
  const beats = remote.length ? remote : (track.beatsMs ?? empty);
  const timed =
    mode.includes("Beat") && (beats.length > 0 || (track.bpm && track.beatOffsetMs != null));
  useEffect(() => {
    if (!track.beatMapUrl || !mode.includes("Beat")) return;
    const controller = new AbortController();
    fetch(track.beatMapUrl, { signal: controller.signal })
      .then((r) => r.json())
      .then((data) => {
        const times = Array.isArray(data) ? data : data?.beatsMs;
        if (Array.isArray(times) && !controller.signal.aborted)
          setRemote(times.filter((n) => Number.isFinite(n) && n >= 0).sort((a, b) => a - b));
      })
      .catch(() => {
        /* continue with the optional tempo grid or ambient motion */
      });
    return () => controller.abort();
  }, [track, mode]);
  useEffect(() => {
    const el = glow.current;
    if (!el || !running || !timed || reduced) return;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const clock = new LyricsClock();
    let version = -1,
      frame = 0,
      value = 0,
      last = 0;
    function sync() {
      const s = usePlayerStore.getState();
      clock.sync({
        positionMs: s.positionMs,
        nowMs: performance.now(),
        isPlaying: s.isPlaying,
        isBuffering: s.isBuffering,
        force: version !== s.timelineVersion,
      });
      version = s.timelineVersion;
    }
    function tick(now: number) {
      const age = pulseAge(clock.getPosition(now), beats, track.bpm, track.beatOffsetMs);
      const level = Math.exp(-age / (sharp ? 150 : warm ? 480 : 290));
      // Limit the rate of change even for closely spaced timestamps.
      value += (level - value) * Math.min(1, (now - last) / 90);
      last = now;
      el!.style.opacity = String(value * (sharp ? 0.85 : quiet ? 0.24 : 0.5));
      frame = requestAnimationFrame(tick);
    }
    function start() {
      cancelAnimationFrame(frame);
      sync();
      if (!media.matches && !document.hidden) frame = requestAnimationFrame(tick);
      else el!.style.opacity = "0";
    }
    const unsubscribe = usePlayerStore.subscribe((s, p) => {
      if (s.positionMs !== p.positionMs || s.timelineVersion !== p.timelineVersion) sync();
    });
    media.addEventListener("change", start);
    document.addEventListener("visibilitychange", start);
    start();
    return () => {
      cancelAnimationFrame(frame);
      unsubscribe();
      document.removeEventListener("visibilitychange", start);
      media.removeEventListener("change", start);
      el.style.opacity = "0";
    };
  }, [beats, track, timed, reduced, running, sharp, warm, quiet]);

  if (mode === "Off") return null;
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
      <div ref={glow} className="pulse" />
      <div className="traveler" />
      {mode === "Stars & Beat Glow" &&
        [
          [5, 26],
          [91, 7],
          [97, 71],
          [23, 96],
          [3, 84],
          [69, 3],
          [94, 41],
        ]
          .slice(0, quiet ? 3 : 7)
          .map(([x, y], i) => (
            <Sparkle
              key={x}
              size={i % 3 === 0 ? 13 : 8}
              strokeWidth={1}
              fill="currentColor"
              style={{ left: x + "%", top: y + "%", animationDelay: -i * 3.7 + "s" }}
            />
          ))}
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
      {!home && active && item && <Visualizer key={item.id} track={item} />}
    </div>
  );
}
