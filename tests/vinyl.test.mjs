import assert from "node:assert/strict";
import test from "node:test";
import { resolvePlaybackTrackWithAlbum } from "../src/lib/player/playback-artwork.ts";
import { readFileSync } from "node:fs";
import { createVinylMotor, stackCovers } from "../src/lib/vinyl.ts";

test("the stack uses distinct static covers, with the other album on top", () => {
  const read = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
  const albums = read("albums");
  const singles = read("tracks").filter((track) => track.artworkUrl);
  for (const current of albums) {
    const track = { id: current.tracks[0].trackId, artworkUrl: current.artworkUrl };
    const covers = stackCovers(track, albums, singles);
    assert.equal(covers[0], albums.find((album) => album.id !== current.id).artworkUrl);
    assert.ok(!covers.includes(current.artworkUrl));
    assert.equal(new Set(covers).size, 2);
    assert.ok(covers.every((url) => !url.endsWith(".mp4")));
  }
  assert.deepEqual(stackCovers(singles[0], albums, singles), albums.map((a) => a.artworkUrl));
});

test("vinyl textures are optional and scoped to the playing album and track", () => {
  const track = { id: "song", animatedArtworkUrl: "cover.mp4" };
  const album = { id: "a", tracks: [{ trackId: "song" }] };
  const context = { type: "album", albumId: "a" };
  const resolve = (url) =>
    resolvePlaybackTrackWithAlbum(track, context, { ...album, vinylArtworkUrl: url });
  assert.equal(resolve().vinylArtworkUrl, null);
  assert.equal(resolve("   ").vinylArtworkUrl, null);
  const custom = resolve("  /pressing.webp ");
  assert.equal(custom.vinylArtworkUrl, "/pressing.webp");
  assert.equal(custom.animatedArtworkUrl, "cover.mp4");
  const configured = { ...album, vinylArtworkUrl: "/pressing.webp" };
  for (const other of [{ type: "catalog" }, { type: "album", albumId: "b" }]) {
    assert.equal(resolvePlaybackTrackWithAlbum(track, other, configured), track);
  }
  const outside = { id: "outside" };
  assert.equal(resolvePlaybackTrackWithAlbum(outside, context, configured), outside);
});

test("the motor ramps, reverses a ramp without restarting, and coasts to a stop", (t) => {
  let frame, now = 0, animations = 0, paused = false, cancelled = false;
  t.mock.method(performance, "now", () => now);
  globalThis.requestAnimationFrame = (fn) => { frame = fn; return 1; };
  globalThis.cancelAnimationFrame = () => { frame = null; };
  t.after(() => {
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });
  function advance(ms) {
    const callback = frame;
    frame = null;
    callback(now += ms);
  }
  const animation = {
    pause() { paused = true; },
    play() { paused = false; },
    cancel() { cancelled = true; },
    updatePlaybackRate(rate) { this.playbackRate = rate; },
  };
  const motor = createVinylMotor({
    animate(keys, options) {
      animations++;
      assert.equal(options.duration, 1800);
      assert.equal(options.iterations, Infinity);
      assert.equal(keys.at(-1).transform, "rotate(1turn)");
      return animation;
    },
  });
  assert.equal(paused, true);
  motor.run(true);
  advance(325);
  assert.equal(animation.playbackRate, 0.5);
  advance(325);
  assert.equal(animation.playbackRate, 1);
  assert.equal(frame, null);
  motor.run(false);
  advance(450);
  assert.equal(animation.playbackRate, 0.5);
  motor.run(true);
  advance(325);
  assert.equal(animation.playbackRate, 1);
  motor.run(false);
  advance(900);
  assert.equal(paused, true);
  assert.equal(frame, null);
  motor.run(true);
  motor.stop();
  assert.equal(frame, null);
  assert.equal(animations, 1);
  motor.dispose();
  assert.equal(cancelled, true);
});
