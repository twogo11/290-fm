import { getAlbum, type PlaybackContext } from "../albums";
import {
  resolvePlaybackTrackWithAlbum,
  type PlaybackTrackLike,
} from "./playback-artwork";

export type { PlaybackTrackLike };

export function resolvePlaybackTrack<T extends PlaybackTrackLike>(
  track: T,
  context: PlaybackContext,
): T {
  const album = context.type === "album" ? getAlbum(context.albumId) : null;
  return resolvePlaybackTrackWithAlbum(track, context, album);
}
