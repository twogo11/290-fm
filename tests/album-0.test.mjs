import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolvePlaybackTrackWithAlbum } from "../src/lib/player/playback-artwork.ts";

const ALBUM_ID = "290-album-0";
const ALBUM_ARTWORK =
  "https://res.cloudinary.com/do7jyitxi/video/upload/v1798421614/290-0-slow_s477j5.mp4";
const ALBUM_COVER =
  "https://res.cloudinary.com/do7jyitxi/image/upload/v1798427072/artworks-WWfDTBInSvo8KEtz-xOuX1w-t500x500_anzgbl.jpg";
const EXPECTED = [
  ["Hodolguur", "https://soundcloud.com/be-ku-nee/hodolguur-290"],
  ["Hodoonii Tsetseg", "https://soundcloud.com/two290ninety/290-hodoonii-tsetseg"],
  ["Back in the Business", "https://soundcloud.com/two290ninety/back-in-the-business-ft-tuug18-1"],
  ["Random bars", "https://soundcloud.com/anujin-218346468/random-bars"],
  ["Game", "https://soundcloud.com/anujin-218346468/290-game-1"],
  ["Guilgee amjilttai", "https://soundcloud.com/k4zeakefa4yj/guilgee-amjilttai"],
  [
    "Shijgiin batsaanuudiin suld duu",
    "https://soundcloud.com/two290ninety/290-shijgiin-batsaanuudiin-suld-duu-prod-by-mer-gen",
  ],
  ["TESO", "https://soundcloud.com/two290ninety/teso-album-0-prod-by-kletngs"],
  ["Bingo", "https://soundcloud.com/9d-b-bilguudej/bingo-ft-tuug18"],
  ["Tumaranuma", "https://soundcloud.com/belgutei-chinzorig-777230978/290-tumaranuma-ft"],
  [
    "Rats in the bag",
    "https://soundcloud.com/belgutei-chinzorig-777230978/290-rats-in-the-bag-ft-113",
  ],
  ["Karate", "https://soundcloud.com/anujin-218346468/290-karate-ft-sash-panchi"],
  ["Road w/o u", "https://soundcloud.com/two290ninety/road-w-o-u-ft-tokyo"],
  ["Manan hot", "https://soundcloud.com/two290ninety/mahah-xot"],
  ["Nohookspring", "https://soundcloud.com/two290ninety/nohookspring"],
  ["Agsam tavina", "https://soundcloud.com/two290ninety/290-agsan-tavina"],
  ["be my summer", "https://soundcloud.com/two290ninety/290-be-my-summer-demo"],
  ["Gift", "https://soundcloud.com/8nr9kvgsldyg/290-gift"],
  ["Chihriin baglaa", "https://soundcloud.com/two290ninety/chihriin-baglaa-live-demo"],
  ["Valentine-ii margaash", "https://soundcloud.com/buubaabna/290-valentine-ii-margaash"],
  [
    "Bi bayn bolood",
    "https://soundcloud.com/two290ninety/290-bi-bayn-bolood-prodby-dseadead",
  ],
  ["Huuheldein kino", "https://soundcloud.com/tugsbileg-bayaraa/huuheldein-kino"],
  ["Imagine", "https://soundcloud.com/anujin-218346468/imagine-fruitybaachka"],
  [
    "Goodnight city",
    "https://soundcloud.com/1vs100/the-twoninety-ft-lulu-good-night-city-prodbodikhuu",
  ],
  ["Zuud", "https://soundcloud.com/ankhv/mint-feat-290-zuud-official"],
  ["Hungun", "https://soundcloud.com/iehlel/hungun-168-290-baatarfly"],
  ["Y u lie?", "https://soundcloud.com/two290ninety/290-why-u-lie"],
  ["Zambaraagui teneg zuil", "https://soundcloud.com/user-475905245/zambaraagui-teneg-zuil"],
  ["Ballad", "https://soundcloud.com/two290ninety/ballad"],
];

