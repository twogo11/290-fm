"use client";

import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { findActiveLineIndex, lyricsOutroMs, toTimelineMs } from "@/lib/lyrics/lrc";
import { LyricsClock } from "@/lib/lyrics/sync";
import type { DisplayTrack } from "@/lib/metadata";
import { useArtworkPalette } from "@/lib/palette";
import { usePlayerStore } from "@/lib/player/store";
import type { ReadyLyricsDocument } from "./immersive-lyrics";
import { Volume } from "./volume";
import { SeekBar } from "./seek-bar";
import { TrackArtwork } from "./track-artwork";

const ROWS = 8;
const SPEED = 6;

function isPlaying(state: ReturnType<typeof usePlayerStore.getState>) {
  return state.isPlaying && !state.isLoading && !state.isBuffering && !state.error;
}

function Marquee({ phrases, running }: { phrases: string[]; running: boolean }) {
  const viewport = useRef<HTMLDivElement>(null);
  const measureRows = useRef<() => void>(null);

  useLayoutEffect(() => {
    const element = viewport.current!;
    const rows = Array.from(element.children) as HTMLElement[];
    const measures = rows.map((row) => row.firstElementChild as HTMLElement);
    const strips = rows.map((row) => row.lastElementChild as HTMLElement);
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const tracks = strips.map((strip) => new Animation(new KeyframeEffect(strip, [], { iterations: Infinity }), window.document.timeline));


    function measure() {
      const viewportWidth = element.clientWidth;
      if (!viewportWidth) return;
      const units = measures.map((measure) => measure.getBoundingClientRect().width);
      strips.forEach((strip, index) => {
        const phrase = measures[index].textContent ?? "";
        const copies = Math.max(1, Math.ceil(viewportWidth / Math.max(1, units[index])) + 1);
        const tile = phrase.repeat(copies);
        for (const child of strip.children) {
          if (child.textContent !== tile) child.textContent = tile;
        }
      });
      const widths = strips.map((strip) => strip.firstElementChild!.getBoundingClientRect().width);
      tracks.forEach((animation, index) => {
        const width = widths[index];
        if (!width) return;
        const effect = animation.effect as KeyframeEffect;
        const duration = (width / SPEED) * 1000;
        const oldDuration = Number(effect.getTiming().duration);
        if (oldDuration === duration) return;
        const reverse = index % 2 === 1;
        const oldPhase = oldDuration ? Number(animation.currentTime ?? 0) % oldDuration : 0;
        const offset = reverse && oldDuration ? oldDuration - oldPhase : oldPhase;
        const phase = oldDuration ? offset % duration : duration * ((index * 0.173 + 0.022) % 1);
        effect.setKeyframes([
          { transform: "translate3d(0,0,0)" },
          { transform: `translate3d(-${width}px,0,0)` },
        ]);
        effect.updateTiming({ duration, direction: reverse ? "reverse" : "normal" });
        animation.currentTime = reverse ? duration - phase : phase;
      });
    }
    // The first resize delivery measures the mounted rows before paint.
    const resize = new ResizeObserver(() => {
      measure();
      measureRows.current = measure;
    });
    resize.observe(element);
    measures.forEach((measure) => resize.observe(measure));

    function updateMotion() {
      const play = element.dataset.running === "true" && !motion.matches && !window.document.hidden;
      tracks.forEach((animation) => {
        if (play) animation.play();
        else animation.pause();
      });
    }

    const playback = new MutationObserver(updateMotion);
    playback.observe(element, { attributes: true, attributeFilter: ["data-running"] });
    motion.addEventListener("change", updateMotion);
    window.document.addEventListener("visibilitychange", updateMotion);
    updateMotion();

    return () => {
      measureRows.current = null;
      resize.disconnect();
      playback.disconnect();
      motion.removeEventListener("change", updateMotion);
      window.document.removeEventListener("visibilitychange", updateMotion);
      tracks.forEach((animation) => animation.cancel());
    };
  }, []);

  useLayoutEffect(() => { measureRows.current?.(); }, [phrases]);

  return (
    <div className="kinetic-wall" ref={viewport} aria-hidden="true" data-running={running}>
      {phrases.map((phrase, index) => (
        <div className="kinetic-row" key={index}>
          <span className="kinetic-measure">{phrase}{"\u2002"}</span>
          <div className="kinetic-strip"><span /><span /></div>
        </div>
      ))}
    </div>
  );
}

