"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Music2 } from "lucide-react";

function subscribeReducedMotion(onChange: () => void): () => void {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function getReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function subscribeDocumentVisibility(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

function getDocumentVisible(): boolean {
  return document.visibilityState !== "hidden";
}

/**
 * Renders the animated cover as a single muted overlay on top of the static
 * artwork. It only mounts while its surface is active, pauses when hidden or
 * offscreen, and releases its decoder when unmounted or failed.
 */
function AnimatedArtwork({
  src,
  playing,
  onError,
}: {
  src: string;
  playing: boolean;
  onError: () => void;
}) {
  // Treat reduced motion as enabled until the client preference is known so
  // no video is mounted or fetched during server rendering.
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotion,
    () => true,
  );

  if (reducedMotion) return null;

  return <AnimatedArtworkVideo src={src} playing={playing} onError={onError} />;
}

function AnimatedArtworkVideo({
  src,
  playing,
  onError,
}: {
  src: string;
  playing: boolean;
  onError: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [inView, setInView] = useState(() => typeof IntersectionObserver === "undefined");
  const [needsGesture, setNeedsGesture] = useState(false);
  const [ready, setReady] = useState(false);
  const documentVisible = useSyncExternalStore(
    subscribeDocumentVisibility,
    getDocumentVisible,
    () => true,
  );

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    // Restore the source if React's development StrictMode cleanup ran.
    if (video.getAttribute("src") !== src) {
      video.setAttribute("src", src);
      video.load();
    }
    return () => {
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [src]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (entry) setInView(entry.isIntersecting);
      },
      { threshold: 0 },
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  const shouldPlay = playing && inView && documentVisible;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = true;
    let cancelled = false;
    if (shouldPlay) {
      const attempt = video.play();
      if (attempt) {
        void attempt.catch((error: unknown) => {
          if (
            !cancelled &&
            (error as { name?: string } | null)?.name === "NotAllowedError"
          ) {
            setNeedsGesture(true);
          }
        });
      }
    } else {
      video.pause();
    }
    return () => {
      cancelled = true;
    };
  }, [shouldPlay]);

  useEffect(() => {
    if (!needsGesture || !shouldPlay) return;
    const retry = () => {
      const video = videoRef.current;
      if (!video) return;
      setNeedsGesture(false);
      const attempt = video.play();
      if (attempt) {
        void attempt.catch((error: unknown) => {
          if ((error as { name?: string } | null)?.name === "NotAllowedError") {
            setNeedsGesture(true);
          }
        });
      }
    };
    window.addEventListener("pointerdown", retry, { capture: true, once: true });
    window.addEventListener("keydown", retry, { capture: true, once: true });
    return () => {
      window.removeEventListener("pointerdown", retry, { capture: true });
      window.removeEventListener("keydown", retry, { capture: true });
    };
  }, [needsGesture, shouldPlay]);

  const handleError = () => {
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
    setReady(false);
    onError();
  };

  return (
    <video
      ref={videoRef}
      src={src}
      muted
      loop
      playsInline
      preload="auto"
      disablePictureInPicture
      aria-hidden="true"
      tabIndex={-1}
      draggable={false}
      onPlaying={() => {
        setReady(true);
        setNeedsGesture(false);
      }}
      onError={handleError}
      className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ease-out ${
        ready ? "opacity-100" : "opacity-0"
      }`}
    />
  );
}

export function TrackArtwork({
  src,
  alt,
  className = "",
  iconClassName,
  loading = "lazy",
  animatedSrc = null,
  animatedActive = false,
  playing = false,
}: {
  src: string | null;
  alt: string;
  className?: string;
  iconClassName?: string;
  loading?: "lazy" | "eager";
  animatedSrc?: string | null;
  animatedActive?: boolean;
  playing?: boolean;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [failedAnimatedSrc, setFailedAnimatedSrc] = useState<string | null>(null);
  const showImage = Boolean(src) && failedSrc !== src;
  const showAnimation =
    Boolean(animatedSrc) &&
    animatedActive &&
    failedAnimatedSrc !== animatedSrc;

  return (
    <div
      className={`relative overflow-hidden bg-[#1c1c21] ${className}`}
      role={showImage ? undefined : "img"}
      aria-label={showImage ? undefined : alt}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src ?? undefined}
          alt={alt}
          loading={loading}
          decoding="async"
          draggable={false}
          onError={() => setFailedSrc(src ?? null)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#2b2b33] to-[#151518] text-white/20">
          <Music2
            className={iconClassName ?? "h-1/3 w-1/3"}
            strokeWidth={1.2}
            aria-hidden="true"
          />
        </div>
      )}
      {showAnimation && animatedSrc ? (
        <AnimatedArtwork
          key={animatedSrc}
          src={animatedSrc}
          playing={playing}
          onError={() => setFailedAnimatedSrc(animatedSrc)}
        />
      ) : null}
    </div>
  );
}
