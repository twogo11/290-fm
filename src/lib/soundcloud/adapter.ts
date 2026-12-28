/**
 * Typed adapter around the official SoundCloud Widget API.
 * Docs: https://developers.soundcloud.com/docs/api/html5-widget
 * Script: https://w.soundcloud.com/player/api.js (no API key required)
 */

export interface SoundCloudSound {
  id?: number;
  title?: string;
  permalink_url?: string;
  artwork_url?: string | null;
  duration?: number; // milliseconds
  user?: {
    username?: string;
    permalink_url?: string;
  };
}

export interface SoundCloudProgressEvent {
  currentPosition?: number;
  relativePosition?: number;
  loadProgress?: number;
}

export interface SoundCloudLoadOptions {
  autoPlay?: boolean;
  visual?: boolean;
  showUser?: boolean;
  hideRelated?: boolean;
  showComments?: boolean;
  showReposts?: boolean;
  showTeaser?: boolean;
}

export interface SoundCloudEventMap {
  ready: undefined;
  play: undefined;
  pause: undefined;
  finish: undefined;
  error: unknown;
  seek: SoundCloudProgressEvent;
  loadProgress: SoundCloudProgressEvent;
  playProgress: SoundCloudProgressEvent;
}

export type SoundCloudEventName = keyof SoundCloudEventMap;

interface RawWidget {
  bind(event: string, listener: (payload?: unknown) => void): void;
  unbind(event: string): void;
  load(url: string, options?: Record<string, unknown>): void;
  play(): void;
  pause(): void;
  toggle(): void;
  seekTo(milliseconds: number): void;
  setVolume(volume: number): void;
  getVolume(callback: (volume: number) => void): void;
  getDuration(callback: (durationMs: number) => void): void;
  getPosition(callback: (positionMs: number) => void): void;
  getCurrentSound(callback: (sound: SoundCloudSound | null) => void): void;
  isPaused(callback: (paused: boolean) => void): void;
}

interface SoundCloudGlobal {
  Widget: ((iframe: HTMLIFrameElement) => RawWidget) & {
    Events: Record<string, string>;
  };
}

// These string values match the official api.js event table.
const EVENT_NAMES: Record<SoundCloudEventName, string> = {
  ready: "ready",
  play: "play",
  pause: "pause",
  finish: "finish",
  error: "error",
  seek: "seek",
  loadProgress: "loadProgress",
  playProgress: "playProgress",
};

const API_SCRIPT_URL = "https://w.soundcloud.com/player/api.js";
const SCRIPT_TIMEOUT_MS = 10_000;

let scriptPromise: Promise<void> | null = null;

function getWindowSC(): SoundCloudGlobal | undefined {
  return (window as unknown as { SC?: SoundCloudGlobal }).SC;
}

function loadWidgetApi(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("SoundCloud Widget API is browser-only."));
  }
  if (getWindowSC()?.Widget) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${API_SCRIPT_URL}"]`,
    );
    const script = existing ?? document.createElement("script");
    let settled = false;

    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      if (error) {
        scriptPromise = null;
        reject(error);
      } else {
        resolve();
      }
    };

    const timeout = window.setTimeout(
      () => finish(new Error("Timed out loading the SoundCloud Widget API.")),
      SCRIPT_TIMEOUT_MS,
    );

    script.addEventListener("load", () => {
      if (getWindowSC()?.Widget) finish();
      else finish(new Error("SoundCloud Widget API loaded without SC.Widget."));
    });
    script.addEventListener("error", () =>
      finish(new Error("Failed to load the SoundCloud Widget API script.")),
    );

    if (!existing) {
      script.src = API_SCRIPT_URL;
      script.async = true;
      document.head.appendChild(script);
    }
  });

  return scriptPromise;
}

function widgetRead<T>(request: (done: (value: T) => void) => void, timeout = 1500) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("SoundCloud callback timed out")), timeout);
    try {
      request((value) => {
        clearTimeout(timer);
        resolve(value);
      });
    } catch (error) {
      clearTimeout(timer);
      reject(error);
    }
  });
}

export class SoundCloudAdapter {
  private readonly widget: RawWidget;
  private readonly listeners = new Map<string, (payload?: unknown) => void>();

  private constructor(widget: RawWidget) {
    this.widget = widget;
  }

  static async create(iframe: HTMLIFrameElement): Promise<SoundCloudAdapter> {
    await loadWidgetApi();
    const sc = getWindowSC();
    if (!sc?.Widget) {
      throw new Error("SoundCloud Widget API is unavailable.");
    }
    return new SoundCloudAdapter(sc.Widget(iframe));
  }

