"use client";

import { useEffect, useRef, type KeyboardEvent } from "react";
import { useDialog } from "@/lib/personal";
import { createPortal } from "react-dom";
import { Check, ExternalLink, Heart, ListPlus, ListStart, Play } from "lucide-react";
import type { DisplayTrack } from "@/lib/metadata";
import { usePlayerStore } from "@/lib/player/store";

export function TrackContextMenu({
  track,
  anchor,
  isFavorite,
  onPlay,
  onClose,
}: {
  track: DisplayTrack;
  anchor: DOMRect;
  isFavorite: boolean;
  onPlay: () => void;
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const playNext = usePlayerStore((state) => state.playNext);
  const addToQueue = usePlayerStore((state) => state.addToQueue);
  const toggleFavorite = usePlayerStore((state) => state.toggleFavorite);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const firstItem = menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
    firstItem?.focus();

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus?.();
    };
  }, [onClose]);

  const width = 224;
  const estimatedHeight = 252;
  const margin = 8;
  const viewportWidth = typeof window !== "undefined" ? window.innerWidth : 1366;
  const viewportHeight = typeof window !== "undefined" ? window.innerHeight : 768;

  let left = anchor.right - width;
  if (left < margin) left = margin;
  if (left + width > viewportWidth - margin) left = viewportWidth - margin - width;

  let top = anchor.bottom + 6;
  if (top + estimatedHeight > viewportHeight - margin) {
    top = Math.max(margin, anchor.top - estimatedHeight - 6);
  }

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
    if (items.length === 0) return;
    const current = items.indexOf(document.activeElement as HTMLElement);
    const delta = event.key === "ArrowDown" ? 1 : -1;
    const next = (current + delta + items.length) % items.length;
    items[next]?.focus();
  };

  const itemClass =
    "flex w-full items-center gap-2.5 rounded-[5px] px-2.5 py-1.5 text-left text-[13px] text-white/85 outline-none transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:bg-white/[0.1] focus-visible:text-white";

  const menu = (
    <div className="fixed inset-0 z-[70]">
      <button
        type="button"
        aria-label="Close menu"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 cursor-default"
      />
      <div
        ref={menuRef}
        role="menu"
        aria-label={`Actions for ${track.title}`}
        onKeyDown={handleMenuKeyDown}
        style={{ left, top, width }}
        className="absolute rounded-[8px] border border-white/[0.1] bg-[#1d1d21]/98 p-1.5 text-white shadow-[0_18px_50px_rgba(0,0,0,0.65)] backdrop-blur-xl"
      >
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            onPlay();
          }}
          className={itemClass}
        >
          <Play size={14} aria-hidden="true" />
          Play
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            playNext(track.id);
            onClose();
          }}
          className={itemClass}
        >
          <ListStart size={14} aria-hidden="true" />
          Play Next
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            addToQueue(track.id);
            onClose();
          }}
          className={itemClass}
        >
          <ListPlus size={14} aria-hidden="true" />
          Add to Queue
        </button>

        <button
          type="button"
          role="menuitem"
          className={itemClass}
          onClick={() => {
            onClose();
            useDialog.getState().show({ type: "add", trackId: track.id });
          }}
        >
          <ListPlus size={14} />
          Add to playlist
        </button>
        <div className="my-1 h-px bg-white/[0.08]" role="separator" />

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            toggleFavorite(track.id);
            onClose();
          }}
          className={itemClass}
        >
          {isFavorite ? (
            <Check size={14} className="text-[#FA2D48]" aria-hidden="true" />
          ) : (
            <Heart size={14} aria-hidden="true" />
          )}
          {isFavorite ? "Remove from Favorites" : "Add to Favorites"}
        </button>
        <a
          role="menuitem"
          href={track.soundcloudUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onClose}
          className={itemClass}
        >
          <ExternalLink size={14} aria-hidden="true" />
          Open in SoundCloud
        </a>
      </div>
    </div>
  );

  return createPortal(menu, document.body);
}
