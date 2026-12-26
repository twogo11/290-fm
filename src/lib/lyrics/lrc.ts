/**
 * LRC parser + timing helpers.
 * Supports standard LRC, enhanced word-timed LRC (<mm:ss.xx>), metadata tags,
 * multiple timestamps per line, [offset:] tags, timestamped empty lines and
 * arbitrary Unicode text (including Mongolian Cyrillic).
 */

export interface LrcWord {
  text: string;
  startMs: number;
  /** End of the word in raw LRC time, computed from the next word/line. Null for the last word of the last line. */
  endMs: number | null;
}

export interface LrcLine {
  startMs: number;
  endMs: number | null;
  text: string;
  /** Present only when the line has genuine inline word timestamps. */
  words: LrcWord[] | null;
}

export interface ParsedLrc {
  metadata: Record<string, string>;
  /** Value of the [offset:] tag in milliseconds. Positive shifts lyrics later. */
  offsetMs: number;
  lines: LrcLine[];
  hasWordTiming: boolean;
  warnings: string[];
}

const TIME_TAG = /^\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/;
const META_TAG = /^\[([A-Za-z][A-Za-z0-9_-]*):([^\]]*)\]/;
const WORD_TAG = /<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?>/g;

function fractionToMs(fraction: string | undefined): number {
  if (!fraction) return 0;
  return Number(fraction.padEnd(3, "0").slice(0, 3));
}

function timestampToMs(minutes: string, seconds: string, fraction: string | undefined): number | null {
  const mins = Number(minutes);
  const secs = Number(seconds);
  if (!Number.isFinite(mins) || !Number.isFinite(secs) || secs > 59) return null;
  return mins * 60_000 + secs * 1_000 + fractionToMs(fraction);
}

function parseInlineWords(
  text: string,
  lineStartMs: number,
): { words: LrcWord[] | null; plainText: string } {
  WORD_TAG.lastIndex = 0;
  const matches = [...text.matchAll(WORD_TAG)];
  if (matches.length === 0) {
    return { words: null, plainText: text.trim() };
  }

  const words: LrcWord[] = [];
  const prefix = text.slice(0, matches[0].index);
  if (prefix.trim().length > 0) {
    words.push({ text: prefix, startMs: lineStartMs, endMs: null });
  }

  for (let index = 0; index < matches.length; index += 1) {
    const match = matches[index];
    const startMs = timestampToMs(match[1], match[2], match[3]);
    if (startMs === null) continue;
    const chunkStart = (match.index ?? 0) + match[0].length;
    const chunkEnd = index + 1 < matches.length ? (matches[index + 1].index ?? text.length) : text.length;
    const chunk = text.slice(chunkStart, chunkEnd);
    if (!chunk.trim() && index === matches.length - 1 && words.length) {
      const last = words[words.length - 1];
      if (startMs > last.startMs) last.endMs = startMs;
      continue;
    }
    if (chunk.length === 0) continue;
    words.push({ text: chunk, startMs, endMs: null });
  }

  if (words.length === 0) {
    return { words: null, plainText: text.replace(WORD_TAG, "").trim() };
  }

  // Keep concatenated word text faithful to the line text (spaces live in the chunks).
  const plainText = words
    .map((word) => word.text)
    .join("")
    .trim();

  return { words, plainText };
}

/**
 * Parses an LRC document. Raw timestamps are kept in `lines`; `offsetMs` is
 * returned separately so the caller can shift the timeline without rebuilding.
 */
export function parseLrc(source: string): ParsedLrc {
  const metadata: Record<string, string> = {};
  let offsetMs = 0;
  const warnings: string[] = [];
  const orderedLines: Array<{ startMs: number; text: string; words: LrcWord[] | null }> = [];

  const normalized = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");

  for (const rawLine of normalized.split("\n")) {
    let working = rawLine.replace(/^\s+/, "");
    const timestamps: number[] = [];

    while (working.length > 0) {
      const timeMatch = TIME_TAG.exec(working);
      if (timeMatch) {
        const ms = timestampToMs(timeMatch[1], timeMatch[2], timeMatch[3]);
        if (ms === null) {
          warnings.push(`Invalid timestamp: ${timeMatch[0]}`);
        } else {
          timestamps.push(ms);
        }
        working = working.slice(timeMatch[0].length).replace(/^\s+/, "");
        continue;
      }

      const metaMatch = META_TAG.exec(working);
      if (metaMatch) {
        const key = metaMatch[1].toLowerCase();
        const value = metaMatch[2].trim();
        metadata[key] = value;
        if (key === "offset") {
          const parsedOffset = Number.parseInt(value, 10);
          if (Number.isFinite(parsedOffset)) offsetMs = parsedOffset;
          else warnings.push(`Invalid offset value: ${value}`);
        }
        working = working.slice(metaMatch[0].length).replace(/^\s+/, "");
        continue;
      }

      break;
    }

    // Metadata-only or unrecognized non-timed lines are not lyrics.
    if (timestamps.length === 0) continue;

    const rest = working.trim();
    const { words, plainText } = parseInlineWords(rest, timestamps[0]);

    timestamps.forEach((startMs) => {
      const delta = startMs - timestamps[0];
      const shiftedWords =
        words && delta !== 0
          ? words.map((word) => ({ ...word, startMs: word.startMs + delta, endMs: word.endMs === null ? null : word.endMs + delta }))
          : words;
      orderedLines.push({
        startMs,
        text: plainText,
        words: shiftedWords ? shiftedWords.map((word) => ({ ...word })) : null,
      });
    });
  }

  orderedLines.sort((a, b) => a.startMs - b.startMs);

  // Compute each line's end from the next strictly later line.
  const lines: LrcLine[] = orderedLines.map((line) => ({
    startMs: line.startMs,
    endMs: null,
    text: line.text,
    words: line.words,
  }));

  let nextDistinctStart: number | null = null;
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index];
    line.endMs = line.startMs < (nextDistinctStart ?? Infinity) ? nextDistinctStart : null;
    if (nextDistinctStart === null || line.startMs < nextDistinctStart) {
      nextDistinctStart = line.startMs;
    }
  }

  // Resolve word ends against the next word or the line end.
  for (const line of lines) {
    if (!line.words) continue;
    for (let index = 0; index < line.words.length; index += 1) {
      const word = line.words[index];
      const nextWord = line.words[index + 1];
      word.endMs = nextWord ? nextWord.startMs : (word.endMs ?? line.endMs);
      if (word.endMs !== null && word.endMs < word.startMs) {
        word.endMs = word.startMs;
      }
    }
  }

  return {
    metadata,
    offsetMs,
    lines,
    hasWordTiming: lines.some((line) => Boolean(line.words && line.words.length > 0)),
    warnings,
  };
}

