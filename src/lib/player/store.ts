import { create } from "zustand";
import { persist } from "zustand/middleware";
import { playerStorage } from "@/lib/player/storage";
import { CATALOG_BY_ID, CATALOG_IDS, isCatalogTrackId, type CatalogTrack } from "@/lib/catalog";
import {
  CATALOG_PLAYBACK_CONTEXT,
  isSamePlaybackContext,
  normalizePlaybackContext,
  type PlaybackContext,
} from "@/lib/albums";
import {
  mergeTrackMetadata,
  normalizeArtworkUrl,
  recordWidgetMetadata,
  useMetadataStore,
} from "@/lib/metadata";
import {
  SoundCloudAdapter,
  type SoundCloudProgressEvent,
} from "@/lib/soundcloud/adapter";

export type RepeatMode = "off" | "all" | "one";

export interface PlayerTrack {
  id: string;
  /** Canonical SoundCloud URL from the JSON catalog. */
  url: string;
  lyricsUrl: string | null;
  title: string;
  artist: string;
  artworkUrl: string | null;
  durationMs: number;
}

interface PersistedPlayerState {
  tracks: PlayerTrack[];
  currentIndex: number;
  volume: number;
  lastVolume: number;
  shuffle: boolean;
  repeat: RepeatMode;
  lastPositionMs: number;
  favorites: string[];
  playbackContext: PlaybackContext;
}

