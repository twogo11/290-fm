"use client";

import { useState } from "react";
import { Music2 } from "lucide-react";

export function TrackArtwork({
  src,
  alt,
  className = "",
  iconClassName,
  loading = "lazy",
}: {
  src: string | null;
  alt: string;
  className?: string;
  iconClassName?: string;
  loading?: "lazy" | "eager";
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src) && failedSrc !== src;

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
    </div>
  );
}