export type LyricsTextDocument =
  | { kind: "synced"; parsed: ParsedLrc }
  | { kind: "plain"; lines: string[] }
  | { kind: "empty" };

const TIMED_LINE_PATTERN = /^\s*\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/m;
const META_ONLY_LINE = /^\s*\[[A-Za-z][A-Za-z0-9_-]*:[^\]]*\]\s*$/;

/**
 * Parses a remote lyrics document: enhanced/standard LRC first, then plain
 * text fallback. Malformed LRC (timestamp-looking lines that yield no valid
 * timed lines) becomes an empty document so the UI can use its artwork mode.
 */
export function parseLyricsText(source: string): LyricsTextDocument {
  const normalized = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (normalized.trim().length === 0) return { kind: "empty" };

  const parsed = parseLrc(normalized);
  if (parsed.lines.length > 0) return { kind: "synced", parsed };
  if (TIMED_LINE_PATTERN.test(normalized)) return { kind: "empty" };

  const lines = normalized
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !META_ONLY_LINE.test(line));

  if (lines.length === 0) return { kind: "empty" };
  return { kind: "plain", lines };
}

/** Binary search: last line whose start is <= timelineMs, or -1 before the first line. */
export function findActiveLineIndex(lines: readonly LrcLine[], timelineMs: number): number {
  let low = 0;
  let high = lines.length - 1;
  let result = -1;

  while (low <= high) {
    const mid = (low + high) >>> 1;
    if (lines[mid].startMs <= timelineMs) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return result;
}

/** Binary search for the active word within a line, or -1 before the first word. */
export function findActiveWordIndex(words: readonly LrcWord[], timelineMs: number): number {
  let low = 0;
  let high = words.length - 1;
  let result = -1;

  while (low <= high) {
    const mid = (low + high) >>> 1;
    if (words[mid].startMs <= timelineMs) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return result;
}

/**
 * Convert authoritative playback position to raw LRC timeline time.
 * Positive offsets (tag or user) delay lyrics, so they are subtracted here.
 */
export function toTimelineMs(playbackMs: number, tagOffsetMs: number, userOffsetMs: number): number {
  return playbackMs - tagOffsetMs - userOffsetMs;
}

/** Playback position at which a line becomes active, including offsets. */
export function linePlaybackMs(line: LrcLine, tagOffsetMs: number, userOffsetMs: number): number {
  return Math.max(0, line.startMs + tagOffsetMs + userOffsetMs);
}

/** Progress through a word in [0, 1]. Uses fallbackEndMs when the word has no explicit end. */
export function getWordProgress(
  word: LrcWord,
  timelineMs: number,
  fallbackEndMs?: number | null,
): number {
  const endMs = word.endMs ?? fallbackEndMs ?? null;
  if (timelineMs <= word.startMs) return 0;
  if (endMs === null || endMs <= word.startMs) return 1;
  return Math.min(1, Math.max(0, (timelineMs - word.startMs) / (endMs - word.startMs)));
}

// All values are on the raw LRC timeline, including the supplied track end.
export function lyricsOutroMs(lines: readonly LrcLine[], trackEndMs: number): number {
  let index = lines.length - 1;
  while (index >= 0 && !lines[index].text.trim()) index--;
  if (index < 0) return 0;
  const last = lines[index];
  const word = last.words?.at(-1);
  const explicit = word?.endMs ?? last.endMs;
  if (explicit != null && explicit > last.startMs) return explicit;

  const intervals: number[] = [];
  for (let i = index; i > 0 && intervals.length < 5; i--) {
    const gap = lines[i].startMs - lines[i - 1].startMs;
    if (gap > 0 && gap <= 12000 && lines[i - 1].text.trim()) intervals.push(gap);
  }
  intervals.sort((a, b) => a - b);
  const typical = intervals[Math.floor(intervals.length / 2)] ?? 4500;
  const end = Math.max(last.startMs + Math.max(3500, typical * 1.2), (word?.startMs ?? 0) + 1200);
  // Avoid a brief cover flash just before the queue advances.
  return trackEndMs > last.startMs && trackEndMs - end < 1000 ? trackEndMs : end;
}
