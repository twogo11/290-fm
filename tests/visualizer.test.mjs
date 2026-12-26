import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { parseLrc, lyricsOutroMs, toTimelineMs } from "../src/lib/lyrics/lrc.ts";

test("outro honors final markers, offsets and backward seeks across instrumental gaps", () => {
  const { lines, offsetMs } = parseLrc("[offset:500]\n[00:01]one\n[00:05]\n[00:20]two\n[00:25]");
  const end = lyricsOutroMs(lines, 40000);
  assert.equal(end, 25000);
  const ended = (position) => toTimelineMs(position, offsetMs, 0) >= end;
  assert.deepEqual([12000, 20500, 25500, 23000].map(ended), [false, false, true, false]);
  const enhanced = parseLrc("[00:02]<00:02>last <00:04>word<00:06>");
  assert.equal(lyricsOutroMs(enhanced.lines, 15000), 6000);
});

test("standard LRC holds the last line and avoids a brief outro at track end", () => {
  const { lines } = parseLrc("[00:01]one\n[00:05]two\n[00:09]three");
  assert.equal(lyricsOutroMs(lines, 30000), 13800);
  assert.equal(lyricsOutroMs(lines, 14000), 14000);
});

// Resolve the app's TypeScript aliases and JSON imports in the Node test runner.
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name.startsWith("@/")) {
      return { shortCircuit: true, url: new URL("../src/" + name.slice(2) + ".ts", import.meta.url).href };
    }
    const result = next(name, context);
    if (name.endsWith(".json")) result.importAttributes = { type: "json" };
    return result;
  },
});
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: { getItem: () => null, setItem() {}, removeItem() {} },
});
const { SoundCloudAdapter } = await import("../src/lib/soundcloud/adapter.ts");
const { usePlayerStore } = await import("../src/lib/player/store.ts");
hooks.deregister();

test("hidden widget completion, rapid skips, pause, repeat and shuffle", async (t) => {
  globalThis.document = { hidden: true, visibilityState: "hidden" };
  const listeners = new Map();
  const loads = [];
  let title;
  let paused = true;
  let position = 0;
  const widget = {
    on(name, callback) {
      listeners.set(name, callback);
      return () => listeners.delete(name);
    },
    load(url, options) {
      loads.push({ url, options });
      position = 0;
    },
    async getDuration() { return 60000; },
    async getCurrentSound() {
      const url = loads.at(-1).url;
      return { title: title ?? url, permalink_url: url, duration: 60000 };
    },
    async getPosition() { return position; },
    async isPaused() { return paused; },
    play() { paused = false; listeners.get("play")(); },
    pause() { paused = true; listeners.get("pause")(); },
    seekTo(ms) { position = ms; },
    setVolume() {},
  };
  t.mock.method(SoundCloudAdapter, "create", async () => widget);
  const state = usePlayerStore.getState;
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const ready = async () => {
    listeners.get("ready")();
    await settle();
    assert.equal(state().isPlaying, true);
  };
  const finish = () => listeners.get("finish")();
  t.after(() => {
    state().clearQueue();
    delete globalThis.document;
    delete globalThis.localStorage;
  });
  await state().attach({});
  state().playAll(["huuheldein-kino", "dursamj", "hodolguur"]);
  await ready();
  assert.ok(state().tracks[0].lyricsUrl);
  finish();
  finish();
  assert.equal(state().currentIndex, 1);
  assert.equal(state().tracks[1].lyricsUrl, null);
  assert.equal(loads.at(-1).options.autoPlay, true);
  title = "Long unbroken title " + "Ө".repeat(250);
  await ready();
  assert.equal(state().tracks[1].title, title);
  title = "Short";
  state().next();
  listeners.get("ready")();
  state().previous();
  listeners.get("ready")();
  title = "hodolguur";
  state().next();
  finish();
  await ready();
  assert.equal(state().currentIndex, 2);
  assert.equal(state().tracks[2].title, "hodolguur");
  assert.equal(state().tracks[1].title.length, 270);
  title = undefined;
  assert.match(state().tracks[2].lyricsUrl, /hodolguur/);
  state().pause();
  finish();
  await settle();
  assert.equal(state().isPlaying, false);
  assert.equal(state().currentIndex, 2);
  state().play();
  await settle();
  usePlayerStore.setState({ repeat: "one" });
  const session = state().playSession;
  finish();
  finish();
  await settle();
  assert.equal(state().playSession, session + 1);
  assert.equal(state().currentIndex, 2);
  usePlayerStore.setState({ repeat: "all" });
  finish();
  await ready();
  assert.equal(state().currentIndex, 0);
  state().toggleShuffle();
  finish();
  await ready();
  assert.notEqual(state().currentIndex, 0);
  const count = loads.length;
  position = 59990;
  widget.pause();
  await settle();
  assert.equal(loads.length, count + 1);
  finish();
  assert.equal(loads.length, count + 1);
});
