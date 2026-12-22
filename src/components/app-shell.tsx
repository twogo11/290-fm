"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { CATALOG_IDS } from "@/lib/catalog";
import { hydrateMetadataStore, requestTrackMetadata } from "@/lib/metadata";
import { hydratePaletteStore } from "@/lib/palette";
import { useCurrentTrackView } from "@/lib/player/use-current-track";
import { usePlayerStore } from "@/lib/player/store";
import { ImmersiveView } from "@/components/immersive-view";
import { LibraryWorkspace } from "@/components/library-workspace";
import { PlayerBar } from "@/components/player-bar";
import { QueuePanel } from "@/components/queue-panel";

// Official SoundCloud Widget API iframe. It stays mounted here for the entire
// lifetime of the app so playback, queue and position survive screen changes.
const WIDGET_SRC =
  "https://w.soundcloud.com/player/?url=&color=%23ff5500&auto_play=false&hide_related=true&show_comments=false&show_user=true&show_reposts=false&show_teaser=false&visual=false";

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

  // Escape closes the queue first, then immersive. Context menus handle their
  // own Escape before this listener runs.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector('[role="menu"]')) return;
      if (queueOpen) {
        event.preventDefault();
        setQueueOpen(false);
      } else if (immersiveOpen) {
        event.preventDefault();
        setImmersiveRequested(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [queueOpen, immersiveOpen]);

  const openQueue = useCallback(() => setQueueOpen(true), []);
  const closeQueue = useCallback(() => setQueueOpen(false), []);
  const openImmersive = useCallback(() => {
    setQueueOpen(false);
    setImmersiveRequested(true);
  }, []);
  const closeImmersive = useCallback(() => setImmersiveRequested(false), []);

  const libraryReady = hasHydrated && isAttached;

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

      <div className="relative z-10 min-h-0 flex-1">
        <LibraryWorkspace libraryReady={libraryReady} />
      </div>

      <PlayerBar
        immersiveOpen={immersiveOpen}
        queueOpen={queueOpen}
        onOpenQueue={openQueue}
        onOpenImmersive={openImmersive}
      />

      <ImmersiveView
        open={immersiveOpen}
        track={track}
        onClose={closeImmersive}
        onOpenQueue={openQueue}
      />

      <QueuePanel
        open={queueOpen}
        onClose={closeQueue}
        onQueueEmptied={closeImmersive}
      />

      {error ? (
        <div
          role="alert"
          className="fixed left-1/2 top-5 z-[90] flex w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 items-start gap-3 rounded-[10px] border border-red-400/25 bg-[#2a1014]/95 px-4 py-3 text-[12.5px] leading-relaxed text-red-50 shadow-[0_18px_50px_rgba(0,0,0,0.55)] backdrop-blur-xl"
        >
          <p className="min-w-0 flex-1">{error}</p>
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