// Keep the same wrapped line as it moves from preview to active.
function fitLyrics(group: HTMLDivElement) {
  const active = group.querySelector<HTMLElement>('[data-position="active"]')!;
  const next = group.querySelector<HTMLElement>('[data-position="upcoming"]');
  const gap = next ? 22 : 0;
  const available = group.clientHeight;
  if (!available) return;
  group.style.removeProperty("font-size");
  const height = () => active.offsetHeight + gap + (next?.offsetHeight ?? 0) * 0.87;
  if (height() > available) {
    let high = parseFloat(getComputedStyle(group).fontSize);
    let low = 1;
    while (high - low > 0.5) {
      const size = (high + low) / 2;
      group.style.fontSize = size + "px";
      if (height() <= available) low = size;
      else high = size;
    }
    group.style.fontSize = low + "px";
  }
  const top = (available - height()) / 2;
  const nextTop = top + active.offsetHeight + gap;
  active.style.setProperty("--line-y", top + "px");
  next?.style.setProperty("--line-y", nextTop + "px");
}

function TrackHeader({ track, cover = false, hidden = false }: {
  track: DisplayTrack;
  cover?: boolean;
  hidden?: boolean;
}) {
  return (
    <header className="kinetic-meta" data-cover={cover} aria-hidden={hidden}>
      <TrackArtwork key={track.artworkUrl} src={track.artworkUrl} alt="" loading="eager" className="kinetic-art" />
      <div className="kinetic-identity">
        <h1 title={track.title} aria-label={track.title}>{track.title}</h1>
        <p title={track.artist}>{track.artist}</p>
      </div>
    </header>
  );
}

function SyncedCardLyrics({
  document,
  track,
  open,
}: {
  document: Extract<ReadyLyricsDocument, { kind: "synced" }>;
  track: DisplayTrack;
  open: boolean;
}) {
  const { lines, offsetMs } = document.parsed;
  const duration = usePlayerStore((state) => state.durationMs);
  const outro = useMemo(() => lyricsOutroMs(lines, duration - offsetMs), [lines, duration, offsetMs]);
  const [cue, setCue] = useState({ index: -1, reveal: false, ended: false });

  useLayoutEffect(() => {
    if (!open) return;
    const clock = new LyricsClock();
    let version = -1;
    let index = -2;
    let ended = false;
    let timeout = 0;

    function tick(reveal: boolean) {
      clearTimeout(timeout);
      const time = toTimelineMs(clock.getPosition(performance.now()), offsetMs, 0);
      const done = time >= outro;
      const next = findActiveLineIndex(lines, done ? outro - 0.001 : time);
      if (next !== index || done !== ended || !reveal) {
        index = next;
        ended = done;
        setCue((previous) => previous.index === next && previous.ended === done && (reveal || !previous.reveal)
          ? previous
          : { index: next, reveal, ended: done });
      }
      const nextStart = done ? undefined : Math.min(lines[index + 1]?.startMs ?? Infinity, outro);
      if (clock.isPlaying() && nextStart !== undefined && !window.document.hidden) {
        timeout = window.setTimeout(() => tick(true), Math.max(1, Math.ceil(nextStart - time)));
      }
    }

    function sync(visible = false) {
      const state = usePlayerStore.getState();
      const force = visible || version !== state.timelineVersion;
      version = state.timelineVersion;
      const playing = isPlaying(state);
      const result = clock.sync({
        positionMs: state.positionMs,
        nowMs: performance.now(),
        isPlaying: playing,
        isBuffering: state.isBuffering,
        trackKey: track.soundcloudUrl,
        force,
      });
      tick(playing && !result.snapped && !window.document.hidden);
    }

    const unsubscribe = usePlayerStore.subscribe((state, previous) => {
      if (state.positionMs !== previous.positionMs ||
        state.timelineVersion !== previous.timelineVersion ||
        isPlaying(state) !== isPlaying(previous)) sync();
    });
    const visibility = () => sync(true);
    window.document.addEventListener("visibilitychange", visibility);
    sync(true);
    return () => {
      unsubscribe();
      clearTimeout(timeout);
      window.document.removeEventListener("visibilitychange", visibility);
    };
  }, [lines, offsetMs, open, track.soundcloudUrl, outro]);

  const { index, reveal } = cue;
  const group = useRef<HTMLDivElement>(null);
  // Measure only on layout changes. Offsets exclude in-flight CSS transforms.
  useLayoutEffect(() => {
    if (!open) return;
    const cover = group.current!.previousElementSibling as HTMLElement;
    const compact = cover.previousElementSibling as HTMLElement;
    function align() {
      for (const selector of [".kinetic-art", ".kinetic-identity"]) {
        const small = compact.querySelector<HTMLElement>(selector)!;
        const large = cover.querySelector<HTMLElement>(selector)!;
        if (!large.offsetWidth) continue;
        const artwork = selector === ".kinetic-art";
        const scale = artwork ? small.offsetWidth / large.offsetWidth : 2 / 3;
        const x = compact.offsetLeft + small.offsetLeft - cover.offsetLeft - large.offsetLeft;
        const y = compact.offsetTop + small.offsetTop - cover.offsetTop - large.offsetTop;
        large.style.setProperty("--from-x", (artwork ? x : x - large.offsetWidth * scale / 2 + small.querySelector("h1")!.getBoundingClientRect().width / 2) + "px");
        large.style.setProperty("--from-y", y + "px");
        large.style.setProperty("--from-scale", String(scale));
      }
      if (!cover.dataset.aligned) {
        cover.dataset.aligned = "true";
        // Commit the starting geometry before enabling reversible transitions.
        void cover.offsetWidth;
        cover.dataset.motion = "true";
      }
    }
    const observer = new ResizeObserver(align);
    observer.observe(cover);
    observer.observe(compact);
    observer.observe(cover.firstElementChild!);
    return () => observer.disconnect();
  }, [open, track.title, track.artist]);
  const measured = useRef(false);
  useLayoutEffect(() => {
    if (!open) return;
    const element = group.current!;
    const observer = new ResizeObserver(() => {
      fitLyrics(element);
      measured.current = true;
    });
    observer.observe(element);
    return () => {
      measured.current = false;
      observer.disconnect();
    };
  }, [open]);

  useLayoutEffect(() => {
    if (open && measured.current) fitLyrics(group.current!);
  }, [open, index, lines, track.title, track.artist]);

  const active = lines[index]?.text;
  const upcoming = lines[index + 1]?.text;
  return (
    <>
      <TrackHeader track={track} hidden={cue.ended} />
      <TrackHeader track={track} cover hidden={!cue.ended} />
      <div ref={group} className="kinetic-lyrics" aria-label="Lyrics" aria-hidden={cue.ended} data-transition={reveal}>
        {reveal && (
          <p key={index - 1} data-position="previous" aria-hidden="true">
            {lines[index - 1]?.text || track.title}
          </p>
        )}
        <p key={index} data-position="active">{active || track.title}</p>
        {(upcoming || !active) && (
          <p key={index + 1} data-position="upcoming">{upcoming || track.artist}</p>
        )}
      </div>
    </>
  );
}

