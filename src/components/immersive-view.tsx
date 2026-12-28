"use client";
import dynamic from "next/dynamic";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Ellipsis,
  Heart,
  ListMusic,
  ListPlus,
  Maximize,
  Minimize,
  Repeat,
  Shuffle,
  Sparkles,
} from "lucide-react";
import type { DisplayTrack } from "@/lib/metadata";
import { useTrackLyrics } from "@/lib/lyrics/remote";
import { usePlayerStore } from "@/lib/player/store";
import { modes, useDialog, usePersonal } from "@/lib/personal";
import { FluidBackground } from "./fluid-background";
import { ImmersiveLyrics } from "./immersive-lyrics";
import { KineticView } from "./kinetic-view";
import { SeekBar } from "./seek-bar";
import { TrackArtwork } from "./track-artwork";
import { TransportControls } from "./transport-controls";
import { Volume } from "./volume";

const VinylView = dynamic(() => import("./vinyl-view"));

function Extras({
  track,
  onQueue,
  onDone,
}: {
  track: DisplayTrack;
  onQueue: () => void;
  onDone: () => void;
}) {
  const favorite = usePlayerStore((s) => s.favorites.includes(track.id));
  const shuffle = usePlayerStore((s) => s.shuffle);
  const repeat = usePlayerStore((s) => s.repeat);
  const api = usePlayerStore.getState;
  return (
    <>
      <button onClick={() => api().toggleFavorite(track.id)}>
        <Heart fill={favorite ? "currentColor" : "none"} />
        {favorite ? "Remove from Favorites" : "Add to Favorites"}
      </button>
      <button
        onClick={() => {
          onDone();
          useDialog.getState().show({ type: "add", trackId: track.id });
        }}
      >
        <ListPlus />
        Add to playlist
      </button>
      <button onClick={() => api().toggleShuffle()} aria-pressed={shuffle}>
        <Shuffle />
        Shuffle {shuffle ? "on" : "off"}
      </button>
      <button onClick={() => api().cycleRepeat()}>
        <Repeat />
        Repeat {repeat}
      </button>
      <button onClick={onQueue}>
        <ListMusic />
        Queue
      </button>
    </>
  );
}

function Effects() {
  const { mode, intensity, reduced, configure } = usePersonal();
  return (
    <>
      {modes.map((option) => (
        <button
          key={option}
          aria-pressed={option === mode}
          onClick={() => configure({ mode: option })}
        >
          {option === "KINETIC" ? "Kinetic" : option}
          {option === mode && <Check />}
        </button>
      ))}
      <label hidden={mode === "Vinyl"}>
        Intensity{" "}
        <input
          type="range"
          min={0}
          max={100}
          value={intensity}
          onChange={(e) => configure({ intensity: e.target.valueAsNumber })}
        />
      </label>
      <label>
        Reduce motion{" "}
        <input
          type="checkbox"
          checked={reduced}
          onChange={(e) => configure({ reduced: e.target.checked })}
        />
      </label>
    </>
  );
}

