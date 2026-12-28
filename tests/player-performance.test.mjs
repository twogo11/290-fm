import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { playerStorage } from "../src/lib/player/storage.ts";

const hooks = registerHooks({
  resolve(name, context, next) {
    if (name.startsWith("@/")) {
      return { shortCircuit: true, url: new URL("../src/" + name.slice(2) + ".ts", import.meta.url).href };
    }
    if (context.parentURL?.endsWith("/personal.ts") && name.startsWith("./")) {
      return next(name + ".ts", context);
    }
    const result = next(name, context);
    if (name.endsWith(".json")) result.importAttributes = { type: "json" };
    return result;
  },
});
const writes = [];
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: () => null,
    setItem(key, value) { if (key === "290fm-player-v2") writes.push(JSON.parse(value).state); },
    removeItem() {},
  },
});
globalThis.window = { localStorage };
const { SoundCloudAdapter } = await import("../src/lib/soundcloud/adapter.ts");
const { usePlayerStore, flushPlayer } = await import("../src/lib/player/store.ts");
const { usePersonal } = await import("../src/lib/personal.ts");
hooks.deregister();

test("progress checkpoints deduplicate before JSON, flush on pause and tolerate storage errors", (t) => {
  let now = 0, playing = true, serializations = 0;
  t.mock.method(Date, "now", () => now);
  const { storage, flush } = playerStorage(() => playing);
  const queue = { toJSON() { serializations++; return ["track"]; } };
  const save = (lastPositionMs, volume = 42) =>
    storage.setItem("player", { state: { queue, lastPositionMs, volume } });
  storage.getItem("player");
  for (; now < 12000; now += 100) save(now);
  assert.equal(serializations, 3);
  flush();
  flush();
  save(11900);
  assert.equal(serializations, 4);
  save(12000, 20);
  playing = false;
  save(12100, 20);
  assert.equal(serializations, 6);
  const write = t.mock.method(localStorage, "setItem", () => { throw Error("quota"); });
  save(12500);
  write.mock.restore();
  flush();
  assert.equal(serializations, 8);
  t.mock.method(localStorage, "getItem", () => { throw Error("denied"); });
  assert.equal(storage.getItem("player"), null);
  save(12600);
  assert.equal(serializations, 8);
});

test("one widget survives mode changes, lost callbacks, seek, pause and late track samples", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 10000 });
  const events = new Map(), requests = [];
  let loads = 0, rejectNext = false, paused = false;
  const adapter = new SoundCloudAdapter({
    bind(name, callback) { events.set(name, callback); },
    unbind(name) { events.delete(name); },
    load() { loads++; },
    getCurrentSound(done) { done({ title: "Test", duration: 60000 }); },
    getDuration(done) { done(60000); },
    isPaused(done) { done(paused); },
    getPosition(done) {
      if (rejectNext) { rejectNext = false; throw Error("temporary widget failure"); }
      requests.push(done);
    },
    play() { paused = false; events.get("play")(); },
    pause() { paused = true; events.get("pause")(); },
    setVolume() {},
    seekTo() {},
  });
  const create = t.mock.method(SoundCloudAdapter, "create", async () => adapter);
  const state = usePlayerStore.getState;
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const tick = async (ms) => { t.mock.timers.tick(ms); await settle(); };
  t.after(() => state().clearQueue());
  const saved = {
    tracks: ["hodolguur"], currentIndex: 0, favorites: ["dursamj"], volume: 35, lastVolume: 35,
    shuffle: true, repeat: "all", lastPositionMs: 3210,
    playbackContext: { type: "album", albumId: "290-album-0" },
  };
  t.mock.method(localStorage, "getItem", (key) =>
    key === "290fm-player-v2" ? JSON.stringify({ state: saved, version: 0 }) : null);
  await state().attach({});
  assert.deepEqual(state().favorites, saved.favorites);
  assert.equal(state().tracks[0].id, "hodolguur");
  assert.equal(state().lastPositionMs, 3210);
  assert.equal(state().volume, 35);
  assert.equal(state().shuffle, true);
  assert.equal(state().repeat, "all");
  assert.deepEqual(state().playbackContext, saved.playbackContext);
  state().cycleRepeat();
  state().cycleRepeat();
  loads = 0;
  state().playAll(["hodolguur", "dursamj"]);
  events.get("ready")();
  await settle();
  for (const mode of ["Vinyl", "KINETIC", "Ambient"]) {
    usePersonal.getState().configure({ mode });
    assert.equal(state().isPlaying, true);
    assert.equal(loads, 1);
    assert.equal(create.mock.callCount(), 1);
  }
  writes.length = 0;
  await tick(500);
  await tick(750);
  assert.equal(requests.length, 1);
  await tick(750);
  rejectNext = true;
  await tick(250);
  await tick(250);
  assert.equal(requests.length, 2);
  requests[1](2200);
  requests[0](90);
  await settle();
  assert.equal(state().positionMs, 2200);
  assert.equal(writes.length, 0);
  flushPlayer();
  assert.equal(writes.at(-1).lastPositionMs, 2200);
  await tick(250);
  state().seek(9000);
  await tick(500);
  requests.at(-1)(3000);
  await settle();
  assert.equal(state().positionMs, 9000);
  await tick(250);
  state().pause();
  requests.at(-1)(3500);
  await settle();
  assert.equal(state().positionMs, 9000);
  assert.equal(writes.at(-1).lastPositionMs, 9000);
  state().play();
  await settle();
  await tick(250);
  state().next();
  events.get("ready")();
  await settle();
  requests.at(-1)(40000);
  await settle();
  assert.equal(state().positionMs, 0);
  assert.equal(writes.at(-1).currentIndex, 1);
  assert.equal(writes.at(-1).lastPositionMs, 0);
  await tick(500);
  requests.at(-1)(1000);
  await settle();
  await tick(1750);
  requests.at(-1)(1000);
  await settle();
  assert.equal(state().isBuffering, true);
  await tick(250);
  requests.at(-1)(59990);
  await settle();
  paused = true;
  await tick(250);
  requests.at(-1)(59990);
  await settle();
  assert.equal(state().isPlaying, false);
  assert.equal(state().positionMs, 0);
});
