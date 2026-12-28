"use client";

import { useMemo, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { LocateFixed } from "lucide-react";
import { formatTime } from "@/lib/format";
import {
  findActiveLineIndex,
  findActiveWordIndex,
  getWordProgress,
  linePlaybackMs,
  toTimelineMs,
  type LrcLine,
  type LyricsTextDocument,
} from "@/lib/lyrics/lrc";
import { usePersonal } from "@/lib/personal";
import { LyricsClock } from "@/lib/lyrics/sync";
import { usePlayerStore } from "@/lib/player/store";

export type ReadyLyricsDocument = Extract<LyricsTextDocument, { kind: "synced" | "plain" }>;

function SyncedLyrics({
  document,
  active,
  trackKey,
  title,
}: {
  document: Extract<LyricsTextDocument, { kind: "synced" }>;
  active: boolean;
  trackKey: string;
  title: string;
}) {
  const parsed = document.parsed;
  const lines = useMemo(() => {
    const first = parsed.lines[0];
    return first?.startMs >= 3000
      ? [{ startMs: 0, endMs: first.startMs, text: "", words: null }, ...parsed.lines]
      : parsed.lines;
  }, [parsed]);
  const [isFollowing, setIsFollowing] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const lineElsRef = useRef<Array<HTMLButtonElement | null>>([]);
  const controls = useRef({ stop: () => {}, resume: () => {} });
  const reduced = usePersonal((s) => s.reduced);
  const seek = usePlayerStore((s) => s.seek);
  const playing = usePlayerStore((s) => active && s.isPlaying && !s.isBuffering);

  useLayoutEffect(() => {
    const viewport = scrollRef.current;
    if (!active || !viewport || !lines.length) return;
    const column = viewport.firstElementChild as HTMLElement;
    const elements = lineElsRef.current;
    const clock = new LyricsClock();
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let timer = 0;
    let frame = 0,
      index = -2,
      version = -1;
    let following = true,
      snap = true;
    let spans: HTMLElement[] = [];
    let lastWord = -2;
    let animation: Animation | undefined;
    // Keep the native scroll target and its inverse transform in the same coordinate space.
    function visualPosition() {
      const offset = animation
        ? new DOMMatrixReadOnly(getComputedStyle(column).transform).m42
        : 0;
      return viewport!.scrollTop - offset;
    }
    function cancelAnimation() {
      animation?.cancel();
      animation = undefined;
    }
    function center(instant: boolean) {
      const line = elements[Math.max(0, index)];
      const centerY = line ? line.offsetTop + line.offsetHeight / 2 - viewport!.clientHeight * 0.47 : 0;
      const from = instant ? 0 : visualPosition();
      cancelAnimation();
      viewport!.scrollTop = Math.round(Math.max(0, centerY));
      if (instant) return;
      // The browser clamps the target near the end of the scroll range.
      const target = viewport!.scrollTop;
      if (!reduced && !motion.matches && Math.abs(target - from) > 0.5) {
        animation = column.animate(
          [
            { transform: "translate3d(0," + (target - from) + "px,0)" },
            { transform: "translate3d(0,0,0)" },
          ],
          { duration: 550, easing: "cubic-bezier(.22,.69,.24,1)" },
        );
      }
    }
    controls.current = {
      stop() {
        if (!following) return;
        const position = visualPosition();
        cancelAnimation();
        viewport!.scrollTop = position;
        following = false;
        setIsFollowing(false);
      },
      resume() {
        following = true;
        setIsFollowing(true);
        center(false);
      },
    };
    function schedule() {
      clearTimeout(timer);
      if (!frame && !window.document.hidden) frame = requestAnimationFrame(tick);
    }
    function tick(now: number) {
      frame = 0;
      const time = toTimelineMs(clock.getPosition(now), parsed.offsetMs, 0);
      const next = findActiveLineIndex(lines, time);
      if (index !== next || snap) {
        const previous = index;
        index = next;
        if (following) center(snap);
        snap = false;
        // Only the old and new neighborhoods change. Distant lines stay untouched.
        for (const base of [previous, index]) {
          if (base < 0) continue;
          for (let i = Math.max(0, base - 3); i <= base + 3; i++) {
            const el = elements[i];
            if (!el) continue;
            if (i === index) el.dataset.active = "true";
            else delete el.dataset.active;
            el.dataset.distance = String(index < 0 ? 4 : Math.min(4, Math.abs(i - index)));
          }
        }
        spans = Array.from(elements[index]?.querySelectorAll<HTMLElement>("[data-word]") ?? []);
        lastWord = -2;
      }
      const line = lines[index];
      if (line?.words) {
        const word = findActiveWordIndex(line.words, time);
        if (lastWord !== word) {
          spans.forEach((el, i) => el.style.setProperty("--wp", i < word ? "1" : "0"));
          lastWord = word;
        }
        if (word >= 0)
          spans[word]?.style.setProperty(
            "--wp",
            getWordProgress(line.words[word], time, line.endMs).toFixed(3),
          );
      }
      if (!clock.isPlaying() || window.document.hidden) return;
      if (line?.words?.length) {
        schedule();
      } else {
        const nextStart = lines[index + 1]?.startMs;
        if (nextStart !== undefined) {
          timer = window.setTimeout(schedule, Math.max(1, Math.ceil(nextStart - time) - 12));
        }
      }
    }
    const sync = () => {
      const s = usePlayerStore.getState();
      const force = version !== s.timelineVersion;
      version = s.timelineVersion;
      if (force) {
        snap = true;
        following = true;
        setIsFollowing(true);
      }
      clock.sync({
        positionMs: s.positionMs,
        nowMs: performance.now(),
        isPlaying: s.isPlaying && !s.isLoading && !s.error,
        isBuffering: s.isBuffering,
        trackKey,
        force,
      });
      schedule();
    };
    const unsubscribe = usePlayerStore.subscribe((s, p) => {
      if (
        s.positionMs !== p.positionMs ||
        s.timelineVersion !== p.timelineVersion ||
        s.isPlaying !== p.isPlaying ||
        s.isBuffering !== p.isBuffering ||
        s.isLoading !== p.isLoading ||
        s.error !== p.error
      )
        sync();
    });
    const observer = new ResizeObserver(() => {
      snap = true;
      schedule();
    });
    observer.observe(viewport);
    observer.observe(column);
    window.document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      unsubscribe();
      observer.disconnect();
      window.document.removeEventListener("visibilitychange", sync);
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      animation?.cancel();
      elements[index]?.removeAttribute("data-active");
      for (let i = index - 3; i <= index + 3; i++) {
        const el = elements[i];
        if (el) el.dataset.distance = "4";
      }
    };
  }, [active, lines, parsed.offsetMs, trackKey, reduced]);

  function stopFollowing() {
    controls.current.stop();
  }
  function resumeFollowing() {
    controls.current.resume();
  }
  function handleLineClick(line: LrcLine) {
    seek(linePlaybackMs(line, parsed.offsetMs, 0));
  }
  function handleScrollKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (["PageUp", "PageDown", "Home", "End", "Tab"].includes(event.key)) stopFollowing();
  }

  return (
    <section
      aria-label={`Lyrics for ${title}`}
      className="relative flex h-full min-h-0 min-w-0 flex-col"
    >
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          tabIndex={0}
          onWheel={stopFollowing}
          onTouchMove={stopFollowing}
          onFocus={(event) => {
            if (event.target.matches("button:focus-visible")) stopFollowing();
          }}
          onKeyDown={handleScrollKeyDown}
          className="lyrics-scroll immersive-lyrics-scroll h-full overflow-x-hidden overflow-y-auto outline-none"
          style={{
            maskImage:
              "linear-gradient(to bottom, transparent 0%, black 13%, black 84%, transparent 100%)",
            WebkitMaskImage:
              "linear-gradient(to bottom, transparent 0%, black 13%, black 84%, transparent 100%)",
          }}
        >
          <div
            className="lyrics-lines relative flex flex-col items-start px-1"
            data-playing={playing}
          >
            {lines.map((line, index) => {
              const atMs = linePlaybackMs(line, parsed.offsetMs, 0);
              return (
                <button
                  key={`${line.startMs}-${index}`}
                  ref={(element) => {
                    lineElsRef.current[index] = element;
                  }}
                  type="button"
                  data-distance="4"
                  onClick={() => handleLineClick(line)}
                  title={`Seek to ${formatTime(atMs)}`}
                  aria-label={`${line.text || "Instrumental passage"} — seek to ${formatTime(atMs)}`}
                  className="lyric-line block w-full cursor-pointer whitespace-pre-wrap text-left outline-none"
                >
                  {line.text.length === 0 ? (
                    <span className="lyric-instrumental" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                  ) : line.words ? (
                    line.words.map((word, wordIndex) => (
                      <span key={wordIndex} data-word className="lyric-word">
                        {word.text}
                      </span>
                    ))
                  ) : (
                    line.text
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {!isFollowing ? (
          <button
            type="button"
            onClick={resumeFollowing}
            className="absolute bottom-4 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/15 bg-zinc-900/88 px-4 py-2 text-[12px] font-medium text-white/90 shadow-xl backdrop-blur-md transition-colors hover:border-white/30 hover:bg-zinc-800 outline-none focus-visible:ring-2 focus-visible:ring-white/30"
          >
            <LocateFixed size={14} aria-hidden="true" />
            Return to current line
          </button>
        ) : null}
      </div>
    </section>
  );
}

function PlainLyrics({ lines, title }: { lines: string[]; title: string }) {
  return (
    <section
      aria-label={`Lyrics for ${title}`}
      className="relative flex h-full min-h-0 min-w-0 flex-col"
    >
      <div
        className="lyrics-scroll h-full overflow-x-hidden overflow-y-auto px-1"
        style={{
          maskImage:
            "linear-gradient(to bottom, transparent 0%, black 8%, black 90%, transparent 100%)",
          WebkitMaskImage:
            "linear-gradient(to bottom, transparent 0%, black 8%, black 90%, transparent 100%)",
        }}
      >
        <div className="flex flex-col gap-4 py-10">
          {lines.map((line, index) => (
            <p
              key={index}
              className="text-[clamp(1.35rem,1.85vw,2.2rem)] font-bold leading-[1.32] tracking-[-0.02em] text-white/82"
            >
              {line}
            </p>
          ))}
        </div>
      </div>
    </section>
  );
}

export function ImmersiveLyrics({
  document,
  active,
  trackKey,
  title,
}: {
  document: ReadyLyricsDocument;
  active: boolean;
  trackKey: string;
  title: string;
}) {
  const syncedDocument = useMemo(() => (document.kind === "synced" ? document : null), [document]);

  if (syncedDocument) {
    return (
      <SyncedLyrics document={syncedDocument} active={active} trackKey={trackKey} title={title} />
    );
  }

  if (document.kind === "plain") {
    return <PlainLyrics lines={document.lines} title={title} />;
  }

  return null;
}