export function ImmersiveView({
  open,
  track,
  onClose,
  onOpenQueue,
  fullscreen,
  onFullscreen,
  queueOpen,
}: {
  open: boolean;
  track: DisplayTrack | null;
  onClose: () => void;
  onOpenQueue: () => void;
  fullscreen: boolean;
  onFullscreen: () => void;
  queueOpen: boolean;
}) {
  const lyrics = useTrackLyrics(track?.lyricsUrl);
  const [panel, setPanel] = useState<"more" | "effects" | null>(null);
  const root = useRef<HTMLElement>(null);
  const deck = useRef<HTMLElement>(null);
  const previous = useRef<DOMRect | null>(null);
  const reduced = usePersonal((s) => s.reduced);
  const mode = usePersonal((s) => s.mode);
  const kinetic = mode === "KINETIC";
  const vinyl = mode === "Vinyl";
  const playing = usePlayerStore((s) => s.isPlaying);
  const side = Boolean(lyrics.status === "ready" && lyrics.document);
  // Only measure when the layout switches or the viewport changes.
  useLayoutEffect(() => {
    const node = deck.current;
    if (!open || !node) {
      previous.current = null;
      return;
    }
    const from = previous.current;
    const to = node.getBoundingClientRect();
    previous.current = to;
    const resize = () => {
      previous.current = node.getBoundingClientRect();
    };
    window.addEventListener("resize", resize);
    const delta = from ? from.x + from.width / 2 - to.x - to.width / 2 : 0;
    const animation =
      from &&
      Math.abs(delta) > 1 &&
      !reduced &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
        ? node.animate(
            [
              { transform: "translateX(" + delta + "px) scale(" + from.width / to.width + ")" },
              { transform: "none" },
            ],
            { duration: 490, easing: "cubic-bezier(.22,.69,.24,1)" },
          )
        : null;
    return () => {
      animation?.cancel();
      window.removeEventListener("resize", resize);
    };
  }, [open, side, reduced, mode]);
  const popup = useRef<HTMLDivElement>(null);
  const dialog = useDialog((s) => s.action);
  const visible = panel && open && !queueOpen && !dialog;
  useEffect(() => {
    if (!open) return;
    const el = root.current!;
    let timeout: number;
    let dragging = false;
    function wake() {
      clearTimeout(timeout);
      el.removeAttribute("data-idle");
      if ((fullscreen || vinyl) && !panel && !queueOpen && !dialog && !dragging) {
        timeout = window.setTimeout(() => el.setAttribute("data-idle", ""), 3100);
      }
    }
    function down(e: PointerEvent) {
      dragging = true;
      if (!popup.current?.contains(e.target as Node)) setPanel(null);
      wake();
    }
    function up() {
      dragging = false;
      wake();
    }
    function key(e: KeyboardEvent) {
      if (e.key === "Escape" && panel) {
        e.preventDefault();
        setPanel(null);
        popup.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus();
      }
      wake();
    }
    wake();
    window.addEventListener("pointermove", wake);
    window.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("keydown", key);
    return () => {
      clearTimeout(timeout);
      el.removeAttribute("data-idle");
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("keydown", key);
    };
  }, [open, fullscreen, vinyl, panel, queueOpen, dialog]);
  const close = () => {
    setPanel(null);
    onClose();
  };
  const ready = lyrics.document;
  const ambientLyrics = ready && track && (
    <ImmersiveLyrics
      key={track.id}
      document={ready}
      active={open}
      trackKey={track.soundcloudUrl}
      title={track.title}
    />
  );
  const Full = fullscreen ? Minimize : Maximize;
  const actions = track && (
    <div className="deck-actions" ref={popup}>
      <button
        aria-label="More actions"
        aria-expanded={panel === "more"}
        onClick={() => setPanel(panel === "more" ? null : "more")}
      >
        <Ellipsis />
      </button>
      <TransportControls variant="immersive" showModes={vinyl} />
      <button
        aria-label="Visualizer"
        title="Visualizer"
        aria-expanded={panel === "effects"}
        onClick={() => setPanel(panel === "effects" ? null : "effects")}
      >
        <Sparkles size={19} />
      </button>
      {visible && (
        <div
          data-popover={panel}
          className="popover"
          onBlur={(e) => {
            if (e.relatedTarget && !popup.current?.contains(e.relatedTarget))
              setPanel(null);
          }}
        >
          {panel === "more" ? (
            <>
              <Extras
                onDone={() => setPanel(null)}
                track={track}
                onQueue={() => {
                  setPanel(null);
                  onOpenQueue();
                }}
              />
              {vinyl && (
                <a href={track.soundcloudUrl} target="_blank" rel="noopener noreferrer">
                  Powered by SoundCloud
                </a>
              )}
            </>
          ) : (
            <Effects />
          )}
        </div>
      )}
    </div>
  );
  return (
    <section
      ref={root}
      aria-label="Immersive player"
      inert={!open || queueOpen}
      aria-hidden={!open}
      data-vinyl={vinyl || undefined}
      className="immersive-view fixed inset-0 z-50 overflow-hidden text-white"
    >
      {!kinetic && !vinyl && <FluidBackground track={track} active={open} />}
      {track && (
        <>
          {vinyl ? (
            open && (
              <VinylView
                track={track}
                playing={playing}
                reduced={reduced}
                controls={actions}
                onClose={close}
              >
                {ambientLyrics}
              </VinylView>
            )
          ) : kinetic ? (
            <KineticView
              track={track}
              lyrics={ready}
              loading={lyrics.status === "loading"}
              open={open && !queueOpen}
              reduced={reduced}
              onClose={close}
              controls={actions}
            />
          ) : (
            <>
              <button
                className="corner chrome"
                onClick={close}
                aria-label="Back to library"
                title="Back to library"
              >
                <ChevronDown />
              </button>
              <main className="stage" data-side={side}>
                <section aria-label="Now playing" className="deck" ref={deck}>
                  <div
                    key={track.animatedArtworkUrl ?? track.artworkUrl ?? track.id}
                    className="immersive-art"
                  >
                    <TrackArtwork
                      src={track.artworkUrl}
                      alt={track.title + " artwork"}
                      loading="eager"
                      className="h-full w-full"
                      animatedSrc={track.animatedArtworkUrl}
                      animatedActive={open && !kinetic && !reduced}
                      playing={playing}
                    />
                  </div>
                  <div className="identity">
                    <h1 title={track.title}>{track.title}</h1>
                    <p>{track.artist}</p>
                  </div>
                  <div className="chrome">
                    <SeekBar className="deck-seek" />
                    {actions}
                    <Volume />
                  </div>
                </section>
                {ambientLyrics}
              </main>
            </>
          )}
          <button
            className="corner maximize chrome"
            onClick={onFullscreen}
            aria-label={fullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            title="Fullscreen (F)"
          >
            <Full size={19} />
          </button>
          {!vinyl && (
            <a
              className="credit"
              href={track.soundcloudUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Powered by SoundCloud
            </a>
          )}
        </>
      )}
    </section>
  );
}
