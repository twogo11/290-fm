import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mergeTrackMetadata } from "../src/lib/metadata-parse.ts";

const ANIMATED_ARTWORK_URL =
  "https://res.cloudinary.com/do7jyitxi/video/upload/v1798415706/terbum_artwork_square_1_nt6wyc.mp4";
const TERBUM_TRACK_IDS = ["shadow-feat-290", "get-now-feat-290"];

function readRepoFile(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

const tracks = JSON.parse(readRepoFile("data/tracks.json"));

test("only the two matched TERBUM tracks configure animated artwork", () => {
  assert.equal(tracks.length, 148);
  const animated = tracks.filter((track) => track.animatedArtworkUrl);
  assert.deepEqual(
    animated.map((track) => track.id).sort(),
    [...TERBUM_TRACK_IDS].sort(),
  );
  for (const id of TERBUM_TRACK_IDS) {
    const track = tracks.find((entry) => entry.id === id);
    assert.ok(track, `missing track ${id}`);
    assert.equal(track.animatedArtworkUrl, ANIMATED_ARTWORK_URL);
  }
  assert.ok(tracks.some((track) => track.id === "bad-b-feat-290"));
  assert.equal(new Set(tracks.map((track) => track.id)).size, tracks.length);
  assert.equal(
    new Set(tracks.map((track) => track.soundcloudUrl)).size,
    tracks.length,
  );
});

test("catalog animated artwork flows through display metadata", () => {
  const display = mergeTrackMetadata({
    id: "shadow-feat-290",
    soundcloudUrl: "https://soundcloud.com/fruitybaachka/shadow-feat-290",
    lyricsUrl: null,
    animatedArtworkUrl: ANIMATED_ARTWORK_URL,
  });
  assert.equal(display.animatedArtworkUrl, ANIMATED_ARTWORK_URL);

  const plain = mergeTrackMetadata({
    id: "plain-track",
    soundcloudUrl: "https://soundcloud.com/example/plain-track",
    lyricsUrl: null,
  });
  assert.equal(plain.animatedArtworkUrl, null);

  const blank = mergeTrackMetadata({
    id: "blank-animation",
    soundcloudUrl: "https://soundcloud.com/example/blank-animation",
    lyricsUrl: null,
    animatedArtworkUrl: "   ",
  });
  assert.equal(blank.animatedArtworkUrl, null);
});

test("animated artwork keeps one active muted video layer with static fallback", () => {
  const artwork = readRepoFile("src/components/track-artwork.tsx");
  assert.match(artwork, /<video/);
  assert.match(artwork, /\bmuted\b/);
  assert.match(artwork, /\bloop\b/);
  assert.match(artwork, /\bplaysInline\b/);
  assert.match(artwork, /preload="auto"/);
  assert.match(artwork, /IntersectionObserver/);
  assert.match(artwork, /visibilitychange/);
  assert.match(artwork, /prefers-reduced-motion: reduce/);
  assert.match(artwork, /video\.removeAttribute\("src"\)/);
  assert.match(artwork, /video\.setAttribute\("src", src\)/);
  assert.match(artwork, /video\.getAttribute\("src"\) !== src/);
  assert.match(artwork, /video\.load\(\)/);
  assert.match(artwork, /onError=\{handleError\}/);
  assert.match(artwork, /opacity-0/);
  assert.match(artwork, /opacity-100/);
  assert.match(artwork, /transition-opacity/);
});

test("Now Playing and Ambient share the animated cover without duplicating decoders", () => {
  const playerBar = readRepoFile("src/components/player-bar.tsx");
  const immersive = readRepoFile("src/components/immersive-view.tsx");

  assert.match(playerBar, /animatedSrc=\{track\.animatedArtworkUrl\}/);
  assert.match(playerBar, /animatedActive=\{!immersiveOpen && !reduced\}/);
  assert.match(playerBar, /playing=\{playing\}/);
  assert.match(immersive, /animatedSrc=\{track\.animatedArtworkUrl\}/);
  assert.match(
    immersive,
    /animatedActive=\{open && !kinetic && !reduced\}/,
  );
  assert.match(immersive, /playing=\{playing\}/);
  assert.match(
    immersive,
    /key=\{track\.animatedArtworkUrl \?\? track\.artworkUrl \?\? track\.id\}/,
  );

  for (const staticSurface of [
    "src/components/kinetic-view.tsx",
    "src/components/track-table.tsx",
    "src/components/track-grid.tsx",
    "src/components/playlists.tsx",
    "src/components/queue-panel.tsx",
    "src/components/fluid-background.tsx",
  ]) {
    const source = readRepoFile(staticSurface);
    assert.doesNotMatch(
      source,
      /animatedSrc|animatedArtworkUrl/,
      `${staticSurface} must keep using static artwork`,
    );
  }
});
