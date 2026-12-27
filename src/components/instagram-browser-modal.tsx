"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowLeft, Check, Copy, Music2, X } from "lucide-react";
import { getCatalogTrack } from "@/lib/catalog";
import {
  buildChromeIntentUrl,
  detectInstagramInAppBrowser,
  INSTAGRAM_BROWSER_COPY,
  type InAppBrowserInfo,
} from "@/lib/instagram";
import { hexToRgba, useArtworkPalette } from "@/lib/palette";
import { useCurrentTrackView } from "@/lib/player/use-current-track";

const SESSION_KEY = "290fm:instagram-browser-prompt";
const MANUAL_FALLBACK_KEY = "290fm:instagram-browser-manual-fallback";
const COPY_CONFIRM_MS = 2200;

type ModalView = "initial" | "instructions";

function ThreeDotIllustration() {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <rect
        x="4.5"
        y="6.5"
        width="31"
        height="27"
        rx="8.5"
        fill="rgba(255,255,255,0.06)"
        stroke="currentColor"
        strokeOpacity="0.38"
      />
      <circle cx="27" cy="13.5" r="1.45" fill="currentColor" />
      <circle cx="21.5" cy="13.5" r="1.45" fill="currentColor" />
      <circle cx="16" cy="13.5" r="1.45" fill="currentColor" />
      <path
        d="M10.5 22.5h19"
        stroke="currentColor"
        strokeOpacity="0.24"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M10.5 27h11"
        stroke="currentColor"
        strokeOpacity="0.16"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ExternalBrowserIllustration() {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <rect
        x="4.5"
        y="7.5"
        width="31"
        height="25"
        rx="8"
        fill="rgba(255,255,255,0.06)"
        stroke="currentColor"
        strokeOpacity="0.38"
      />
      <path
        d="M11 14.5h8"
        stroke="currentColor"
        strokeOpacity="0.24"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M16 24.5l9.5-10"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M19 14.5h6.5V21"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Native-feeling iOS-style Liquid Glass dialog shown once per tab session when
 * 290 FM is opened inside Instagram's embedded browser.
 */
export function InstagramBrowserModal() {
  const [browser, setBrowser] = useState<InAppBrowserInfo | null>(null);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<ModalView>("initial");
  const [copied, setCopied] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const initialPrimaryRef = useRef<HTMLButtonElement>(null);
  const instructionsPrimaryRef = useRef<HTMLButtonElement>(null);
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
    let showManual = false;
    try {
      // If a previous Chrome intent fell back to this page, reopen the dialog
      // directly on the instructional view.
      showManual = window.sessionStorage.getItem(MANUAL_FALLBACK_KEY) === "1";
      if (showManual) window.sessionStorage.removeItem(MANUAL_FALLBACK_KEY);
      if (window.sessionStorage.getItem(SESSION_KEY) === "1" && !showManual) return;
      window.sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      // Storage can be unavailable in private contexts; still show the dialog.
    }
    // Defer to the next frame so hydration completes before showing the dialog.
    const frame = window.requestAnimationFrame(() => {
      setBrowser(info);
      setView(showManual ? "instructions" : "initial");
      setCopied(false);
      setOpen(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const clearCopyTimer = useCallback(() => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearCopyTimer, [clearCopyTimer]);

  const dismiss = useCallback(() => {
    clearCopyTimer();
    setCopied(false);
    try {
      window.sessionStorage.removeItem(MANUAL_FALLBACK_KEY);
    } catch {
      // Ignore storage failures while dismissing.
    }
    setOpen(false);
  }, [clearCopyTimer]);

  const showInstructions = useCallback(() => {
    clearCopyTimer();
    setCopied(false);
    setView("instructions");
  }, [clearCopyTimer]);

  const showInitial = useCallback(() => {
    clearCopyTimer();
    setCopied(false);
    setView("initial");
  }, [clearCopyTimer]);

  useEffect(() => {
    if (!open) return;
    const target =
      view === "instructions"
        ? instructionsPrimaryRef.current
        : initialPrimaryRef.current;
    target?.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "Escape") {
        event.preventDefault();
        dismiss();
        return;
      }
      if (event.key === "Tab") {
        const focusables = Array.from(
          cardRef.current?.querySelectorAll<HTMLElement>("button:not([disabled])") ?? [],
        ).filter((element) => !element.closest("[inert]"));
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
  }, [open, view, dismiss]);

  const handleOpen = useCallback(() => {
    if (browser?.platform === "android") {
      // Trigger the Chrome-specific intent synchronously from the click
      // handler. Opening an external app cannot be verified from inside the
      // in-app webview, so the dialog always advances to the instructional
      // view and never claims that a browser opened.
      const intentUrl = buildChromeIntentUrl(window.location.href);
      try {
        window.sessionStorage.setItem(MANUAL_FALLBACK_KEY, "1");
      } catch {
        // Ignore storage failures; the instructional view still shows.
      }
      window.setTimeout(() => {
        try {
          window.sessionStorage.removeItem(MANUAL_FALLBACK_KEY);
        } catch {
          // Ignore storage failures.
        }
      }, 15000);
      try {
        window.location.assign(intentUrl);
      } catch {
        // Navigation blocked: the instructional view below handles it.
      }
    }
    showInstructions();
  }, [browser?.platform, showInstructions]);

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
      clearCopyTimer();
      copyTimerRef.current = window.setTimeout(() => setCopied(false), COPY_CONFIRM_MS);
    }
  }, [clearCopyTimer]);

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
        aria-describedby={view === "initial" ? "ig-glass-description" : undefined}
        className="ig-glass-card"
        data-view={view}
        style={style}
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="ig-glass-back"
          aria-label="Back"
          title="Back"
          aria-hidden={view === "instructions" ? undefined : true}
          inert={view === "instructions" ? undefined : true}
          tabIndex={view === "instructions" ? undefined : -1}
          onClick={showInitial}
        >
          <ArrowLeft size={14} strokeWidth={2} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="ig-glass-close"
          aria-label={INSTAGRAM_BROWSER_COPY.continueHere}
          title={INSTAGRAM_BROWSER_COPY.continueHere}
          onClick={dismiss}
        >
          <X size={14} strokeWidth={2} aria-hidden="true" />
        </button>

        <div className="ig-glass-icon" aria-hidden="true">
          <Music2 size={20} strokeWidth={1.75} />
        </div>

        <h2 id="ig-glass-title" className="ig-glass-title">
          {INSTAGRAM_BROWSER_COPY.title}
        </h2>

        <div className="ig-glass-viewport">
          <div
            className="ig-glass-view"
            data-active={view === "initial"}
            aria-hidden={view !== "initial"}
            inert={view !== "initial"}
          >
            <div className="ig-glass-view-inner">
              <p id="ig-glass-description" className="ig-glass-description">
                {INSTAGRAM_BROWSER_COPY.description}
              </p>
              <div className="ig-glass-actions">
                <button
                  ref={initialPrimaryRef}
                  type="button"
                  className="ig-glass-primary"
                  onClick={handleOpen}
                >
                  {INSTAGRAM_BROWSER_COPY.openInBrowser}
                </button>
                <button
                  type="button"
                  className="ig-glass-secondary"
                  onClick={() => void handleCopy()}
                >
                  {copied ? (
                    <>
                      <Check size={15} strokeWidth={2.3} aria-hidden="true" />
                      {INSTAGRAM_BROWSER_COPY.linkCopied}
                    </>
                  ) : (
                    <>
                      <Copy size={15} strokeWidth={1.8} aria-hidden="true" />
                      {INSTAGRAM_BROWSER_COPY.copyLink}
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          <div
            className="ig-glass-view"
            data-active={view === "instructions"}
            aria-hidden={view !== "instructions"}
            inert={view !== "instructions"}
          >
            <div className="ig-glass-view-inner">
              <ol className="ig-glass-steps">
                {INSTAGRAM_BROWSER_COPY.steps.map((step, index) => (
                  <li key={step} className="ig-glass-step">
                    <span className="ig-glass-step-art" aria-hidden="true">
                      {index === 0 ? (
                        <ThreeDotIllustration />
                      ) : (
                        <ExternalBrowserIllustration />
                      )}
                    </span>
                    <span className="ig-glass-step-text">{step}</span>
                  </li>
                ))}
              </ol>
              <div className="ig-glass-actions">
                <button
                  ref={instructionsPrimaryRef}
                  type="button"
                  className="ig-glass-primary"
                  onClick={() => void handleCopy()}
                >
                  {copied ? (
                    <>
                      <Check size={15} strokeWidth={2.3} aria-hidden="true" />
                      {INSTAGRAM_BROWSER_COPY.linkCopied}
                    </>
                  ) : (
                    <>
                      <Copy size={15} strokeWidth={1.8} aria-hidden="true" />
                      {INSTAGRAM_BROWSER_COPY.copyLink}
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>

        <span className="sr-only" role="status" aria-live="polite">
          {copied ? INSTAGRAM_BROWSER_COPY.linkCopied : ""}
        </span>

        <button type="button" className="ig-glass-dismiss" onClick={dismiss}>
          {INSTAGRAM_BROWSER_COPY.continueHere}
        </button>
      </div>
    </div>
  );
}