  on<K extends SoundCloudEventName>(
    event: K,
    handler: (payload: SoundCloudEventMap[K]) => void,
  ): () => void {
    const name = EVENT_NAMES[event];
    const listener = (payload?: unknown) => {
      handler(payload as SoundCloudEventMap[K]);
    };
    this.listeners.set(name, listener);
    this.widget.bind(name, listener);
    return () => {
      if (this.listeners.get(name) === listener) {
        this.listeners.delete(name);
        this.widget.unbind(name);
      }
    };
  }

  load(url: string, options: SoundCloudLoadOptions = {}): void {
    // api.js serializes booleans to "true"/"false" in the widget URL.
    this.widget.load(url, {
      auto_play: options.autoPlay ?? false,
      visual: options.visual ?? true,
      show_user: options.showUser ?? true,
      hide_related: options.hideRelated ?? true,
      show_comments: options.showComments ?? false,
      show_reposts: options.showReposts ?? false,
      show_teaser: options.showTeaser ?? false,
    });
  }

  play(): void {
    this.widget.play();
  }

  pause(): void {
    this.widget.pause();
  }

  seekTo(positionMs: number): void {
    this.widget.seekTo(Math.max(0, Math.round(positionMs)));
  }

  setVolume(volume: number): void {
    this.widget.setVolume(Math.min(100, Math.max(0, volume)));
  }

  getDuration(): Promise<number> {
    return widgetRead<number>((done) => this.widget.getDuration(done), 8000);
  }

  getPosition(): Promise<number> {
    return widgetRead<number>((done) => this.widget.getPosition(done));
  }

  getCurrentSound(): Promise<SoundCloudSound | null> {
    return widgetRead<SoundCloudSound | null>((done) => this.widget.getCurrentSound(done), 8000);
  }

  async isPaused(): Promise<boolean> {
    const value = await widgetRead<boolean>((done) => this.widget.isPaused(done));
    if (typeof value !== "boolean") throw new Error("Invalid SoundCloud pause state");
    return value;
  }
}

const RESERVED_PATHS = new Set([
  "discover",
  "stream",
  "upload",
  "you",
  "search",
  "tags",
  "sets",
  "groups",
  "pages",
  "people",
  "charts",
  "feeds",
  "messages",
  "notifications",
  "settings",
  "signin",
  "signup",
  "terms-of-use",
  "imprint",
  "jobs",
  "mobile",
  "pro",
  "creators",
  "artists",
  "labels",
  "stations",
  "playlists",
  "albums",
  "tracks",
]);

// Second path segments that are SoundCloud profile tabs rather than tracks.
const RESERVED_TRACK_SLUGS = new Set([
  "sets",
  "tracks",
  "albums",
  "playlists",
  "likes",
  "followers",
  "following",
  "comments",
  "reposts",
  "spotlight",
  "popular-tracks",
  "stats",
]);

const SEGMENT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const ALLOWED_HOSTS = new Set(["soundcloud.com", "www.soundcloud.com", "m.soundcloud.com"]);

export interface ParsedSoundCloudUrl {
  /** Canonical https track URL passed to the widget. */
  url: string;
  artistSlug: string;
  trackSlug: string;
}

/**
 * Validates a manually supplied SoundCloud track URL and returns a canonical form.
 * Supports public track URLs and private secret-token URLs (/artist/track/s-xxxx).
 * Rejects playlists, profiles, short links and non-SoundCloud hosts.
 */
export function parseSoundCloudTrackUrl(input: string): ParsedSoundCloudUrl | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_HOSTS.has(host)) return null;

  const segments = parsed.pathname.split("/").filter(Boolean);
  if (segments.length < 2 || segments.length > 3) return null;

  const [artistSlug, trackSlug, secret] = segments;
  if (!SEGMENT_PATTERN.test(artistSlug) || !SEGMENT_PATTERN.test(trackSlug)) return null;
  if (RESERVED_PATHS.has(artistSlug.toLowerCase())) return null;
  if (RESERVED_TRACK_SLUGS.has(trackSlug.toLowerCase())) return null;
  if (secret !== undefined && !/^s-[A-Za-z0-9]+$/.test(secret)) return null;

  const canonicalPath = secret
    ? `/${artistSlug}/${trackSlug}/${secret}`
    : `/${artistSlug}/${trackSlug}`;

  return {
    url: `https://soundcloud.com${canonicalPath}`,
    artistSlug,
    trackSlug,
  };
}
