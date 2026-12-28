"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { ALBUMS } from "@/lib/albums";
import { CATALOG } from "@/lib/catalog";
import type { DisplayTrack } from "@/lib/metadata";
import { createVinylMotor, stackCovers } from "@/lib/vinyl";
import { SeekBar } from "./seek-bar";
import { TrackArtwork } from "./track-artwork";
import { Volume } from "./volume";
import "./vinyl.css";

const singles = CATALOG.filter((track) => track.artworkUrl);

function StaticCover({ src, className }: { src: string; className: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={src}
      className={className}
      src={src}
      decoding="async"
      alt=""
      onError={(event) => { event.currentTarget.hidden = true; }}
    />
  );
}

function RecordPlayer({
  texture,
  artwork,
  playing,
  reduced,
}: {
  texture?: string | null;
  artwork: string | null;
  playing: boolean;
  reduced: boolean;
}) {
  const disc = useRef<HTMLDivElement>(null);
  const motor = useRef<ReturnType<typeof createVinylMotor> | null>(null);

  useEffect(() => {
    const instance = createVinylMotor(disc.current!);
    motor.current = instance;
    return () => instance.dispose();
  }, []);

  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    function sync() {
      if (document.hidden || reduced || motion.matches) motor.current?.stop();
      else motor.current?.run(playing);
    }
    sync();
    motion.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      motion.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [playing, reduced]);

  return (
    <div className="vinyl-player">
      <div className="vinyl-platter">
        <div className="vinyl-disc" ref={disc}>
          {texture && <StaticCover className="vinyl-texture" src={texture} />}
          {artwork && <StaticCover className="vinyl-label" src={artwork} />}
        </div>
      </div>
      <div className="vinyl-spindle" />
      <div className="vinyl-arm" />
    </div>
  );
}

export default function VinylView({
  track,
  playing,
  reduced,
  controls,
  onClose,
  children,
}: {
  track: DisplayTrack;
  playing: boolean;
  reduced: boolean;
  controls: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const [top, bottom] = stackCovers(track, ALBUMS, singles);
  return (
    <main className="vinyl">
      <div className="vinyl-room" aria-hidden="true">
        <div className="vinyl-painting" />
        <div className="vinyl-stack">
          {bottom && <StaticCover className="vinyl-under" src={bottom} />}
          {top && <StaticCover className="vinyl-top" src={top} />}
        </div>
        <RecordPlayer
          texture={track.vinylArtworkUrl}
          artwork={track.artworkUrl}
          playing={playing}
          reduced={reduced}
        />
        <div className="vinyl-stand">
          <TrackArtwork
            key={track.animatedArtworkUrl ?? track.artworkUrl ?? track.id}
            src={track.artworkUrl}
            alt=""
            className="vinyl-sleeve"
            loading="eager"
            animatedSrc={track.animatedArtworkUrl}
            animatedActive={!reduced}
            playing={playing}
          />
        </div>
      </div>
      <button className="corner chrome" onClick={onClose} aria-label="Back to library">
        <ChevronDown />
      </button>
      {children && <div className="vinyl-lyrics">{children}</div>}
      <footer className="vinyl-controls" aria-label="Now playing">
        <div className="vinyl-track identity">
          <h1 title={track.title}>{track.title}</h1>
          <p>{track.artist}</p>
        </div>
        <div className="vinyl-transport chrome">
          {controls}
          <SeekBar />
        </div>
        <div className="vinyl-volume chrome"><Volume /></div>
      </footer>
    </main>
  );
}
