"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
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
import { LyricsClock } from "@/lib/lyrics/sync";
import { usePlayerStore } from "@/lib/player/store";

export type ReadyLyricsDocument = Extract<
  LyricsTextDocument,
  { kind: "synced" | "plain" }
>;

interface ScrollAnimation {
  from: number;
  to: number;
  start: number;
  duration: number;
}

const EMPTY_LINES: LrcLine[] = [];
const SCROLL_ANCHOR_RATIO = 0.4;
const SCROLL_DURATION_MS = 620;

function computeScrollTarget(viewport: HTMLElement, line: HTMLElement): number {
  const viewportRect = viewport.getBoundingClientRect();
  const lineRect = line.getBoundingClientRect();
  const centerInContent =
    lineRect.top - viewportRect.top + viewport.scrollTop + lineRect.height / 2;
  const target = centerInContent - viewport.clientHeight * SCROLL_ANCHOR_RATIO;
  const maxScroll = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
  return Math.min(maxScroll, Math.max(0, target));
}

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
  const lines = parsed.lines.length > 0 ? parsed.lines : EMPTY_LINES;
  const [isFollowing, setIsFollowing] = useState(true);

  const scrollRef = useRef<HTMLDivElement>(null);
  const lineElsRef = useRef<Array<HTMLButtonElement | null>>([]);
  const activeWordElsRef = useRef<HTMLElement[]>([]);
  const wordProgressCacheRef = useRef<number[]>([]);
  const activeWordsLineRef = useRef(-1);
  const clockRef = useRef<LyricsClock>(new LyricsClock());

  const linesRef = useRef<LrcLine[]>(EMPTY_LINES);
  const followRef = useRef(true);
  const activeLineRef = useRef(-2);
  const classesDirtyRef = useRef(true);
  const needsRecenterRef = useRef(true);
  const scrollAnimRef = useRef<ScrollAnimation | null>(null);

  const seek = usePlayerStore((state) => state.seek);

  // Feed widget position updates into the interpolation clock only while the
  // immersive screen is open. Direct subscription avoids re-rendering lyrics.
  useEffect(() => {
    if (!active) return;
    const clock = clockRef.current;

    let lastKey = "";
    let lastTimelineVersion = Number.NaN;
    let lastTrackKey: string | null = null;

    const apply = () => {
      const state = usePlayerStore.getState();
      const playing = state.isPlaying && !state.isLoading && !state.error;
      const key = `${state.timelineVersion}|${state.positionMs}|${playing}|${state.isBuffering}|${trackKey}`;
      if (key === lastKey) return;
      lastKey = key;

      const timelineChanged =
        state.timelineVersion !== lastTimelineVersion || trackKey !== lastTrackKey;
      lastTimelineVersion = state.timelineVersion;
      lastTrackKey = trackKey;

      clock.sync({
        positionMs: state.positionMs,
        nowMs: performance.now(),
        isPlaying: playing,
        isBuffering: state.isBuffering,
        trackKey,
        force: timelineChanged,
      });
    };

    apply();
    return usePlayerStore.subscribe(apply);
  }, [active, trackKey]);

  // Single animation loop for line timing, word fill and auto-scroll. Mutates
  // refs/DOM directly and never re-renders React.
  useEffect(() => {
    if (!active || lines.length === 0) return;
    let rafId = 0;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    linesRef.current = lines;
    activeLineRef.current = -2;
    activeWordsLineRef.current = -1;
    activeWordElsRef.current = [];
    wordProgressCacheRef.current = [];
    classesDirtyRef.current = true;
    needsRecenterRef.current = true;
    scrollAnimRef.current = null;

    const tick = (now: number) => {
      const clock = clockRef.current;
      const linesNow = linesRef.current;
      const timelineMs = toTimelineMs(clock.getPosition(now), parsed.offsetMs, 0);
      const activeIndex = findActiveLineIndex(linesNow, timelineMs);

      if (classesDirtyRef.current || activeIndex !== activeLineRef.current) {
        classesDirtyRef.current = false;
        activeLineRef.current = activeIndex;
        const elements = lineElsRef.current;
        for (let index = 0; index < linesNow.length; index += 1) {
          const element = elements[index];
          if (!element) continue;
          const distance = activeIndex >= 0 ? Math.min(4, Math.abs(index - activeIndex)) : 4;
          if (index === activeIndex) {
            element.dataset.active = "true";
            delete element.dataset.distance;
          } else {
            if (element.dataset.active) delete element.dataset.active;
            element.dataset.distance = String(distance);
          }
        }
        activeWordsLineRef.current = -1;
        activeWordElsRef.current = [];
        wordProgressCacheRef.current = [];
        needsRecenterRef.current = true;
        scrollAnimRef.current = null;
      }

      const activeLine = activeIndex >= 0 ? linesNow[activeIndex] : null;
      if (activeLine?.words && activeLine.words.length > 0) {
        if (activeWordsLineRef.current !== activeIndex) {
          activeWordsLineRef.current = activeIndex;
          const lineElement = lineElsRef.current[activeIndex];
          activeWordElsRef.current = lineElement
            ? Array.from(lineElement.querySelectorAll<HTMLElement>("[data-word]"))
            : [];
          wordProgressCacheRef.current = activeWordElsRef.current.map(() => -1);
        }

        const words = activeLine.words;
        const spans = activeWordElsRef.current;
        const cache = wordProgressCacheRef.current;
        const activeWordIndex = findActiveWordIndex(words, timelineMs);
        for (let index = 0; index < words.length; index += 1) {
          const progress =
            index < activeWordIndex
              ? 1
              : index > activeWordIndex
                ? 0
                : getWordProgress(words[index], timelineMs, activeLine.endMs);
          const previous = cache[index] ?? -1;
          if (
            (progress === 0 && previous === 0) ||
            (progress === 1 && previous === 1) ||
            Math.abs(progress - previous) < 0.003
          ) {
            continue;
          }
          cache[index] = progress;
          spans[index]?.style.setProperty("--wp", progress.toFixed(3));
        }
      } else {
        activeWordsLineRef.current = -1;
        activeWordElsRef.current = [];
        wordProgressCacheRef.current = [];
      }

      const viewport = scrollRef.current;
      if (viewport) {
        if (needsRecenterRef.current && followRef.current) {
          needsRecenterRef.current = false;
          const lineElement = activeIndex >= 0 ? lineElsRef.current[activeIndex] : null;
          const target = lineElement ? computeScrollTarget(viewport, lineElement) : 0;
          const from = viewport.scrollTop;
          if (reduceMotion || Math.abs(target - from) < 2) {
            viewport.scrollTop = target;
            scrollAnimRef.current = null;
          } else {
            scrollAnimRef.current = {
              from,
              to: target,
              start: now,
              duration: SCROLL_DURATION_MS,
            };
          }
        }

        const animation = scrollAnimRef.current;
        if (animation) {
          if (!followRef.current) {
            scrollAnimRef.current = null;
          } else {
            const progress = Math.min(
              1,
              Math.max(0, (now - animation.start) / animation.duration),
            );
            const eased =
              progress < 0.5
                ? 4 * progress * progress * progress
                : 1 - Math.pow(-2 * progress + 2, 3) / 2;
            viewport.scrollTop = animation.from + (animation.to - animation.from) * eased;
            if (progress >= 1) scrollAnimRef.current = null;
          }
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [active, lines, parsed.offsetMs]);

  useEffect(() => {
    const handleResize = () => {
      needsRecenterRef.current = true;
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  function stopFollowing() {
    scrollAnimRef.current = null;
    if (followRef.current) {
      followRef.current = false;
      setIsFollowing(false);
    }
  }

  function resumeFollowing() {
    followRef.current = true;
    setIsFollowing(true);
    scrollAnimRef.current = null;
    needsRecenterRef.current = true;
  }

  function handleLineClick(line: LrcLine) {
    resumeFollowing();
    seek(linePlaybackMs(line, parsed.offsetMs, 0));
  }

  function handleScrollKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (
      ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(
        event.key,
      )
    ) {
      stopFollowing();
    }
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
            className="lyrics-lines relative flex flex-col items-start gap-3.5 px-1"
            style={{ paddingTop: "30vh", paddingBottom: "42vh" }}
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
                      • • •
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
  const syncedDocument = useMemo(
    () => (document.kind === "synced" ? document : null),
    [document],
  );

  if (syncedDocument) {
    return (
      <SyncedLyrics
        document={syncedDocument}
        active={active}
        trackKey={trackKey}
        title={title}
      />
    );
  }

  if (document.kind === "plain") {
    return <PlainLyrics lines={document.lines} title={title} />;
  }

  return null;
}
