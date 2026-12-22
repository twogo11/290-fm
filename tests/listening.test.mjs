import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ListenCounter, dailyPicks, pulseAge } from "../src/lib/listening.ts";

const ids = JSON.parse(readFileSync(new URL("../data/tracks.json", import.meta.url))).map(
  (t) => t.id,
);
test("mixes only contain catalog songs", () => {
  for (const mix of JSON.parse(readFileSync(new URL("../data/mixes.json", import.meta.url)))) {
    assert.ok(mix.ids.every((id) => ids.includes(id)));
    assert.equal(new Set(mix.ids).size, mix.ids.length);
  }
});
test("daily selections are stable, distinct and include qualified history", () => {
  const history = { [ids[2]]: { plays: 4 } };
  const picks = dailyPicks(ids, "Today", history);
  assert.deepEqual(picks, dailyPicks(ids, "Today", history));
  assert.equal(new Set(picks).size, 8);
  assert.ok(picks.includes(ids[2]));
  assert.notDeepEqual(picks, dailyPicks(ids, "Tomorrow", history));
});
test("a session qualifies once after 30s or half duration and ignores discontinuities", () => {
  const c = new ListenCounter();
  assert.equal(c.sample(90000, 500, 180000), 0);
  assert.equal(c.sample(-30000, 100, 180000), 0);
  assert.equal(c.sample(29999, 29999, 180000), 0);
  assert.equal(c.sample(1, 1, 180000), 1);
  assert.equal(c.sample(30000, 30000, 180000), 0);
  const jitter = new ListenCounter();
  for (let i = 0; i < 300; i++) jitter.sample(125, 80, 180000);
  assert.equal(jitter.qualified, false);
  assert.equal(jitter.total, 24000);
  const short = new ListenCounter();
  assert.equal(short.sample(9999, 9999, 20000), 0);
  assert.equal(short.sample(1, 1, 20000), 1);
});
test("beat maps take precedence and tempo requires an explicit offset", () => {
  assert.equal(pulseAge(500, []), Infinity);
  assert.equal(pulseAge(500, [], 120), Infinity);
  assert.equal(pulseAge(610, [], 120, 100), 10);
  assert.equal(pulseAge(610, [200, 550, 800], 120, 100), 60);
  assert.equal(pulseAge(110, [200, 550, 800]), Infinity);
});
