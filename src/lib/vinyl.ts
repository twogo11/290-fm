import type { Album } from "./albums";
import type { CatalogTrack } from "./catalog";

// Prefer album sleeves. With only two albums, fill the lower slot from singles.
export function stackCovers(
  current: Pick<CatalogTrack, "id" | "artworkUrl">,
  albums: readonly Album[],
  singles: readonly CatalogTrack[],
) {
  const covers = new Set<string>();
  for (const album of albums) {
    if (!album.tracks.some((track) => track.trackId === current.id) &&
        album.artworkUrl && album.artworkUrl !== current.artworkUrl) {
      covers.add(album.artworkUrl);
    }
    if (covers.size === 2) break;
  }
  for (const single of singles) {
    if (covers.size === 2) break;
    if (single.id !== current.id && single.artworkUrl && single.artworkUrl !== current.artworkUrl) {
      covers.add(single.artworkUrl);
    }
  }
  return [...covers];
}

// Keep one compositor animation alive. Only the motor's short ramps need JS frames.
export function createVinylMotor(record: HTMLElement) {
  const spin = record.animate(
    [{ transform: "rotate(0turn)" }, { transform: "rotate(1turn)" }],
    { duration: 1800, iterations: Infinity },
  );
  spin.pause();
  let speed = 0;
  let frame = 0;

  function stop() {
    cancelAnimationFrame(frame);
    spin.pause();
    speed = 0;
  }

  function run(playing: boolean) {
    const target = playing ? 1 : 0;
    const from = speed;
    cancelAnimationFrame(frame);
    if (from === target) {
      if (!playing) stop();
      return;
    }
    const start = performance.now();
    const duration = Math.abs(target - from) * (playing ? 650 : 900);
    if (!from) {
      spin.playbackRate = 0;
      spin.play();
    }
    function ramp(now: number) {
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      speed = from + (target - from) * t * t * (3 - 2 * t);
      spin.updatePlaybackRate(speed);
      if (t < 1) frame = requestAnimationFrame(ramp);
      else if (!playing) stop();
    }
    frame = requestAnimationFrame(ramp);
  }

  return {
    run,
    stop,
    dispose() {
      stop();
      spin.cancel();
    },
  };
}
