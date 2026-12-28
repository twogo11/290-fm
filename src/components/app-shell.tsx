"use client";

import { Activity, useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { mute } from "./volume";
import { PlaylistDialog } from "./playlists";
import { useDialog, usePersonal, watchListening } from "@/lib/personal";
import { FluidBackground } from "./fluid-background";
import { CATALOG, CATALOG_IDS } from "@/lib/catalog";
import { hydrateMetadataStore, requestTrackMetadata } from "@/lib/metadata";
import { hydratePaletteStore } from "@/lib/palette";
import { useCurrentTrackView } from "@/lib/player/use-current-track";
import { flushPlayer, usePlayerStore } from "@/lib/player/store";
import { ImmersiveView } from "@/components/immersive-view";
import { LibraryWorkspace } from "@/components/library-workspace";
import { PlayerBar } from "@/components/player-bar";
import { QueuePanel } from "@/components/queue-panel";
import { InstagramBrowserModal } from "@/components/instagram-browser-modal";

// Official SoundCloud Widget API iframe. It stays mounted here for the entire
// lifetime of the app so playback, queue and position survive screen changes.
const WIDGET_SRC =
  "https://w.soundcloud.com/player/?url=" +
  encodeURIComponent(CATALOG[0]?.soundcloudUrl ?? "") +
  "&color=%23ff5500&auto_play=false&hide_related=true&show_comments=false&show_user=true&show_reposts=false&show_teaser=false&visual=false";

// Keep the exiting surface painted through its CSS transition. Activity then
// disconnects effects and subscriptions while retaining state and scroll nodes.
function usePainted(visible: boolean) {
  const [exiting, setExiting] = useState(false);
  const [previous, setPrevious] = useState(visible);
  if (previous !== visible) {
    setPrevious(visible);
    setExiting(!visible);
  }
  useEffect(() => {
    if (!exiting) return;
    const timer = setTimeout(() => setExiting(false), 380);
    return () => clearTimeout(timer);
  }, [exiting]);
  return visible || exiting;
}

export function AppShell() {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [immersiveRequested, setImmersiveRequested] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);

  const track = useCurrentTrackView();
  const immersiveOpen = immersiveRequested && Boolean(track);
  const hasHydrated = usePlayerStore((state) => state.hasHydrated);
  const isAttached = usePlayerStore((state) => state.isAttached);
  const error = usePlayerStore((state) => state.error);
  const clearError = usePlayerStore((state) => state.clearError);
  const attach = usePlayerStore((state) => state.attach);

  // Mount the single persistent playback widget once.
  useEffect(() => {
    if (iframeRef.current) void attach(iframeRef.current);
  }, [attach]);

  // Hydrate cached metadata/palettes, then resolve fresh catalog metadata with
  // the bounded official oEmbed queue.
  useEffect(() => {
    let cancelled = false;
    void hydrateMetadataStore().then(() => {
      if (cancelled) return;
      requestTrackMetadata(CATALOG_IDS);
    });
    void hydratePaletteStore();
    return () => {
      cancelled = true;
    };
  }, []);

  const [fullscreen, setFullscreen] = useState(false);
  const [notice, setNotice] = useState("");
  const reduced = usePersonal((s) => s.reduced);
  const playing = usePlayerStore((s) => s.isPlaying);
  useEffect(watchListening, []);
  useEffect(() => {
    const change = () => setFullscreen(Boolean(document.fullscreenElement));
    const visibility = () =>
      document.documentElement.toggleAttribute("data-hidden", document.hidden);
    document.addEventListener("fullscreenchange", change);
    window.addEventListener("pagehide", flushPlayer);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      document.removeEventListener("fullscreenchange", change);
      window.removeEventListener("pagehide", flushPlayer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  useEffect(() => {
    document.documentElement.toggleAttribute("data-reduced", reduced);
    return () => {
      document.documentElement.removeAttribute("data-reduced");
    };
  }, [reduced]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(timer);
  }, [notice]);
  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setNotice("Fullscreen is unavailable in this browser window.");
    }
  }, []);
  useEffect(() => {
    let navigating = false;
    function pointer() {
      navigating = false;
    }
    function key(e: KeyboardEvent) {
      if (e.key === "Tab") navigating = true;
      if (
        e.defaultPrevented ||
        e.metaKey ||
        e.altKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.isComposing ||
        useDialog.getState().action ||
        document.querySelector('[role="menu"],[data-popover]')
      )
        return;
      if (e.key === "Escape") {
        if (document.fullscreenElement) return;
        if (queueOpen) setQueueOpen(false);
        else if (immersiveOpen) setImmersiveRequested(false);
        return;
      }
      const target = e.target as HTMLElement;
      if (target.closest?.("input,textarea,select,[contenteditable=true],[role=slider]")) return;
      if (e.key === " " && navigating && target.matches?.("button,a")) return;
      if (e.repeat && !e.key.startsWith("Arrow")) return;
      const s = usePlayerStore.getState();
      switch (e.key.toLowerCase()) {
        case " ":
          s.toggle();
          break;
        case "arrowup":
          s.setVolume(s.volume + 5);
          break;
        case "arrowdown":
          s.setVolume(s.volume - 5);
          break;
        case "arrowright":
        case "arrowleft":
          if (!s.isLoading && s.durationMs)
            s.seek(s.positionMs + (e.key === "ArrowRight" ? 5000 : -5000));
          break;
        case "m":
          mute();
          break;
        case "n":
          s.next();
          break;
        case "p":
          s.previous();
          break;
        case "f":
          if (track && !document.fullscreenElement) {
            setImmersiveRequested(true);
            setQueueOpen(false);
          }
          void toggleFullscreen();
          break;
        case "l":
          if (track) {
            setQueueOpen(false);
            setImmersiveRequested(!immersiveOpen);
            if (immersiveOpen && document.fullscreenElement) void toggleFullscreen();
          }
          break;
        default:
          return;
      }
      e.preventDefault();
    }
    window.addEventListener("keydown", key);
    window.addEventListener("pointerdown", pointer);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("pointerdown", pointer);
    };
  }, [queueOpen, immersiveOpen, track, toggleFullscreen]);

  const openQueue = useCallback(() => setQueueOpen(true), []);
  const closeQueue = useCallback(() => setQueueOpen(false), []);
  const openImmersive = useCallback(() => {
    setQueueOpen(false);
    setImmersiveRequested(true);
  }, []);
  const closeImmersive = useCallback(() => {
    setImmersiveRequested(false);
    if (document.fullscreenElement) void toggleFullscreen();
  }, [toggleFullscreen]);

  const libraryReady = hasHydrated && isAttached;
  const libraryVisible = usePainted(!immersiveOpen);
  const immersiveVisible = usePainted(immersiveOpen);
  const queueVisible = usePainted(queueOpen);

  return (
    <div className="relative flex h-dvh min-h-0 w-full flex-col overflow-hidden bg-[#0c0c0f] text-white">
      {/* Headless-style official SoundCloud widget: mounted once, visually hidden,
          never remounted by navigation. SoundCloud attribution links stay visible. */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 h-px w-px select-none overflow-hidden opacity-0"
      >
        <iframe
          ref={iframeRef}
          id="soundcloud-player"
          title="SoundCloud playback engine"
          width={320}
          height={120}
          scrolling="no"
          frameBorder={0}
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          src={WIDGET_SRC}
          tabIndex={-1}
          className="block h-[120px] w-[320px] border-0"
        />
      </div>

      <Activity mode={libraryVisible ? "visible" : "hidden"}>
        <FluidBackground track={libraryVisible && playing ? track : null} active={!immersiveOpen} home />
        <div inert={immersiveOpen || queueOpen} className="relative z-10 min-h-0 flex-1">
          <LibraryWorkspace libraryReady={libraryReady} />
        </div>

        <PlayerBar
          immersiveOpen={immersiveOpen}
          queueOpen={queueOpen}
          onOpenQueue={openQueue}
          onOpenImmersive={openImmersive}
        />
      </Activity>
      <Activity mode={immersiveVisible ? "visible" : "hidden"}>
        <ImmersiveView
          open={immersiveOpen}
          fullscreen={fullscreen}
          onFullscreen={toggleFullscreen}
          queueOpen={queueOpen}
          track={immersiveVisible ? track : null}
          onClose={closeImmersive}
          onOpenQueue={openQueue}
        />
      </Activity>
      <Activity mode={queueVisible ? "visible" : "hidden"}>
        <QueuePanel open={queueOpen} onClose={closeQueue} onQueueEmptied={closeImmersive} />
      </Activity>

      <PlaylistDialog />
      <InstagramBrowserModal />
      {notice && (
        <div
          role="status"
          className="fixed top-6 left-1/2 -translate-x-1/2 z-[95] bg-zinc-800 rounded-lg p-3"
        >
          {notice}
        </div>
      )}
      {error ? (
        <div
          role="alert"
          className="fixed left-1/2 top-5 z-[90] flex w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 items-start gap-3 rounded-[10px] border border-red-400/25 bg-[#2a1014]/95 px-4 py-3 text-[12.5px] leading-relaxed text-red-50 shadow-[0_18px_50px_rgba(0,0,0,0.55)] backdrop-blur-xl"
        >
          <p className="min-w-0 flex-1">
            {error}
            {track?.id === "bad-b-feat-290" && (
              <a className="block w-fit underline" href={track.soundcloudUrl} target="_blank" rel="noopener noreferrer">
                Open {track.title} on SoundCloud
              </a>
            )}
          </p>
          <button
            type="button"
            onClick={clearError}
            aria-label="Dismiss playback message"
            className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-red-100/65 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
