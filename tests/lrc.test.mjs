import test from "node:test";
import assert from "node:assert/strict";
import {
  findActiveLineIndex,
  findActiveWordIndex,
  getWordProgress,
  linePlaybackMs,
  parseLrc,
  toTimelineMs,
} from "../src/lib/lyrics/lrc.ts";

test("parses metadata, multiple timestamps, offset and empty lines", () => {
  const parsed = parseLrc(
    [
      "[ar:Test Artist]",
      "[ti:Test Title]",
      "[offset:500]",
      "[00:01.00][00:10.50]Repeated line",
      "[00:05.25]Second line",
      "[00:12.00]",
      "",
    ].join("\n"),
  );

  assert.equal(parsed.metadata.ar, "Test Artist");
  assert.equal(parsed.metadata.ti, "Test Title");
  assert.equal(parsed.offsetMs, 500);
  assert.deepEqual(
    parsed.lines.map((line) => [line.startMs, line.text]),
    [
      [1_000, "Repeated line"],
      [5_250, "Second line"],
      [10_500, "Repeated line"],
      [12_000, ""],
    ],
  );
  assert.deepEqual(
    parsed.lines.map((line) => line.endMs),
    [5_250, 10_500, 12_000, null],
  );
  assert.equal(parsed.hasWordTiming, false);
  assert.deepEqual(parsed.warnings, []);
});

test("preserves Mongolian Cyrillic and other Unicode text", () => {
  const text = "Хөх тэнгэрийн одод — шөнө дунд ✨";
  const parsed = parseLrc(`[00:03.20]${text}\r\n[00:06.40]Сайн байна уу?`);
  assert.equal(parsed.lines[0].text, text);
  assert.equal(parsed.lines[1].text, "Сайн байна уу?");
});

test("parses enhanced word-timed LRC only when genuine word tags exist", () => {
  const parsed = parseLrc(
    [
      "[00:10.00]<00:10.00>Hello <00:10.60>world <00:11.20>again",
      "[00:13.00]Plain line",
    ].join("\n"),
  );

  assert.equal(parsed.hasWordTiming, true);
  const [first, second] = parsed.lines;
  assert.equal(first.text, "Hello world again");
  assert.deepEqual(
    first.words.map((word) => [word.text, word.startMs, word.endMs]),
    [
      ["Hello ", 10_000, 10_600],
      ["world ", 10_600, 11_200],
      ["again", 11_200, 13_000],
    ],
  );
  assert.equal(second.words, null);
  assert.equal(second.text, "Plain line");
});

test("shifts inline word timestamps when a line has multiple timestamps", () => {
  const parsed = parseLrc(
    "[00:01.00][00:05.00]<00:01.00>One <00:01.50>two\n[00:08.00]Next",
  );
  assert.equal(parsed.lines.length, 3);
  assert.deepEqual(
    parsed.lines[1].words.map((word) => word.startMs),
    [5_000, 5_500],
  );
  assert.equal(parsed.lines[1].words[0].endMs, 5_500);
  assert.equal(parsed.lines[1].words[1].endMs, 8_000);
});

test("ignores untimed lines and reports malformed timestamps or offsets", () => {
  const parsed = parseLrc(
    [
      "not a timed line",
      "[00:61.00]Bad seconds",
      "[offset:abc]",
      "[00:02.00]Valid",
    ].join("\n"),
  );
  assert.equal(parsed.lines.length, 1);
  assert.equal(parsed.lines[0].text, "Valid");
  assert.ok(parsed.warnings.some((warning) => warning.includes("Invalid offset")));
  assert.ok(parsed.warnings.some((warning) => warning.includes("Invalid timestamp")));
});

test("binary search finds active line across instrumental gaps", () => {
  const parsed = parseLrc(
    [
      "[00:00.50]First",
      "[00:04.00]Second",
      "[00:08.00]",
      "[00:12.00]After gap",
    ].join("\n"),
  );
  const lines = parsed.lines;

  assert.equal(findActiveLineIndex(lines, 0), -1);
  assert.equal(findActiveLineIndex(lines, 499), -1);
  assert.equal(findActiveLineIndex(lines, 500), 0);
  assert.equal(findActiveLineIndex(lines, 3_999), 0);
  assert.equal(findActiveLineIndex(lines, 4_000), 1);
  assert.equal(findActiveLineIndex(lines, 9_500), 2);
  assert.equal(findActiveLineIndex(lines, 12_000), 3);
  assert.equal(findActiveLineIndex(lines, 99_000), 3);
});

test("offset conversion and line seek targets honor tag and user offsets", () => {
  const parsed = parseLrc("[offset:250]\n[00:10.00]Line");
  const line = parsed.lines[0];

  assert.equal(toTimelineMs(10_500, parsed.offsetMs, 300), 9_950);
  assert.equal(linePlaybackMs(line, parsed.offsetMs, 300), 10_550);
  assert.equal(linePlaybackMs(line, -5_000, -6_000), 0);
});

test("word search and progress use genuine word timing", () => {
  const parsed = parseLrc("[00:01.00]<00:01.00>One <00:02.00>two <00:03.00>three");
  const line = parsed.lines[0];
  const words = line.words;

  assert.equal(findActiveWordIndex(words, 500), -1);
  assert.equal(findActiveWordIndex(words, 1_000), 0);
  assert.equal(findActiveWordIndex(words, 2_500), 1);
  assert.equal(findActiveWordIndex(words, 9_000), 2);

  assert.equal(getWordProgress(words[0], 999), 0);
  assert.equal(getWordProgress(words[0], 1_500), 0.5);
  assert.equal(getWordProgress(words[0], 2_000), 1);
  assert.equal(getWordProgress(words[2], 3_500, line.endMs), 1);
  assert.equal(getWordProgress(words[2], 9_900, 4_000), 1);
});
