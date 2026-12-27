"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Music2, X } from "lucide-react";
import { getCatalogTrack } from "@/lib/catalog";
import {
  detectInstagramInAppBrowser,
  externalBrowserInstructions,
  type InAppBrowserInfo,
} from "@/lib/instagram";
import { hexToRgba, useArtworkPalette } from "@/lib/palette";
import { useCurrentTrackView } from "@/lib/player/use-current-track";

const SESSION_KEY = "290fm:instagram-browser-prompt";

/**
 * Native-feeling iOS-style Liquid Glass dialog shown once per tab session when
 * 290 FM is opened inside Instagram's embedded browser.
 */
export function InstagramBrowserModal() {
  const [browser, setBrowser] = useState<InAppBrowserInfo | null>(null);
  const [open, setOpen] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);
  const [copied, setCopied] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const copyTimerRef = useRef<number | null>(null);

  const track = useCurrentTrackView();
  const catalogItem = getCatalogTrack(track?.id);
  const override = catalogItem?.palette?.filter((c) => /^#[0-9a-f]{6}$/i.test(c));
  const palette = useArtworkPalette(override?.length ? null : track?.artworkUrl);
  const colors = override?.length
    ? override
    : palette.fallback
      ? ["#7d2334", "#392138", "#1f2a3c"]
      : palette.colors;

  useEffect(() => {
    const info = detectInstagramInAppBrowser(navigator.userAgent);
    if (!info.isInstagram) return;
    try {
      if (window.sessionStorage.getItem(SESSION_KEY) === "1") return;
      window.sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      // Storage can be unavailable in private contexts; still show the dialog.
    }
    // Defer to the next frame so hydration completes before showing the dialog.
    const frame = window.requestAnimationFrame(() => {
      setBrowser(info);
      setOpen(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(
    () => () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    },
    [],
  );

  const dismiss = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    primaryRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        return;
      }
      if (event.key === "Tab") {
        const focusables = Array.from(
          cardRef.current?.querySelectorAll<HTMLElement>("button:not([disabled])") ?? [],
        );
        if (focusables.length) {
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }
        event.stopPropagation();
        return;
      }
      // Keep app-level keyboard shortcuts from firing behind the dialog.
      event.stopPropagation();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open]);

  const handleOpen = useCallback(() => {
    const url = window.location.href;
    let opened: Window | null = null;
    try {
      opened = window.open(url, "_blank", "noopener,noreferrer");
    } catch {
      opened = null;
    }
    // Instagram iOS typically blocks _blank or reopens it inside the webview,
    // so manual steps are always offered there as a reliable fallback.
    if (!opened || browser?.platform === "ios") setShowInstructions(true);
    else setOpen(false);
  }, [browser?.platform]);

  const handleCopy = useCallback(async () => {
    const url = window.location.href;
    let success = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        success = true;
      }
    } catch {
      // Fall back to the legacy selection-based copy below.
    }
    if (!success) {
      try {
        const field = document.createElement("textarea");
        field.value = url;
        field.setAttribute("readonly", "");
        field.style.position = "fixed";
        field.style.opacity = "0";
        document.body.appendChild(field);
        field.select();
        success = document.execCommand("copy");
        field.remove();
      } catch {
        success = false;
      }
    }
    if (success) {
      setCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2200);
    } else {
      setShowInstructions(true);
    }
  }, []);

  if (!open || !browser) return null;

  const style = {
    "--ig-tint": hexToRgba(colors[0] ?? "#7d2334", 0.26),
    "--ig-tint-soft": hexToRgba(colors[1] ?? "#392138", 0.14),
    "--ig-icon-tint": hexToRgba(colors[0] ?? "#7d2334", 0.42),
  } as CSSProperties;

  return (
    <div className="ig-glass-overlay" onClick={dismiss}>
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ig-glass-title"
        aria-describedby="ig-glass-description"
        className="ig-glass-card"
        style={style}
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="ig-glass-close"
          aria-label="Continue here"
          title="Continue here"
          onClick={dismiss}
        >
          <X size={14} strokeWidth={2} aria-hidden="true" />
        </button>

        <div className="ig-glass-icon" aria-hidden="true">
          <Music2 size={20} strokeWidth={1.75} />
        </div>

        <h2 id="ig-glass-title" className="ig-glass-title">
          Open in your browser
        </h2>
        <p id="ig-glass-description" className="ig-glass-description">
          Enjoy uninterrupted music and synced lyrics. For the best 290 FM experience.
        </p>

        {showInstructions ? (
          <div className="ig-glass-instructions" role="status">
            <p className="ig-glass-instructions-label">If your browser didn’t open automatically</p>
            <p>{externalBrowserInstructions(browser.platform)}</p>
            <p className="ig-glass-instructions-hint">
              Or copy the link below and paste it into your browser.
            </p>
          </div>
        ) : null}

        <div className="ig-glass-actions">
          <button
            ref={primaryRef}
            type="button"
            className="ig-glass-primary"
            onClick={handleOpen}
          >
            Open in Browser
          </button>
          <button
            type="button"
            className="ig-glass-secondary"
            onClick={() => void handleCopy()}
          >
            Copy Link
          </button>
          <span className="ig-glass-copy-status" aria-live="polite">
            {copied ? "Link copied" : ""}
          </span>
        </div>

        <button type="button" className="ig-glass-dismiss" onClick={dismiss}>
          Continue here
        </button>
      </div>
    </div>
  );
}
