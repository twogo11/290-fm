"use client";

import type { ComponentProps } from "react";
import { TrackTable } from "@/components/track-table";

type AlbumTracklistProps = Omit<ComponentProps<typeof TrackTable>, "album" | "currentTrackId"> & {
  activeTrackId: string | null;
};

export function AlbumTracklist({ activeTrackId, ...props }: AlbumTracklistProps) {
  return (
    <div className="album-tracklist">
      <TrackTable {...props} album currentTrackId={activeTrackId} />
    </div>
  );
}