export function KineticView({
  track, lyrics, loading, open, reduced, onClose, controls,
}: {
  track: DisplayTrack;
  lyrics: ReadyLyricsDocument | null;
  loading: boolean;
  open: boolean;
  reduced: boolean;
  onClose: () => void;
  controls: ReactNode;
}) {
  const playing = usePlayerStore((state) => Boolean(isPlaying(state)));
  const palette = useArtworkPalette(track.artworkUrl);
  const [primary, secondary, dominant] = palette.colors;
  const text = useMemo(() => {
    const lines = lyrics?.kind === "synced" ? lyrics.parsed.lines.map((line) => line.text) : undefined;
    return lines?.filter((line) => line.trim()) ?? [];
  }, [lyrics]);
  const synced = lyrics?.kind === "synced" && text.length ? lyrics : null;
  const phrases = useMemo(() => {
    const fallback = [track.title, track.artist].filter((line) => line.trim());
    const source = text.length ? text : fallback.length ? fallback : ["290 FM"];
    return Array.from({ length: ROWS }, (_, index) =>
      source[Math.floor(index * Math.max(1, source.length / ROWS)) % source.length].trim().toUpperCase(),
    );
  }, [text, track.title, track.artist]);
  return (
    <main className="kinetic" style={{ "--kinetic-primary": primary, "--kinetic-secondary": secondary, "--kinetic-shade": dominant } as CSSProperties}>
      <Marquee phrases={phrases} running={open && playing && !reduced} />
      <div className="kinetic-fields" aria-hidden="true" />
      <section className="kinetic-card" aria-label="Now playing" aria-busy={loading}>
        {synced ? (
          <SyncedCardLyrics key={track.id} document={synced} track={track} open={open} />
        ) : (
          <TrackHeader key={track.id} track={track} cover={!loading} />
        )}
        <button className="kinetic-close" type="button" aria-label="Back to library" title="Back to library" onClick={onClose}>
          <ChevronDown size={19} />
        </button>
        <footer className="kinetic-footer">
          <SeekBar className="deck-seek" />
          {controls}
          <Volume />
        </footer>
      </section>
    </main>
  );
}
