"use client";

import { usePersonal, useDialog } from "@/lib/personal";
import { useDisplayTracks } from "@/lib/metadata";
import { Collage } from "./playlists";
import { selectTracks } from "./home";
import { Clock3, Disc3, Heart, Mic2, Music2, House, Plus, type LucideIcon } from "lucide-react";

export type LibraryView = "home" | "list" | "recent" | "artists" | "albums" | "songs" | "favorites";

const NAV_ITEMS: Array<{ id: LibraryView; label: string; icon: LucideIcon }> = [
  { id: "home", label: "Home", icon: House },
  { id: "recent", label: "Recently Added", icon: Clock3 },
  { id: "artists", label: "Artists", icon: Mic2 },
  { id: "albums", label: "Albums", icon: Disc3 },
  { id: "songs", label: "Songs", icon: Music2 },
  { id: "favorites", label: "Favorites", icon: Heart },
];

export function Sidebar({
  view,
  onViewChange,
  query,
  selected,
  open,
  totalCount,
  favoritesCount,
}: {
  view: LibraryView;
  onViewChange: (view: LibraryView) => void;
  query: string;
  selected: string;
  open: (id: string) => void;
  totalCount: number;
  favoritesCount: number;
}) {
  const lists = usePersonal((s) => s.lists);
  const tracks = useDisplayTracks();
  const hasQuery = query.trim().length > 0;

  return (
    <aside className="sidebar">
      <button className="brand" onClick={() => onViewChange("home")} aria-label="290 FM Home">
        290 <span>FM</span>
      </button>
      <nav aria-label="Library" className="min-h-0 flex-1 overflow-y-auto">
        <ul className="space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = !hasQuery && view === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onViewChange(item.id)}
                  aria-current={active ? "page" : undefined}
                  className={`flex h-[42px] w-full items-center gap-2.5 rounded-[6px] px-2.5 text-left text-[14px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#FA2D48]/60 ${
                    active
                      ? "bg-white/[0.085] font-medium text-white"
                      : "text-white/75 hover:bg-white/[0.045] hover:text-white/90"
                  }`}
                >
                  <Icon
                    size={18}
                    strokeWidth={1.9}
                    fill={item.id === "favorites" && active ? "currentColor" : "none"}
                    className={active ? "text-[#FA2D48]" : "text-white/65"}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {item.id === "favorites" && favoritesCount > 0 ? (
                    <span className="font-mono text-[10px] tabular-nums text-white/55">
                      {favoritesCount}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="my-lists">
          <div className="row-title">
            My Playlists
            <button
              title="New playlist"
              aria-label="New playlist"
              onClick={() => useDialog.getState().show({ type: "create" })}
            >
              <Plus size={18} />
            </button>
          </div>
          {lists.map((l) => (
            <button
              key={l.id}
              className="nav-list"
              onClick={() => open(l.id)}
              aria-current={!hasQuery && view === "list" && selected === l.id ? "page" : undefined}
            >
              <Collage tracks={selectTracks(tracks, l.ids)} />
              <span className="truncate">{l.name}</span>
            </button>
          ))}
          {!lists.length && (
            <button
              className="new-list"
              onClick={() => useDialog.getState().show({ type: "create" })}
            >
              Create a playlist
            </button>
          )}
        </div>
      </nav>

      <div className="border-t border-white/[0.06] px-4 py-3.5">
        <p className="text-[11px] text-white/55">{totalCount} songs</p>
        <a
          href="https://soundcloud.com"
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-block text-[11px] text-white/60 underline decoration-white/15 underline-offset-2 transition-colors hover:text-white/70"
        >
          Powered by SoundCloud
        </a>
      </div>
    </aside>
  );
}