export interface PlayerState extends PersistedPlayerState {
  hasHydrated: boolean;
  isAttached: boolean;
  isLoading: boolean;
  isBuffering: boolean;
  isPlaying: boolean;
  /** Current playback position from the SoundCloud widget, in milliseconds. */
  positionMs: number;
  durationMs: number;
  /** Incremented on discontinuities (seek, track load, restart) for immediate lyric resync. */
  timelineVersion: number;
  playSession: number;
  error: string | null;
  attach: (iframe: HTMLIFrameElement) => Promise<void>;
  playAll: (trackIds?: readonly string[], playbackContext?: PlaybackContext) => void;
  shuffleAll: (trackIds?: readonly string[], playbackContext?: PlaybackContext) => void;
  playTrackId: (
    trackId: string,
    contextIds?: readonly string[],
    playbackContext?: PlaybackContext,
  ) => void;
  playNext: (trackId: string) => void;
  addToQueue: (trackId: string) => void;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;
  playTrackAt: (index: number) => void;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  next: () => void;
  previous: () => void;
  seek: (positionMs: number) => void;
  setVolume: (volume: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  toggleFavorite: (trackId: string) => void;
  clearError: () => void;
}

const LOAD_TIMEOUT_MS = 15_000;
const PLAY_START_TIMEOUT_MS = 8_000;
const POLL_INTERVAL_MS = 250;
const BUFFER_STALL_MS = 1_500;
const RESTART_THRESHOLD_MS = 3_000;

let adapter: SoundCloudAdapter | null = null;
let attachedIframe: HTMLIFrameElement | null = null;
let attachPromise: Promise<void> | null = null;
let unsubscribers: Array<() => void> = [];

let loadToken = 0;
let loadedTrackId: string | null = null;
let trackReady = false;
let pendingAutoPlay = false;
let playbackRequested = false;
let finishArmed = false;
let pendingAttachAutoPlay = false;
let pendingResumeMs = 0;
let loadTimeout: ReturnType<typeof setTimeout> | null = null;
let playStartTimeout: ReturnType<typeof setTimeout> | null = null;
let playRetry: ReturnType<typeof setTimeout> | undefined;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let lastAdvanceAt = 0;
let lastPolledPosition = -1;
let ignorePollUntil = 0;
let positionRequest: Promise<number> | null = null;
let stateVersion = 0;
const playHistory: number[] = [];
const shufflePlayed = new Set<number>();

async function readPosition(source: SoundCloudAdapter) {
  const request = source.getPosition();
  positionRequest = request;
  try {
    const result = await request;
    if (!Number.isFinite(result) || result < 0) throw new Error("Invalid widget position");
    return result;
  } finally {
    positionRequest = null;
  }
}

function clampVolume(value: number): number {
  return Math.min(100, Math.max(0, Math.round(value)));
}

function clampPosition(positionMs: number, durationMs: number): number {
  const rounded = Math.max(0, Math.round(positionMs));
  return durationMs > 0 ? Math.min(rounded, durationMs) : rounded;
}

function toPlayerTrack(track: CatalogTrack): PlayerTrack {
  const display = mergeTrackMetadata(track, useMetadataStore.getState().byTrackId[track.id]);
  return {
    id: display.id,
    url: display.soundcloudUrl,
    lyricsUrl: display.lyricsUrl,
    title: display.title,
    artist: display.artist,
    artworkUrl: display.artworkUrl,
    durationMs: display.durationMs,
  };
}

function toPlayerTracks(trackIds: readonly string[]): PlayerTrack[] {
  const result: PlayerTrack[] = [];
  for (const trackId of trackIds) {
    const catalogTrack = isCatalogTrackId(trackId) ? CATALOG_BY_ID[trackId] : undefined;
    if (catalogTrack) result.push(toPlayerTrack(catalogTrack));
  }
  return result;
}

function resetShuffleCycle(currentIndex = -1) {
  shufflePlayed.clear();
  if (currentIndex >= 0) shufflePlayed.add(currentIndex);
}

function clearLoadTimeout() {
  if (loadTimeout) {
    clearTimeout(loadTimeout);
    loadTimeout = null;
  }
}

function clearPlayStartTimeout() {
  clearTimeout(playRetry);
  if (playStartTimeout) {
    clearTimeout(playStartTimeout);
    playStartTimeout = null;
  }
}

function startPlayStartTimeout(token: number) {
  clearPlayStartTimeout();
  playStartTimeout = setTimeout(() => {
    const state = usePlayerStore.getState();
    playStartTimeout = null;
    if (token !== loadToken || state.isPlaying) return;
    stopPolling();
    trackReady = false;
    usePlayerStore.setState({
      isLoading: false,
      isBuffering: false,
      isPlaying: false,
      error: "Playback did not start. Press play to try again.",
    });
  }, PLAY_START_TIMEOUT_MS);
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

function clearPendingPlayback() {
  loadToken += 1;
  playbackRequested = finishArmed = false;
  loadedTrackId = null;
  trackReady = false;
  pendingAutoPlay = false;
  pendingResumeMs = 0;
  clearLoadTimeout();
  clearPlayStartTimeout();
  stopPolling();
}

function startPolling() {
  if (pollTimer) return;
  let busy = false;
  pollTimer = setInterval(async () => {
    if (busy || positionRequest || !usePlayerStore.getState().isPlaying) return;
    if (!adapter || loadToken === 0 || !trackReady) return;
    if (Date.now() < ignorePollUntil) return;

    const token = loadToken;
    const currentAdapter = adapter;
    const version = stateVersion;
    const timeline = usePlayerStore.getState().timelineVersion;
    const stale = () => token !== loadToken || adapter !== currentAdapter || version !== stateVersion ||
      timeline !== usePlayerStore.getState().timelineVersion || !trackReady || !playbackRequested;
    busy = true;
    try {
      const rawPosition = await readPosition(currentAdapter);
      if (stale()) return;
      if (Date.now() < ignorePollUntil) return;

      const state = usePlayerStore.getState();
      if (!state.isPlaying) return;

      const now = Date.now();
      const position = clampPosition(rawPosition, state.durationMs);
      const advanced = Math.abs(position - lastPolledPosition) >= 1;
      if (advanced) {
        lastAdvanceAt = now;
        lastPolledPosition = position;
      }

      // Recover a missed FINISH only at the endpoint, using the existing poll.
      if (!advanced && finishArmed && state.durationMs > 0 && position >= state.durationMs - 150) {
        const paused = await currentAdapter.isPaused();
        if (paused && !stale() && lastPolledPosition === position) handleFinish();
        return;
      }

      const stalled =
        !advanced &&
        now - lastAdvanceAt > BUFFER_STALL_MS &&
        (state.durationMs === 0 || position < state.durationMs - 1_000);

      const patch: Partial<PlayerState> = {};
      if (position !== state.positionMs) patch.positionMs = position;
      if (stalled !== state.isBuffering) patch.isBuffering = stalled;

      if (patch.positionMs !== undefined) patch.lastPositionMs = position;
      if (Object.keys(patch).length > 0) usePlayerStore.setState(patch);
    } catch {
      // Missing samples are not zero or evidence of a stall. Retry next tick.
    } finally {
      busy = false;
    }
  }, POLL_INTERVAL_MS);
}

function loadTrack(index: number, autoPlay: boolean, resumeMs = 0) {
  const state = usePlayerStore.getState();
  const track = state.tracks[index];
  if (!track) return;

  if (!adapter) {
    if (autoPlay) pendingAttachAutoPlay = true;
    usePlayerStore.setState({
      currentIndex: index,
      positionMs: resumeMs,
      lastPositionMs: resumeMs,
      durationMs: track.durationMs,
      timelineVersion: state.timelineVersion + 1,
      error: null,
    });
    return;
  }

  pendingAttachAutoPlay = false;
  const token = ++loadToken;
  stateVersion += 1;
  loadedTrackId = track.id;
  trackReady = false;
  playbackRequested = pendingAutoPlay = autoPlay;
  finishArmed = false;
  pendingResumeMs = resumeMs;
  lastPolledPosition = -1;
  lastAdvanceAt = Date.now();
  ignorePollUntil = Date.now() + 500;
  clearLoadTimeout();
  clearPlayStartTimeout();
  stopPolling();

  usePlayerStore.setState({
    currentIndex: index,
    positionMs: resumeMs,
    durationMs: track.durationMs,
    timelineVersion: usePlayerStore.getState().timelineVersion + 1,
    playSession: state.playSession + 1,
    isLoading: true,
    isBuffering: false,
    isPlaying: false,
    error: null,
    lastPositionMs: autoPlay ? 0 : resumeMs,
  });

  loadTimeout = setTimeout(() => {
    if (token !== loadToken) return;
    trackReady = false;
    loadedTrackId = null;
    usePlayerStore.setState({
      isLoading: false,
      isBuffering: false,
      isPlaying: false,
      error:
        "SoundCloud did not respond while loading this track. Check your connection, then press play to retry.",
    });
  }, LOAD_TIMEOUT_MS);

  adapter.load(track.url, {
    autoPlay,
    visual: false,
    showUser: true,
    hideRelated: true,
    showComments: false,
    showReposts: false,
    showTeaser: false,
  });

  // READY is a one-shot event in api.js: bind it after load() so the idle
  // widget's initial READY cannot consume the listener meant for this track.
  const currentAdapter = adapter;
  currentAdapter.on("ready", () => handleReady(token));
}

function handleReady(token: number) {
  if (token === 0 || token !== loadToken || !adapter) return;
  const currentAdapter = adapter;
  const trackId = loadedTrackId;
  if (!trackId || trackReady) return;

  void Promise.all([
    currentAdapter.getCurrentSound(),
    currentAdapter.getDuration(),
  ]).then(([sound, widgetDuration]) => {
    if (token !== loadToken || adapter !== currentAdapter) return;

    const state = usePlayerStore.getState();
    const trackIndex = state.currentIndex;
    const currentTrack = state.tracks[trackIndex];
    if (!currentTrack || currentTrack.id !== trackId || trackReady || loadedTrackId !== trackId) return;
    const expectedId = useMetadataStore.getState().byTrackId[trackId]?.soundcloudId;
    if (sound?.permalink_url && sound.permalink_url !== currentTrack.url &&
        (!expectedId || String(sound.id) !== expectedId) &&
        state.tracks.some((track) => track.url === sound.permalink_url)) return;
    clearLoadTimeout();

    const durationMs = Math.max(
      0,
      Math.round(sound?.duration || widgetDuration || currentTrack.durationMs || 0),
    );

    // The widget shows an error page and returns null metadata for invalid or
    // unavailable URLs; no ERROR event is guaranteed in that case.
    if (!sound || !sound.title || durationMs <= 0) {
      pendingAutoPlay = false;
      pendingResumeMs = 0;
      trackReady = false;
      loadedTrackId = null;
      stopPolling();
      usePlayerStore.setState({
        isLoading: false,
        isBuffering: false,
        isPlaying: false,
        positionMs: 0,
        durationMs: 0,
        lastPositionMs: 0,
        timelineVersion: usePlayerStore.getState().timelineVersion + 1,
        error: "SoundCloud could not load this track. It may be unavailable, private, or restricted.",
      });
      return;
    }

    const title = sound.title.trim() || currentTrack.title;
    const artist = sound?.user?.username?.trim() || currentTrack.artist;
    const artworkUrl = normalizeArtworkUrl(sound?.artwork_url) ?? currentTrack.artworkUrl ?? null;
    const soundcloudId =
      typeof sound.id === "number" && Number.isFinite(sound.id) ? String(sound.id) : null;

    recordWidgetMetadata(trackId ?? currentTrack.id, {
      title,
      artist,
      artworkUrl,
      durationMs,
      soundcloudId,
    });

    const resumeMs =
      pendingResumeMs > 0 && (durationMs === 0 || pendingResumeMs < durationMs - 1_000)
        ? pendingResumeMs
        : 0;
    const shouldPlay = pendingAutoPlay;

    pendingAutoPlay = false;
    pendingResumeMs = 0;
    trackReady = true;
    lastAdvanceAt = Date.now();
    lastPolledPosition = resumeMs;
    ignorePollUntil = Date.now() + 300;

    usePlayerStore.setState((prev) => ({
      tracks: prev.tracks.map((track, index) =>
        index === trackIndex
          ? { ...track, title, artist, artworkUrl, durationMs }
          : track,
      ),
      durationMs: prev.currentIndex === trackIndex ? durationMs : prev.durationMs,
      positionMs: prev.currentIndex === trackIndex ? resumeMs : prev.positionMs,
      lastPositionMs: prev.currentIndex === trackIndex ? resumeMs : prev.lastPositionMs,
      isLoading: false,
      isBuffering: shouldPlay,
      error: null,
    }));

    currentAdapter.setVolume(usePlayerStore.getState().volume);
    if (resumeMs > 0) currentAdapter.seekTo(resumeMs);

    if (!shouldPlay) {
      currentAdapter.pause();
    } else {
      currentAdapter.play();
      startPlayStartTimeout(token);
      // Autoplay can emit PLAY before READY metadata resolves.
      handlePlay();
      startPolling();
    }
  }).catch(() => {
    if (token === loadToken && !trackReady) handleError();
  });
}

function handlePlay() {
  if (!adapter || !trackReady) return;
  if (!playbackRequested) {
    adapter.pause();
    return;
  }
  const currentAdapter = adapter;
  const token = loadToken;
  const version = ++stateVersion;

  // api.js can synthesize a PLAY event from PLAY_PROGRESS even while the
  // widget is still paused (for example after seeking a restored track), so
  // confirm the real state with the official isPaused getter.
  void currentAdapter.isPaused().then((paused) => {
    if (token !== loadToken || adapter !== currentAdapter || version !== stateVersion || !trackReady) {
      return;
    }

    if (paused) {
      if (playStartTimeout) return;
      stopPolling();
      usePlayerStore.setState({ isPlaying: false, isBuffering: false });
      return;
    }

    clearPlayStartTimeout();
    finishArmed = true;
    const state = usePlayerStore.getState();
    lastAdvanceAt = Date.now();
    lastPolledPosition = state.positionMs;
    usePlayerStore.setState({
      isPlaying: true,
      isLoading: false,
      isBuffering: false,
      error: null,
    });
    startPolling();
  }).catch(() => {
    if (version === stateVersion && token === loadToken && playbackRequested && playStartTimeout) {
      clearTimeout(playRetry);
      playRetry = setTimeout(() => {
        if (version === stateVersion && playStartTimeout && trackReady) handlePlay();
      }, POLL_INTERVAL_MS);
    }
  });
}

function handlePause() {
  if (!trackReady || (playbackRequested && !finishArmed)) return;
  const version = ++stateVersion;
  clearPlayStartTimeout();
  stopPolling();
  if (!adapter || usePlayerStore.getState().isLoading) {
    usePlayerStore.setState({ isPlaying: false, isBuffering: false });
    return;
  }

  const currentAdapter = adapter;
  const token = loadToken;
  const snapshot = usePlayerStore.getState();
  usePlayerStore.setState({ isPlaying: false, isBuffering: false, lastPositionMs: snapshot.positionMs });
  if (!playbackRequested) return;
  // An unsolicited PAUSE can be the widget's only end-of-track signal.
  const stale = () => token !== loadToken || adapter !== currentAdapter || version !== stateVersion ||
    snapshot.timelineVersion !== usePlayerStore.getState().timelineVersion;
  void (async () => {
    if (positionRequest) await positionRequest.catch(() => undefined);
    if (stale() || positionRequest) return;
    const rawPosition = await readPosition(currentAdapter).catch(() => snapshot.positionMs);
    if (stale()) return;
    const { durationMs } = usePlayerStore.getState();
    const position = clampPosition(rawPosition, durationMs);
    if (finishArmed && durationMs > 0 && position >= durationMs - 150) {
      handleFinish();
      return;
    }
    lastPolledPosition = position;
    usePlayerStore.setState({
      isPlaying: false,
      isBuffering: false,
      positionMs: position,
      lastPositionMs: position,
    });
  })();
}

function handleSeek(payload: SoundCloudProgressEvent | undefined) {
  const state = usePlayerStore.getState();
  if (!trackReady || typeof payload?.currentPosition !== "number" || !Number.isFinite(payload.currentPosition)) return;
  const position = clampPosition(payload.currentPosition, state.durationMs);
  lastAdvanceAt = Date.now();
  lastPolledPosition = position;
  ignorePollUntil = Date.now() + 300;
  usePlayerStore.setState((prev) => ({
    positionMs: position,
    lastPositionMs: position,
    timelineVersion: prev.timelineVersion + 1,
  }));
}

function handlePlayProgress(payload: SoundCloudProgressEvent | undefined) {
  const state = usePlayerStore.getState();
  if (!state.isPlaying || !playbackRequested || Date.now() < ignorePollUntil) return;
  if (!trackReady || typeof payload?.currentPosition !== "number" || !Number.isFinite(payload.currentPosition)) return;
  const now = Date.now();
  const position = clampPosition(payload.currentPosition, state.durationMs);
  if (Math.abs(position - lastPolledPosition) >= 1) {
    lastAdvanceAt = now;
    lastPolledPosition = position;
  }

  const patch: Partial<PlayerState> = {};
  // Widget progress can arrive every frame. Keep UI updates at ~10 Hz.
  // Polling, explicit seeks and pause still apply their authoritative samples.
  if (Math.abs(position - state.positionMs) >= 100) patch.positionMs = position;
  if (state.isPlaying && state.isBuffering) patch.isBuffering = false;

  if (patch.positionMs !== undefined) patch.lastPositionMs = position;

  if (Object.keys(patch).length > 0) usePlayerStore.setState(patch);
}

function stopAtQueueEnd() {
  clearPlayStartTimeout();
  stopPolling();
  loadedTrackId = null;
  trackReady = false;
  usePlayerStore.setState((prev) => ({
    isPlaying: false,
    isBuffering: false,
    isLoading: false,
    positionMs: 0,
    lastPositionMs: 0,
    timelineVersion: prev.timelineVersion + 1,
  }));
}

function advance(auto: boolean) {
  const state = usePlayerStore.getState();
  const count = state.tracks.length;
  const current = state.currentIndex;
  if (count === 0 || current < 0) return;

  let target: number;
  if (state.shuffle && count > 1) {
    const candidates: number[] = [];
    for (let index = 0; index < count; index += 1) {
      if (index !== current && !shufflePlayed.has(index)) candidates.push(index);
    }
    if (candidates.length === 0) {
      if (auto && state.repeat === "off" && shufflePlayed.size >= count - 1) {
        stopAtQueueEnd();
        return;
      }
      shufflePlayed.clear();
      for (let index = 0; index < count; index += 1) {
        if (index !== current) candidates.push(index);
      }
      if (candidates.length === 0) candidates.push(current);
    }
    target = candidates[Math.floor(Math.random() * candidates.length)];
  } else if (current + 1 < count) {
    target = current + 1;
  } else if (auto && state.repeat === "off") {
    stopAtQueueEnd();
    return;
  } else {
    target = 0;
  }

  if (target !== current) playHistory.push(current);
  if (state.shuffle) shufflePlayed.add(target);
  loadTrack(target, true, 0);
}

function handleFinish() {
  const state = usePlayerStore.getState();
  if (!adapter || !finishArmed || !playbackRequested || !trackReady ||
      loadedTrackId !== state.tracks[state.currentIndex]?.id) return;
  finishArmed = false;
  stateVersion += 1;
  clearPlayStartTimeout();
  stopPolling();

  if (state.repeat === "one") {
    adapter.seekTo(0);
    lastAdvanceAt = Date.now();
    lastPolledPosition = 0;
    ignorePollUntil = Date.now() + 200;
    usePlayerStore.setState((prev) => ({
      positionMs: 0,
      lastPositionMs: 0,
      isPlaying: false,
      isBuffering: true,
      playSession: prev.playSession + 1,
      timelineVersion: prev.timelineVersion + 1,
    }));
    adapter.play();
    startPlayStartTimeout(loadToken);
    startPolling();
    return;
  }

  advance(true);
}

function handleError() {
  if (!loadedTrackId) return; // Ignore errors from the idle, unconfigured widget.
  clearLoadTimeout();
  clearPlayStartTimeout();
  stopPolling();
  trackReady = false;
  usePlayerStore.setState({
    isLoading: false,
    isPlaying: false,
    isBuffering: false,
    error: "SoundCloud could not play this track. It may be unavailable, private, or restricted.",
  });
}

function bindEvents(nextAdapter: SoundCloudAdapter) {
  for (const unsubscribe of unsubscribers) unsubscribe();
  unsubscribers = [
    nextAdapter.on("play", handlePlay),
    nextAdapter.on("pause", handlePause),
    nextAdapter.on("finish", handleFinish),
    nextAdapter.on("seek", handleSeek),
    nextAdapter.on("playProgress", handlePlayProgress),
    nextAdapter.on("error", handleError),
  ];
}

function playing(): boolean {
  return usePlayerStore.getState().isPlaying;
}
const checkpoints = playerStorage<PersistedPlayerState>(playing);
export const flushPlayer = checkpoints.flush;

export const usePlayerStore = create<PlayerState>()(
  persist(
    (set, get) => ({
      tracks: [],
      currentIndex: -1,
      volume: 80,
      lastVolume: 80,
      shuffle: false,
      repeat: "off",
      lastPositionMs: 0,
      favorites: [],
      playbackContext: { type: "catalog" },

      hasHydrated: false,
      isAttached: false,
      isLoading: false,
      isBuffering: false,
      isPlaying: false,
      positionMs: 0,
      durationMs: 0,
      playSession: 0,
      timelineVersion: 0,
      error: null,

      async attach(iframe) {
        if (attachedIframe === iframe && (adapter || attachPromise)) {
          if (attachPromise) await attachPromise;
          return;
        }

        attachedIframe = iframe;
        attachPromise = (async () => {
          try {
            // Hydrate before any state write: persist would otherwise overwrite
            // the stored queue with the default empty state.
            await Promise.resolve(usePlayerStore.persist.rehydrate());
            set({ hasHydrated: true });

            const nextAdapter = await SoundCloudAdapter.create(iframe);
            if (attachedIframe !== iframe) return;

            adapter = nextAdapter;
            bindEvents(nextAdapter);
            set({ isAttached: true, error: null });

            const state = get();
            if (state.tracks.length > 0 && state.currentIndex >= 0) {
              const index = Math.min(state.currentIndex, state.tracks.length - 1);
              const track = state.tracks[index];
              const shouldAutoPlay = pendingAttachAutoPlay;
              pendingAttachAutoPlay = false;
              const resumeMs =
                !shouldAutoPlay &&
                state.lastPositionMs > 0 &&
                (track.durationMs === 0 || state.lastPositionMs < track.durationMs - 1_000)
                  ? state.lastPositionMs
                  : 0;
              loadTrack(index, shouldAutoPlay, shouldAutoPlay ? 0 : resumeMs);
            }
          } catch (error) {
            attachedIframe = null;
            adapter = null;
            set({
              hasHydrated: true,
              isAttached: false,
              isLoading: false,
              isBuffering: false,
              isPlaying: false,
              error:
                error instanceof Error
                  ? error.message
                  : "Failed to initialize the SoundCloud player.",
            });
          } finally {
            attachPromise = null;
          }
        })();

        await attachPromise;
      },

      playAll(trackIds, playbackContext) {
        const tracks = toPlayerTracks(trackIds && trackIds.length > 0 ? trackIds : CATALOG_IDS);
        if (tracks.length === 0) return;
        playHistory.length = 0;
        resetShuffleCycle(0);
        set({
          tracks,
          currentIndex: 0,
          lastPositionMs: 0,
          shuffle: false,
          playbackContext: normalizePlaybackContext(playbackContext),
          error: null,
        });
        loadTrack(0, true, 0);
      },

      shuffleAll(trackIds, playbackContext) {
        const tracks = toPlayerTracks(trackIds && trackIds.length > 0 ? trackIds : CATALOG_IDS);
        if (tracks.length === 0) return;
        playHistory.length = 0;
        const startIndex = Math.floor(Math.random() * tracks.length);
        resetShuffleCycle(startIndex);
        set({
          tracks,
          currentIndex: startIndex,
          lastPositionMs: 0,
          shuffle: true,
          playbackContext: normalizePlaybackContext(playbackContext),
          error: null,
        });
        loadTrack(startIndex, true, 0);
      },

      playTrackId(trackId, contextIds, playbackContext) {
        if (!isCatalogTrackId(trackId)) return;
        const requested =
          contextIds && contextIds.length > 0 ? contextIds.filter(isCatalogTrackId) : [...CATALOG_IDS];
        const ids = requested.includes(trackId) ? requested : [trackId, ...requested];
        const tracks = toPlayerTracks(ids);
        const targetIndex = tracks.findIndex((track) => track.id === trackId);
        if (targetIndex === -1) return;

        const state = get();
        const nextPlaybackContext = normalizePlaybackContext(playbackContext);
        const sameContext =
          isSamePlaybackContext(state.playbackContext, nextPlaybackContext) &&
          state.tracks.length === tracks.length &&
          state.tracks.every((track, index) => track.id === tracks[index].id);

        if (
          sameContext &&
          state.currentIndex === targetIndex &&
          loadedTrackId === trackId &&
          trackReady
        ) {
          if (state.isPlaying) state.pause();
          else state.play();
          return;
        }

        playHistory.length = 0;
        resetShuffleCycle(targetIndex);
        set({
          tracks,
          currentIndex: targetIndex,
          lastPositionMs: 0,
          playbackContext: nextPlaybackContext,
          error: null,
        });
        loadTrack(targetIndex, true, 0);
      },

      playNext(trackId) {
        if (!isCatalogTrackId(trackId)) return;
        const track = toPlayerTrack(CATALOG_BY_ID[trackId]);
        const state = get();
        playHistory.length = 0;
        if (state.tracks.length === 0 || state.currentIndex < 0) {
          resetShuffleCycle(0);
          set({
            tracks: [track],
            currentIndex: 0,
            playbackContext: CATALOG_PLAYBACK_CONTEXT,
            error: null,
          });
          loadTrack(0, false, 0);
          return;
        }
        const insertAt = Math.min(state.currentIndex + 1, state.tracks.length);
        const tracks = [...state.tracks];
        tracks.splice(insertAt, 0, track);
        set({ tracks, error: null });
      },

      addToQueue(trackId) {
        if (!isCatalogTrackId(trackId)) return;
        const track = toPlayerTrack(CATALOG_BY_ID[trackId]);
        const state = get();
        playHistory.length = 0;
        if (state.tracks.length === 0 || state.currentIndex < 0) {
          resetShuffleCycle(0);
          set({
            tracks: [track],
            currentIndex: 0,
            playbackContext: CATALOG_PLAYBACK_CONTEXT,
            error: null,
          });
          loadTrack(0, false, 0);
          return;
        }
        set({ tracks: [...state.tracks, track], error: null });
      },

      removeFromQueue(index) {
        const state = get();
        if (index < 0 || index >= state.tracks.length) return;

        const remaining = state.tracks.filter((_, trackIndex) => trackIndex !== index);
        if (remaining.length === 0) {
          clearPendingPlayback();
          pendingAttachAutoPlay = false;
          adapter?.pause();
          playHistory.length = 0;
          resetShuffleCycle();
          set((prev) => ({
            tracks: [],
            currentIndex: -1,
            playbackContext: CATALOG_PLAYBACK_CONTEXT,
            isLoading: false,
            isBuffering: false,
            isPlaying: false,
            positionMs: 0,
            durationMs: 0,
            lastPositionMs: 0,
            timelineVersion: prev.timelineVersion + 1,
            error: null,
          }));
          return;
        }

        if (index > state.currentIndex) {
          set({ tracks: remaining, error: null });
          return;
        }

        if (index < state.currentIndex) {
          const nextIndex = state.currentIndex - 1;
          resetShuffleCycle(nextIndex);
          set({ tracks: remaining, currentIndex: nextIndex, error: null });
          return;
        }

        const nextIndex = Math.min(index, remaining.length - 1);
        const continuePlaying = state.isPlaying;
        playHistory.length = 0;
        resetShuffleCycle(nextIndex);
        clearPendingPlayback();
        set({ tracks: remaining, currentIndex: nextIndex, lastPositionMs: 0, error: null });
        loadTrack(nextIndex, continuePlaying, 0);
      },

      clearQueue() {
        clearPendingPlayback();
        pendingAttachAutoPlay = false;
        adapter?.pause();
        playHistory.length = 0;
        resetShuffleCycle();
        set((prev) => ({
          tracks: [],
          currentIndex: -1,
          playbackContext: CATALOG_PLAYBACK_CONTEXT,
          isLoading: false,
          isBuffering: false,
          isPlaying: false,
          positionMs: 0,
          durationMs: 0,
          lastPositionMs: 0,
          timelineVersion: prev.timelineVersion + 1,
          error: null,
        }));
      },

      playTrackAt(index) {
        const state = get();
        const track = state.tracks[index];
        if (!track) return;

        if (index === state.currentIndex && loadedTrackId === track.id && trackReady) {
          if (state.isPlaying) get().pause();
          else get().play();
          return;
        }

        playHistory.length = 0;
        resetShuffleCycle(index);
        loadTrack(index, true, 0);
      },

      play() {
        const state = get();
        const track = state.tracks[state.currentIndex];
        if (!track || !adapter) return;

        stateVersion += 1;
        playbackRequested = true;
        if (loadedTrackId !== track.id || !trackReady || state.error) {
          if (loadedTrackId === track.id && state.isLoading && !state.error) {
            pendingAutoPlay = true;
            set({ isBuffering: true });
            return;
          }
          loadTrack(state.currentIndex, true, 0);
          return;
        }

        if (state.durationMs > 0 && state.positionMs >= state.durationMs - 150) {
          adapter.seekTo(0);
          ignorePollUntil = Date.now() + 200;
          usePlayerStore.setState((prev) => ({
            positionMs: 0,
            lastPositionMs: 0,
            timelineVersion: prev.timelineVersion + 1,
          }));
        }

        lastAdvanceAt = Date.now();
        lastPolledPosition = get().positionMs;
        set({ error: null, isBuffering: true });
        adapter.play();
        startPlayStartTimeout(loadToken);
        startPolling();
      },

      pause() {
        stateVersion += 1;
        playbackRequested = finishArmed = pendingAttachAutoPlay = false;
        stopPolling();
        const state = get();
        if (state.isLoading && loadedTrackId === state.tracks[state.currentIndex]?.id) {
          pendingAutoPlay = false;
        }
        clearPlayStartTimeout();
        adapter?.pause();
        set({ isPlaying: false, isBuffering: false, lastPositionMs: state.positionMs });
      },

      toggle() {
        if (get().isPlaying) get().pause();
        else get().play();
      },

      next() {
        if (get().tracks.length === 0) return;
        advance(false);
      },

      previous() {
        const state = get();
        const count = state.tracks.length;
        if (count === 0) return;

        const currentTrack = state.tracks[state.currentIndex];
        if (
          state.positionMs > RESTART_THRESHOLD_MS &&
          trackReady &&
          currentTrack &&
          loadedTrackId === currentTrack.id
        ) {
          get().seek(0);
          return;
        }

        let target: number;
        if (state.shuffle && playHistory.length > 0) {
          target = playHistory.pop() as number;
        } else {
          target = (state.currentIndex - 1 + count) % count;
        }
        target = Math.min(Math.max(target, 0), count - 1);
        playHistory.length = 0;
        if (state.shuffle) shufflePlayed.add(target);
        loadTrack(target, true, 0);
      },

      seek(positionMs) {
        const state = get();
        if (!Number.isFinite(positionMs)) return;
        const nextPosition = clampPosition(positionMs, state.durationMs);
        const currentTrack = state.tracks[state.currentIndex];

        if (finishArmed) stateVersion += 1;
        if (adapter && trackReady && currentTrack && loadedTrackId === currentTrack.id) {
          adapter.seekTo(nextPosition);
          ignorePollUntil = Date.now() + 300;
          lastAdvanceAt = Date.now();
        }

        lastPolledPosition = nextPosition;
        set((prev) => ({
          positionMs: nextPosition,
          lastPositionMs: nextPosition,
          timelineVersion: prev.timelineVersion + 1,
        }));
      },

      setVolume(volume) {
        if (!Number.isFinite(volume)) return;
        const nextVolume = clampVolume(volume);
        adapter?.setVolume(nextVolume);
        set({ volume: nextVolume, lastVolume: nextVolume || get().lastVolume });
      },

      toggleShuffle() {
        playHistory.length = 0;
        const state = get();
        const nextShuffle = !state.shuffle;
        if (nextShuffle) resetShuffleCycle(state.currentIndex);
        else resetShuffleCycle();
        set({ shuffle: nextShuffle });
      },

      cycleRepeat() {
        set((state) => ({
          repeat:
            state.repeat === "off" ? "all" : state.repeat === "all" ? "one" : "off",
        }));
      },

      toggleFavorite(trackId) {
        if (!isCatalogTrackId(trackId)) return;
        set((state) => {
          const exists = state.favorites.includes(trackId);
          return {
            favorites: exists
              ? state.favorites.filter((id) => id !== trackId)
              : [...state.favorites, trackId],
          };
        });
      },

      clearError() {
        set({ error: null });
      },
    }),
    {
      name: "290fm-player-v2",
      storage: checkpoints.storage,
      skipHydration: true,
      partialize: (state): PersistedPlayerState => ({
        tracks: state.tracks,
        currentIndex: state.currentIndex,
        volume: state.volume,
        lastVolume: state.lastVolume,
        shuffle: state.shuffle,
        repeat: state.repeat,
        lastPositionMs: state.lastPositionMs,
        favorites: state.favorites,
        playbackContext: state.playbackContext,
      }),
      merge: (persistedState, currentState) => {
        const raw = (persistedState ?? {}) as Partial<PersistedPlayerState>;
        const rawTracks = Array.isArray(raw.tracks) ? raw.tracks : [];
        const tracks: PlayerTrack[] = [];
        for (const item of rawTracks) {
          const id =
            typeof item === "string"
              ? item
              : item && typeof item === "object" && typeof item.id === "string"
                ? item.id
                : null;
          if (!id || !isCatalogTrackId(id)) continue;
          tracks.push(toPlayerTrack(CATALOG_BY_ID[id]));
        }

        let currentIndex =
          typeof raw.currentIndex === "number" && Number.isInteger(raw.currentIndex)
            ? raw.currentIndex
            : -1;
        if (tracks.length === 0) currentIndex = -1;
        else if (currentIndex < 0 || currentIndex >= tracks.length) currentIndex = 0;

        const favorites = Array.isArray(raw.favorites)
          ? Array.from(
              new Set(
                raw.favorites.filter(
                  (id): id is string => typeof id === "string" && isCatalogTrackId(id),
                ),
              ),
            )
          : [];

        const volume =
          typeof raw.volume === "number" && Number.isFinite(raw.volume)
            ? clampVolume(raw.volume)
            : 80;
        const repeat: RepeatMode =
          raw.repeat === "all" || raw.repeat === "one" ? raw.repeat : "off";
        const lastPositionMs =
          currentIndex >= 0 &&
          typeof raw.lastPositionMs === "number" &&
          Number.isFinite(raw.lastPositionMs)
            ? Math.max(0, Math.round(raw.lastPositionMs))
            : 0;

        return {
          ...currentState,
          tracks,
          currentIndex,
          playbackContext: normalizePlaybackContext(raw.playbackContext),
          volume,
          lastVolume: volume || (typeof raw.lastVolume === "number" && clampVolume(raw.lastVolume)) || 80,
          shuffle: Boolean(raw.shuffle),
          repeat,
          lastPositionMs,
          favorites,
        };
      },
    },
  ),
);