function readRepoFile(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

function normalizeSoundcloudUrl(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase().replace(/^(www|m)\./, "");
    const path = url.pathname.replace(/\/+/g, "/").replace(/\/+$/, "");
    return `${host}${path}`;
  } catch {
    return raw.toLowerCase().replace(/[?#].*$/, "").replace(/\/+$/, "");
  }
}

const tracks = JSON.parse(readRepoFile("data/tracks.json"));
const metadata = JSON.parse(readRepoFile("data/soundcloud-metadata.json"));
const albums = JSON.parse(readRepoFile("data/albums.json"));
const album = albums.find((entry) => entry.id === ALBUM_ID);
const trackById = new Map(tracks.map((track) => [track.id, track]));

test("Album 0 metadata and exact 29-track order are configured", () => {
  assert.ok(album, "missing Album 0");
  assert.equal(album.id, "290-album-0");
  assert.equal(album.title, "0");
  assert.equal(album.artist, "290");
  assert.equal(album.releaseDate, "2023-03-20");
  assert.equal(album.artworkUrl, ALBUM_COVER);
  assert.equal(album.animatedArtworkUrl, ALBUM_ARTWORK);
  assert.equal(album.tracks.length, 29);
  assert.deepEqual(
    album.tracks.map((track) => track.title),
    EXPECTED.map(([title]) => title),
  );
  assert.equal(album.tracks[0].trackId, "hodolguur");
  assert.equal(album.tracks[1].trackId, "290-hodoonii-tsetseg");
  assert.equal(album.tracks[28].trackId, "ballad");
  assert.equal(album.tracks.filter((track) => track.title === "HMM").length, 0);
  assert.equal(
    album.tracks.some((track) => /hmm/i.test(`${track.title} ${track.trackId}`)),
    false,
  );
});

test("Album 0 reuses unique canonical catalog records and preserves URLs", () => {
  assert.equal(new Set(album.tracks.map((track) => track.trackId)).size, 29);
  assert.equal(
    new Set(tracks.map((track) => track.id)).size,
    tracks.length,
    "duplicate catalog track IDs",
  );
  assert.equal(
    new Set(tracks.map((track) => normalizeSoundcloudUrl(track.soundcloudUrl))).size,
    tracks.length,
    "duplicate normalized SoundCloud URLs",
  );

  for (let index = 0; index < EXPECTED.length; index += 1) {
    const [expectedTitle, expectedUrl] = EXPECTED[index];
    const reference = album.tracks[index];
    const track = trackById.get(reference.trackId);
    assert.ok(track, `missing catalog track ${reference.trackId}`);
    assert.equal(reference.title, expectedTitle);
    assert.equal(
      normalizeSoundcloudUrl(track.soundcloudUrl),
      normalizeSoundcloudUrl(expectedUrl),
    );
    assert.equal(
      tracks.filter(
        (entry) =>
          normalizeSoundcloudUrl(entry.soundcloudUrl) === normalizeSoundcloudUrl(expectedUrl),
      ).length,
      1,
      `album URL should map to exactly one canonical track: ${expectedUrl}`,
    );
  }
});

test("Album 0 resolves metadata and preserves existing lyrics and individual artwork", () => {
  assert.equal(Object.keys(metadata).length, tracks.length);

  for (const reference of album.tracks) {
    const track = trackById.get(reference.trackId);
    const resolved = metadata[track.soundcloudUrl];
    assert.ok(resolved, `missing SoundCloud metadata for ${reference.trackId}`);
    assert.ok(resolved.title);
    assert.ok(resolved.artist);
    assert.ok(resolved.durationMs > 0);
    assert.ok(resolved.soundcloudId);
  }
  assert.equal(
    new Set(album.tracks.map((reference) => metadata[trackById.get(reference.trackId).soundcloudUrl].soundcloudId)).size,
    29,
    "album tracks should resolve to unique SoundCloud IDs",
  );

  assert.equal(
    trackById.get("hodolguur").lyricsUrl,
    "https://res.cloudinary.com/do7jyitxi/raw/upload/v1798299996/hodolguur_-_290_2_pfnnrz.lrc",
  );
  assert.equal(
    trackById.get("huuheldein-kino").lyricsUrl,
    "https://res.cloudinary.com/do7jyitxi/raw/upload/v1797968174/huuheldein-kino_bydcoo.lrc",
  );

  // Album playback uses the album artwork from playback context without
  // writing that shared MP4 onto every individual catalog track.
  assert.deepEqual(
    tracks
      .filter((track) => track.animatedArtworkUrl === ALBUM_ARTWORK)
      .map((track) => track.id),
    ["hodolguur"],
  );
  assert.equal(
    tracks.find((track) => track.id === "shadow-feat-290").animatedArtworkUrl,
    "https://res.cloudinary.com/do7jyitxi/video/upload/v1798415706/terbum_artwork_square_1_nt6wyc.mp4",
  );
  assert.equal(
    tracks.find((track) => track.id === "get-now-feat-290").animatedArtworkUrl,
    "https://res.cloudinary.com/do7jyitxi/video/upload/v1798415706/terbum_artwork_square_1_nt6wyc.mp4",
  );
  assert.equal(
    tracks.find((track) => track.id === "bad-b-feat-290").animatedArtworkUrl,
    "https://res.cloudinary.com/do7jyitxi/video/upload/v1798418045/VID_20261228_083319_wmfmpv.mp4",
  );
});

test("playback context selects album artwork only for album playback", () => {
  const track = {
    id: "ballad",
    title: "Ballad (standalone title)",
    artist: "290",
    soundcloudUrl: "https://soundcloud.com/two290ninety/ballad",
    lyricsUrl: "https://example.com/ballad.lrc",
    artworkUrl: "https://i1.sndcdn.com/artworks-bE6OUiK9WD4cYB8T-ZliFRg-large.jpg",
    animatedArtworkUrl: null,
    album: null,
  };
  const albumContext = { type: "album", albumId: ALBUM_ID };
  const catalogContext = { type: "catalog" };

  const standalone = resolvePlaybackTrackWithAlbum(track, catalogContext, album);
  assert.deepEqual(standalone, track);

  const inAlbum = resolvePlaybackTrackWithAlbum(track, albumContext, album);
  assert.equal(inAlbum.title, "Ballad");
  assert.equal(inAlbum.artist, "290");
  assert.equal(inAlbum.album, "0");
  assert.equal(inAlbum.animatedArtworkUrl, ALBUM_ARTWORK);
  assert.equal(inAlbum.artworkUrl, ALBUM_COVER);
  assert.equal(inAlbum.lyricsUrl, track.lyricsUrl);
  assert.equal(inAlbum.soundcloudUrl, track.soundcloudUrl);

  const outsideAlbum = resolvePlaybackTrackWithAlbum(
    {
      ...track,
      id: "not-in-album",
      title: "Not in Album 0",
      artworkUrl: "https://example.com/other.jpg",
      animatedArtworkUrl: "https://example.com/other.mp4",
    },
    albumContext,
    album,
  );
  assert.equal(outsideAlbum.animatedArtworkUrl, "https://example.com/other.mp4");
  assert.equal(outsideAlbum.title, "Not in Album 0");
});

test("consecutive album tracks reuse one shared artwork URL without changing identity", () => {
  const albumContext = { type: "album", albumId: ALBUM_ID };
  const first = resolvePlaybackTrackWithAlbum(
    {
      id: "290-hodoonii-tsetseg",
      title: "Standalone Hodoonii",
      artist: "290",
      soundcloudUrl: "https://soundcloud.com/two290ninety/290-hodoonii-tsetseg",
      lyricsUrl: "https://example.com/hodoonii.lrc",
      artworkUrl: "https://example.com/hodoonii.jpg",
      animatedArtworkUrl: null,
      album: null,
    },
    albumContext,
    album,
  );
  assert.equal(first.id, "290-hodoonii-tsetseg");
  assert.equal(first.title, "Hodoonii Tsetseg");
  assert.equal(first.animatedArtworkUrl, ALBUM_ARTWORK);
  assert.equal(first.lyricsUrl, "https://example.com/hodoonii.lrc");

  const next = resolvePlaybackTrackWithAlbum(
    {
      id: "back-in-the-business-ft-tuug18-1",
      title: "Back in the Business",
      artist: "290",
      soundcloudUrl: "https://soundcloud.com/two290ninety/back-in-the-business-ft-tuug18-1",
      lyricsUrl: null,
      artworkUrl: "https://example.com/back.jpg",
      animatedArtworkUrl: null,
      album: null,
    },
    albumContext,
    album,
  );
  assert.equal(next.id, "back-in-the-business-ft-tuug18-1");
  assert.equal(next.title, "Back in the Business");
  // The shared URL is the ImmersiveView artwork key, so moving between album
  // tracks leaves the same video element mounted instead of restarting it.
  assert.equal(next.animatedArtworkUrl, first.animatedArtworkUrl);
  assert.equal(next.artworkUrl, ALBUM_COVER);

  // Verify the album reference uses the actual ID above as well.
  assert.ok(album.tracks.some((reference) => reference.trackId === first.id));
});

test("store, current track, and album UI preserve album playback context", () => {
  const store = readRepoFile("src/lib/player/store.ts");
  assert.match(store, /playbackContext: PlaybackContext/);
  assert.match(store, /playbackContext: state\.playbackContext/);
  assert.match(store, /normalizePlaybackContext\(raw\.playbackContext\)/);
  assert.match(store, /playTrackId\(trackId, contextIds, playbackContext\)/);
  assert.match(store, /isSamePlaybackContext\(state\.playbackContext, nextPlaybackContext\)/);
  assert.match(store, /playAll\(trackIds, playbackContext\)/);
  assert.match(store, /shuffleAll\(trackIds, playbackContext\)/);

  const current = readRepoFile("src/lib/player/use-current-track.ts");
  assert.match(current, /resolvePlaybackTrack\(baseTrack, playbackContext\)/);

  const playerBar = readRepoFile("src/components/player-bar.tsx");
  assert.match(playerBar, /const track = useCurrentTrackView\(\)/);
  assert.match(playerBar, /animatedSrc=\{track\.animatedArtworkUrl\}/);
  const appShell = readRepoFile("src/components/app-shell.tsx");
  assert.match(appShell, /const track = useCurrentTrackView\(\)/);
  assert.match(appShell, /<ImmersiveView[\s\S]*?track=\{immersiveVisible \? track : null\}/);
  assert.match(appShell, /<QueuePanel[\s\S]*?open=\{queueOpen\}/);
  const queuePanel = readRepoFile("src/components/queue-panel.tsx");
  assert.match(queuePanel, /resolvePlaybackTrack\(track, playbackContext\)/);

  const library = readRepoFile("src/components/library-workspace.tsx");
  assert.match(library, /type: "album",\s*albumId: album\.id/);
  assert.match(library, /playAll\(groupIds, albumContext\)/);
  assert.match(library, /shuffleAll\(groupIds, albumContext\)/);
  assert.match(library, /playTrackId\(trackId, groupIds, albumContext\)/);
  assert.match(library, /openMenu\(track, anchor, groupIds, albumContext\)/);
  assert.match(library, /if \(isAlbumContext\) toggle\(\)/);
});

test("Album Library and Album Detail are separate, data-driven views", () => {
  const library = readRepoFile("src/components/library-workspace.tsx");
  const libraryView = readRepoFile("src/components/album-library.tsx");
  const detail = readRepoFile("src/components/album-detail.tsx");
  const tracklist = readRepoFile("src/components/album-tracklist.tsx");
  const css = readRepoFile("src/app/listening.css");
  const globals = readRepoFile("src/app/globals.css");

  // Album Library renders album cards only, using the album registry.
  assert.match(libraryView, /albums\.map/);
  assert.match(libraryView, /onOpenAlbum\(album\.id\)/);
  assert.match(libraryView, /album\.artworkUrl \?\? tracks\[0\]\?\.artworkUrl/);
  assert.match(libraryView, /getAlbumReleaseYear\(album\)/);
  assert.match(libraryView, /TrackArtwork/);
  assert.doesNotMatch(libraryView, /TrackGrid|formatDurationOrDash|Equalizer/);

  // Album Detail includes the header, back control, and playback actions.
  assert.match(detail, /className="album-back"/);
  assert.match(detail, /className="album-cover"/);
  assert.match(detail, /<h1 className="album-title">/);
  assert.match(detail, /album\.artist/);
  assert.match(detail, /getAlbumReleaseYear\(album\)/);
  assert.match(detail, /tracks\.length/);
  assert.match(detail, /className="album-play-button"/);
  assert.match(detail, /className="album-shuffle-button"/);
  assert.doesNotMatch(detail, /Heart|album-favorite/i);
  assert.match(detail, /<AlbumTracklist/);
  assert.match(detail, /isAlbumContext \? currentTrackId : null/);

  // The compact tracklist uses real durations, favorites, context menus, and
  // an animated equalizer without repeated cover images.
  const table = readRepoFile("src/components/track-table.tsx");
  assert.match(tracklist, /<TrackTable .*album currentTrackId=\{activeTrackId\}/);
  assert.match(table, /!album && \(\s*<TrackArtwork/);
  assert.match(table, /formatDurationOrDash\(track.durationMs\)/);
  assert.match(table, /<Equalizer playing=\{activePlaying\}/);
  assert.match(table, /onContextMenu/);
  assert.match(table, /onToggleFavorite/);
  assert.ok(table.includes('isCurrent ? "bg-white/[0.06]"'));
  assert.match(table, />Time<\/th>/);

  // Album browsing navigation is independent from playback context and
  // supports browser back/forward plus scroll restoration.
  assert.match(library, /selectedAlbumId/);
  assert.match(library, /window\.history\.pushState/);
  assert.match(library, /addEventListener\("popstate"/);
  assert.match(library, /useLayoutEffect/);
  assert.match(library, /savedAlbumScrollRef/);
  assert.match(library, /<AlbumLibrary albums=\{albumGroups\}/);
  assert.match(library, /<AlbumDetail[\s\S]*?album=\{album\}/);
  assert.doesNotMatch(library, /grid\(albumTracks/);

  // Album UI styling and motion live in the shared CSS layer.
  assert.match(globals, /@import "\.\/listening\.css";/);
  assert.doesNotMatch(globals, /@import "\.\/albums\.css";/);
  assert.match(css, /\.album-view\s*\{[\s\S]*?animation: album-view-in 320ms/);
  assert.match(css, /\.album-play-button\s*\{[^}]*background: white/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});
