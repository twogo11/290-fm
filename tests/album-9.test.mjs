import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolvePlaybackTrackWithAlbum } from "../src/lib/player/playback-artwork.ts";

const read = (file) => JSON.parse(readFileSync(new URL("../data/" + file + ".json", import.meta.url), "utf8"));
const albums = read("albums");
const album = albums.find(({ id }) => id === "290-album-9");
const zero = albums.find(({ id }) => id === "290-album-0");
const tracks = read("tracks");
const metadata = read("soundcloud-metadata");

test("Album 9 maps its ordered titles to unique SoundCloud tracks and durations", () => {
  assert.equal(album.title, "9");
  assert.equal(album.artist, "290");
  assert.equal(album.tracks.length, 9);
  for (const key of ["id", "soundcloudUrl"]) {
    assert.equal(new Set(tracks.map((track) => track[key])).size, tracks.length);
  }
  const ids = tracks.map((track) => metadata[track.soundcloudUrl].soundcloudId);
  assert.equal(new Set(ids).size, tracks.length);
  assert.deepEqual(album.tracks.map(({ trackId, title }) => {
    const track = tracks.find(({ id }) => id === trackId);
    const { soundcloudId, durationMs } = metadata[track.soundcloudUrl];
    return [title, soundcloudId, durationMs];
  }), [
    ["Intro", "2338175957", 221750],
    ["Gudamj", "2325320150", 160534],
    ["40K50K220K", "2325411977", 122392],
    ["BEMR", "2290304363", 190542],
    ["ZUNJINTWERK", "2325412463", 155945],
    ["BACHT ONNA YACHT", "2325320156", 135934],
    ["HNDITGHV", "2325318203", 177306],
    ["THOUGHTS/TSETSEG", "1221644167", 172046],
    ["HOVORHON", "2338175699", 166463],
  ]);
  assert.equal(album.tracks[0].trackId, "290-intro");
  assert.equal(album.tracks[7].trackId, "290-ft-bpxc-thoughts");
  assert.equal(tracks.find(({ id }) => id === "290-intro").lyricsUrl,
    "https://res.cloudinary.com/do7jyitxi/raw/upload/v1798311652/12_27_2026_2_53_37_AM_kvez2f.lrc");
});

test("Album 9 shares artwork only inside its own playback context", () => {
  const context = { type: "album", albumId: album.id };
  const original = { title: "Standalone", artist: "Uploader", artworkUrl: "cover.jpg", animatedArtworkUrl: "clip.mp4", album: null };
  for (const { trackId, title } of album.tracks) {
    const track = { ...original, id: trackId };
    const display = resolvePlaybackTrackWithAlbum(track, context, album);
    assert.equal(display.title, title);
    assert.equal(display.artworkUrl, "https://res.cloudinary.com/do7jyitxi/image/upload/v1798427536/ab67616d0000b273eb58ab2359c3c87acba41c40_dhmfkm.jpg");
    assert.equal(display.animatedArtworkUrl, "https://res.cloudinary.com/do7jyitxi/video/upload/v1798462612/290-9-YASHA-Slow_nwzkrx.mp4");
    assert.equal(resolvePlaybackTrackWithAlbum(track, { type: "catalog" }, album), track);
    assert.equal(resolvePlaybackTrackWithAlbum(track, { type: "album", albumId: zero.id }, zero), track);
    assert.deepEqual(track, { ...original, id: trackId });
  }
  const other = { ...original, id: zero.tracks[0].trackId };
  assert.equal(resolvePlaybackTrackWithAlbum(other, context, album), other);
});
