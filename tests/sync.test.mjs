import test from "node:test";
import assert from "node:assert/strict";
import {
  DRIFT_SNAP_THRESHOLD_MS,
  LyricsClock,
} from "../src/lib/lyrics/sync.ts";

const base = { isPlaying: true, isBuffering: false, trackKey: "track-a" };

test("interpolates smoothly between authoritative widget samples", () => {
  const clock = new LyricsClock();
  const first = clock.sync({ ...base, positionMs: 1_000, nowMs: 0 });
  assert.equal(first.snapped, true);
  assert.equal(clock.getPosition(0), 1_000);
  assert.equal(clock.getPosition(500), 1_500);
  assert.equal(clock.getPosition(2_000), 3_000);
});

test("corrects small drift smoothly over the correction window", () => {
  const clock = new LyricsClock();
  clock.sync({ ...base, positionMs: 1_000, nowMs: 0 });
  assert.equal(clock.getPosition(500), 1_500);

  const result = clock.sync({ ...base, positionMs: 1_480, nowMs: 500 });
  assert.equal(result.snapped, false);
  assert.equal(result.driftMs, -20);

  // No jump at the sample instant; the pending correction converges over 400ms.
  assert.equal(clock.getPosition(500), 1_500);
  assert.ok(Math.abs(clock.getPosition(700) - 1_690) < 1e-6);
  assert.ok(Math.abs(clock.getPosition(900) - 1_880) < 1e-6);
  assert.ok(Math.abs(clock.getPosition(1_400) - 2_380) < 1e-6);
});

test("snaps immediately on large drift", () => {
  const clock = new LyricsClock();
  clock.sync({ ...base, positionMs: 1_000, nowMs: 0 });
  const result = clock.sync({
    ...base,
    positionMs: 1_000 + 600 + DRIFT_SNAP_THRESHOLD_MS,
    nowMs: 600,
  });
  assert.equal(result.snapped, true);
  assert.ok(result.driftMs >= DRIFT_SNAP_THRESHOLD_MS);
  assert.equal(clock.getPosition(600), 2_000);
  assert.equal(clock.getPosition(1_000), 2_400);
});

test("freezes on pause and resynchronizes immediately on resume", () => {
  const clock = new LyricsClock();
  clock.sync({ ...base, positionMs: 1_000, nowMs: 0 });

  const paused = clock.sync({
    ...base,
    positionMs: 2_100,
    nowMs: 1_000,
    isPlaying: false,
  });
  assert.equal(paused.snapped, true);
  assert.equal(clock.getPosition(1_000), 2_100);
  assert.equal(clock.getPosition(5_000), 2_100);

  const resumed = clock.sync({
    ...base,
    positionMs: 2_100,
    nowMs: 6_000,
  });
  assert.equal(resumed.snapped, true);
  assert.equal(clock.getPosition(6_500), 2_600);
});

test("freezes during buffering and resets on buffering end", () => {
  const clock = new LyricsClock();
  clock.sync({ ...base, positionMs: 1_000, nowMs: 0 });

  clock.sync({
    ...base,
    positionMs: 1_400,
    nowMs: 400,
    isBuffering: true,
  });
  assert.equal(clock.getPosition(2_500), 1_400);

  clock.sync({ ...base, positionMs: 1_400, nowMs: 3_000 });
  assert.equal(clock.getPosition(3_500), 1_900);
});

test("immediate seek resync", () => {
  const clock = new LyricsClock();
  clock.sync({ ...base, positionMs: 1_000, nowMs: 0 });
  clock.seek(45_000, 1_000, true);
  assert.equal(clock.getPosition(1_000), 45_000);
  assert.equal(clock.getPosition(1_500), 45_500);
});

test("track change snaps to the new timeline even while playing", () => {
  const clock = new LyricsClock();
  clock.sync({ ...base, positionMs: 30_000, nowMs: 0 });
  const result = clock.sync({
    ...base,
    trackKey: "track-b",
    positionMs: 0,
    nowMs: 100,
  });
  assert.equal(result.snapped, true);
  assert.equal(clock.getPosition(100), 0);
  assert.equal(clock.getPosition(600), 500);
});
