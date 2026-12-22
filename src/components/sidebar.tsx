"use client";

import type { RefObject } from "react";
import {
  Clock3,
  Disc3,
  Heart,
  Mic2,
  Music2,
  Search,
  X,
  type LucideIcon,
} from "lucide-react";

export type LibraryView = "recent" | "artists" | "albums" | "songs" | "favorites";

const NAV_ITEMS: Array<{ id: LibraryView; label: string; icon: LucideIcon }> = [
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
  onQueryChange,
  searchInputRef,
  totalCount,
  favoritesCount,
}: {
  view: LibraryView;
  onViewChange: (view: LibraryView) => void;
  query: string;
  onQueryChange: (query: string) => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
  totalCount: number;
  favoritesCount: number;
}) {
  const hasQuery = query.trim().length > 0;

  return (
    <aside className="flex h-full w-[236px] shrink-0 flex-col border-r border-white/[0.065] bg-[#101013]">
      <div className="px-4 pb-4 pt-5">
        <button
          type="button"
          onClick={() => onViewChange("recent")}
          aria-label="290 FM — open Recently Added"
          className="flex items-baseline rounded-[5px] outline-none focus-visible:ring-2 focus-visible:ring-[#FA2D48]/70"
        >
          <span className="text-[21px] font-bold leading-none tracking-[-0.045em] text-white">
            290
          </span>
          <span className="ml-1.5 text-[11.5px] font-bold leading-none tracking-[0.12em] text-[#FA2D48]">
            FM
          </span>
        </button>
      </div>

      <div className="px-3">
        <label className="relative block">
          <span className="sr-only">Search library</span>
          <Search
            size={14}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-white/35"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Search"
            spellCheck={false}
            autoComplete="off"
            className="h-9 w-full rounded-[7px] border border-white/[0.07] bg-white/[0.055] pl-8 pr-8 text-[13px] text-white placeholder:text-white/32 outline-none transition-colors focus:border-white/20 focus:bg-white/[0.075] [&::-webkit-search-cancel-button]:hidden"
          />
          {hasQuery ? (
            <button
              type="button"
              onClick={() => {
                onQueryChange("");
                searchInputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-white/40 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X size={13} aria-hidden="true" />
            </button>
          ) : null}
        </label>
      </div>

      <nav
        aria-label="Library"
        className="mt-4 min-h-0 flex-1 overflow-y-auto px-2.5 pb-4"
      >
        <p className="px-2.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-white/30">
          Library
        </p>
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
                  className={`flex h-[34px] w-full items-center gap-2.5 rounded-[6px] px-2.5 text-left text-[13px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#FA2D48]/60 ${
                    active
                      ? "bg-white/[0.085] font-medium text-white"
                      : "text-white/58 hover:bg-white/[0.045] hover:text-white/90"
                  }`}
                >
                  <Icon
                    size={15.5}
                    strokeWidth={1.9}
                    fill={item.id === "favorites" && active ? "currentColor" : "none"}
                    className={active ? "text-[#FA2D48]" : "text-white/42"}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {item.id === "favorites" && favoritesCount > 0 ? (
                    <span className="font-mono text-[10px] tabular-nums text-white/32">
                      {favoritesCount}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="border-t border-white/[0.06] px-4 py-3.5">
        <p className="text-[11px] text-white/32">{totalCount} songs</p>
        <a
          href="https://soundcloud.com"
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-block text-[11px] text-white/36 underline decoration-white/15 underline-offset-2 transition-colors hover:text-white/70"
        >
          Powered by SoundCloud
        </a>
      </div>
    </aside>
  );
}
