"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ChevronLeft,
  Disc3,
  Heart,
  Mic2,
  Play,
  Search,
  Shuffle,
  type LucideIcon,
} from "lucide-react";
import type { DisplayTrack } from "@/lib/metadata";
import { useDisplayTracks } from "@/lib/metadata";
import {
  ALBUMS,
  CATALOG_PLAYBACK_CONTEXT,
  getAlbum,
  type PlaybackContext,
} from "@/lib/albums";
import { useCurrentTrackId } from "@/lib/player/use-current-track";
import { usePlayerStore } from "@/lib/player/store";
import { Sidebar, type LibraryView } from "@/components/sidebar";
import { TrackArtwork } from "@/components/track-artwork";
import { TrackContextMenu } from "@/components/track-context-menu";
import { Home, selectTracks, mixes } from "./home";
import { ListTools, SongRows } from "./playlists";
import { usePersonal } from "@/lib/personal";
import { TrackGrid } from "@/components/track-grid";
import { TrackTable } from "@/components/track-table";
import { AlbumLibrary } from "@/components/album-library";
import { AlbumDetail } from "@/components/album-detail";

interface MenuState {
  track: DisplayTrack;
  anchor: DOMRect;
  contextIds: string[];
  playbackContext: PlaybackContext;
}

function EmptyState({
  icon: Icon,
  title,
  description,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[10px] border border-white/[0.06] bg-white/[0.018] px-6 py-20 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/[0.055] text-white/38">
        <Icon size={20} strokeWidth={1.7} aria-hidden="true" />
      </div>
      <h2 className="mt-4 text-[15px] font-semibold text-white/86">{title}</h2>
      {description ? (
        <p className="mt-1.5 max-w-sm text-[12.5px] leading-relaxed text-white/42">{description}</p>
      ) : null}
    </div>
  );
}

function LibraryHeader({
  title,
  subtitle,
  backLabel,
  onBack,
  actions,
}: {
  title: string;
  subtitle?: string;
  backLabel?: string;
  onBack?: () => void;
  actions?: ReactNode;
}) {
  return (
    <header className="relative z-20 flex min-h-[68px] shrink-0 items-center justify-between gap-5 border-b border-white/[0.055] px-8 py-3">
      <div className="min-w-0">
        {backLabel && onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="mb-0.5 inline-flex items-center gap-0.5 rounded-[4px] text-[11.5px] font-medium text-white/42 transition-colors hover:text-white/80 outline-none focus-visible:ring-2 focus-visible:ring-[#FA2D48]/60"
          >
            <ChevronLeft size={13} aria-hidden="true" />
            {backLabel}
          </button>
        ) : null}
        <h1
          className="truncate text-[22px] font-bold leading-[1.2] tracking-[-0.025em] text-white"
          title={title}
        >
          {title}
        </h1>
        {subtitle ? <p className="mt-0.5 truncate text-[12px] text-white/42">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </header>
  );
}

function readAlbumIdFromHash(): string | null {
  const match = window.location.hash.match(/^#album\/([^/]+)$/);
  if (!match) return null;
  try {
    const albumId = decodeURIComponent(match[1]);
    return getAlbum(albumId) ? albumId : null;
  } catch {
    return null;
  }
}

function clearAlbumHash(): void {
  if (!window.location.hash.startsWith("#album/")) return;
  window.history.replaceState(
    { ...window.history.state, albumDetailId: null },
    "",
    window.location.pathname + window.location.search,
  );
}

export function LibraryWorkspace({ libraryReady }: { libraryReady: boolean }) {
  const [view, setView] = useState<LibraryView>("home");
  const [selected, setSelected] = useState("");
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);
  const lists = usePersonal((s) => s.lists);
  const userList = lists.find((l) => l.id === selected);
  const collection = userList ?? mixes.find((l) => l.id === selected);
  const [query, setQuery] = useState("");
  const [selectedArtist, setSelectedArtist] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const savedAlbumScrollRef = useRef(0);
  const suspendedHash = useRef<string | null>(null);
  const restoreAlbumScrollRef = useRef(false);
  const tracks = useDisplayTracks();

  const favoriteIds = usePlayerStore((state) => state.favorites);
  const favorites = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const currentTrackId = useCurrentTrackId();
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const activePlaybackContext = usePlayerStore((state) => state.playbackContext);

  const playAll = usePlayerStore((state) => state.playAll);
  const shuffleAll = usePlayerStore((state) => state.shuffleAll);
  const playTrackId = usePlayerStore((state) => state.playTrackId);
  const toggleFavorite = usePlayerStore((state) => state.toggleFavorite);
  const toggle = usePlayerStore((state) => state.toggle);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        !document.querySelector("dialog[open]") &&
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const normalizedQuery = query.trim().toLowerCase();
  const isSearching = normalizedQuery.length > 0;

  // Album browsing uses history entries only for the library/detail pair so
  // browser back and forward work without changing the playback architecture.
  useEffect(() => {
    const handlePopState = () => {
      const albumId = readAlbumIdFromHash();
      if (albumId) {
        setView("albums");
        setSelectedAlbumId(albumId);
        setSelectedArtist(null);
        setQuery("");
        setMenu(null);
        restoreAlbumScrollRef.current = false;
        return;
      }
      setSelectedAlbumId((current) => {
        if (!current) return current;
        restoreAlbumScrollRef.current = true;
        return null;
      });
    };

    window.addEventListener("popstate", handlePopState);

    // Defer a direct album link until after hydration so the first client
    // render matches the server markup, then give it a real library entry.
    const frame = window.requestAnimationFrame(() => {
      if (suspendedHash.current !== null) {
        if (suspendedHash.current !== location.hash) handlePopState();
        return;
      }
      suspendedHash.current = location.hash;
      const initialAlbumId = readAlbumIdFromHash();
      if (!initialAlbumId) return;
      const baseUrl = window.location.pathname + window.location.search;
      window.history.replaceState(
        { ...window.history.state, albumDetailId: null },
        "",
        baseUrl,
      );
      window.history.pushState(
        { ...window.history.state, albumDetailId: initialAlbumId },
        "",
        `#album/${encodeURIComponent(initialAlbumId)}`,
      );
      setView("albums");
      setSelectedAlbumId(initialAlbumId);
    });

    return () => {
      if (suspendedHash.current !== null) suspendedHash.current = location.hash;
      window.cancelAnimationFrame(frame);
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);

  useLayoutEffect(() => {
    if (
      view === "albums" &&
      !selectedAlbumId &&
      !isSearching &&
      restoreAlbumScrollRef.current &&
      scrollRef.current
    ) {
      restoreAlbumScrollRef.current = false;
      scrollRef.current.scrollTop = savedAlbumScrollRef.current;
    }
  }, [view, selectedAlbumId, isSearching]);

  const albumGroups = useMemo(() => {
    const byId = new Map(tracks.map((track) => [track.id, track]));
    return ALBUMS.map((album) => {
      const albumTracks: DisplayTrack[] = [];
      for (const reference of album.tracks) {
        const track = byId.get(reference.trackId);
        if (!track) continue;
        albumTracks.push({
          ...track,
          title: reference.title?.trim() || track.title,
          artist: album.artist,
          album: album.title,
        });
      }
      return { album, tracks: albumTracks };
    }).filter((group) => group.tracks.length > 0);
  }, [tracks]);

  const selectedAlbumGroup = selectedAlbumId
    ? albumGroups.find((group) => group.album.id === selectedAlbumId) ?? null
    : null;

  const albumSearchText = useMemo(() => {
    const byTrackId = new Map<string, string>();
    for (const { album, tracks: albumTracks } of albumGroups) {
      for (const track of albumTracks) {
        const previous = byTrackId.get(track.id) ?? "";
        byTrackId.set(
          track.id,
          `${previous} ${album.title} ${album.artist} ${track.title}`.trim(),
        );
      }
    }
    return byTrackId;
  }, [albumGroups]);

  const searchResults = useMemo(() => {
    if (!isSearching) return [];
    return tracks.filter((track) => {
      const haystack =
        `${track.title} ${track.artist} ${track.album ?? ""} ${albumSearchText.get(track.id) ?? ""} ${track.id}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [tracks, albumSearchText, normalizedQuery, isSearching]);

  const artistGroups = useMemo(() => {
    const groups = new Map<string, DisplayTrack[]>();
    for (const track of tracks) {
      const list = groups.get(track.artist);
      if (list) list.push(track);
      else groups.set(track.artist, [track]);
    }
    return Array.from(groups.entries())
      .map(([artist, artistTracks]) => ({ artist, tracks: artistTracks }))
      .sort((a, b) => b.tracks.length - a.tracks.length || a.artist.localeCompare(b.artist));
  }, [tracks]);

  const favoriteTracks = useMemo(
    () => tracks.filter((track) => favorites.has(track.id)),
    [tracks, favorites],
  );

  const selectedArtistTracks = useMemo(
    () => (selectedArtist ? tracks.filter((track) => track.artist === selectedArtist) : []),
    [tracks, selectedArtist],
  );

  const visibleTracks = useMemo(() => {
    if (isSearching) return searchResults;
    if (view === "recent" || view === "songs") return tracks;
    if (view === "favorites") return favoriteTracks;
    if (view === "artists" && selectedArtist) return selectedArtistTracks;
    return [];
  }, [
    isSearching,
    searchResults,
    view,
    tracks,
    favoriteTracks,
    selectedArtist,
    selectedArtistTracks,
  ]);

  const visibleIds = useMemo(() => visibleTracks.map((track) => track.id), [visibleTracks]);

  const handleViewChange = useCallback((nextView: LibraryView) => {
    setView(nextView);
    setSelectedArtist(null);
    setSelectedAlbumId(null);
    setQuery("");
    setMenu(null);
    savedAlbumScrollRef.current = 0;
    restoreAlbumScrollRef.current = false;
    clearAlbumHash();
  }, []);

  function open(id: string) {
    setSelected(id);
    handleViewChange("list");
  }

  const openAlbum = useCallback((albumId: string) => {
    const album = getAlbum(albumId);
    if (!album) return;
    savedAlbumScrollRef.current = scrollRef.current?.scrollTop ?? 0;
    restoreAlbumScrollRef.current = false;
    setView("albums");
    setSelectedAlbumId(album.id);
    setQuery("");
    setSelectedArtist(null);
    setMenu(null);
    const hash = `#album/${encodeURIComponent(album.id)}`;
    if (
      window.location.hash !== hash ||
      window.history.state?.albumDetailId !== album.id
    ) {
      window.history.pushState(
        { ...window.history.state, albumDetailId: album.id },
        "",
        hash,
      );
    }
  }, []);

  const closeAlbum = useCallback(() => {
    if (!selectedAlbumId) return;
    if (window.history.state?.albumDetailId === selectedAlbumId) {
      window.history.back();
      return;
    }
    restoreAlbumScrollRef.current = true;
    clearAlbumHash();
    setSelectedAlbumId(null);
  }, [selectedAlbumId]);

  const handleQueryChange = useCallback((nextQuery: string) => {
    setQuery(nextQuery);
    setSelectedArtist(null);
    setMenu(null);
  }, []);

  const openMenu = useCallback(
    (
      track: DisplayTrack,
      anchor: DOMRect,
      contextIds: string[] = visibleIds,
      playbackContext: PlaybackContext = CATALOG_PLAYBACK_CONTEXT,
    ) => {
      setMenu({ track, anchor, contextIds, playbackContext });
    },
    [visibleIds],
  );

  const closeMenu = useCallback(() => setMenu(null), []);

  const playShuffleActions = (tracksForAction: DisplayTrack[]) => {
    if (tracksForAction.length === 0) return;
    const ids = tracksForAction.map((track) => track.id);
    return (
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => playAll(ids)}
          disabled={!libraryReady}
          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#FA2D48] px-3.5 text-[12.5px] font-semibold text-white transition-colors outline-none hover:bg-[#ff4058] focus-visible:ring-2 focus-visible:ring-white/50 disabled:cursor-wait disabled:opacity-45"
        >
          <Play size={13} fill="currentColor" aria-hidden="true" />
          Play All
        </button>
        <button
          type="button"
          onClick={() => shuffleAll(ids)}
          disabled={!libraryReady}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/[0.09] bg-white/[0.05] px-3.5 text-[12.5px] font-semibold text-white/86 transition-colors outline-none hover:border-white/[0.16] hover:bg-white/[0.085] hover:text-white focus-visible:ring-2 focus-visible:ring-white/30 disabled:cursor-wait disabled:opacity-45"
        >
          <Shuffle size={13} aria-hidden="true" />
          Shuffle All
        </button>
      </div>
    );
  };

  const grid = (
    tracksForGrid: DisplayTrack[],
    contextIds: string[] = visibleIds,
    playbackContext: PlaybackContext = CATALOG_PLAYBACK_CONTEXT,
  ) => (
    <TrackGrid
      tracks={tracksForGrid}
      currentTrackId={currentTrackId}
      isPlaying={isPlaying}
      favorites={favorites}
      libraryReady={libraryReady}
      onPlay={(trackId) => playTrackId(trackId, contextIds, playbackContext)}
      onToggleFavorite={toggleFavorite}
      onOpenMenu={(track, anchor) =>
        openMenu(track, anchor, contextIds, playbackContext)
      }
    />
  );

  let header: ReactNode;
  let content: ReactNode;

  if (isSearching) {
    const count = searchResults.length;
    header = (
      <LibraryHeader
        title="Search"
        subtitle={`${count} ${count === 1 ? "result" : "results"} for “${query.trim()}”`}
        actions={playShuffleActions(searchResults)}
      />
    );
    content =
      count > 0 ? (
        grid(searchResults)
      ) : (
        <EmptyState
          icon={Search}
          title="No results"
          description="Try a different title or artist."
        />
      );
  } else if (view === "home" || (view === "list" && !collection)) {
    header = null;
    content = <Home tracks={tracks} ready={libraryReady} menu={openMenu} open={open} />;
  } else if (view === "list" && collection) {
    const songs = selectTracks(tracks, collection.ids);
    header = (
      <LibraryHeader
        title={collection.name}
        backLabel="Home"
        onBack={() => handleViewChange("home")}
        subtitle={songs.length + (songs.length === 1 ? " song" : " songs")}
        actions={
          <div className="flex gap-3">
            {userList && <ListTools list={userList} />}
            {playShuffleActions(songs)}
          </div>
        }
      />
    );
    content = songs.length ? (
      <SongRows tracks={songs} list={userList} menu={openMenu} ready={libraryReady} />
    ) : (
      <EmptyState
        title="Your playlist is empty"
        icon={Disc3}
        description="Open a song’s menu and choose Add to playlist."
      />
    );
  } else if (view === "recent") {
    header = (
      <LibraryHeader
        title="Recently Added"
        subtitle={`${tracks.length} songs`}
        actions={playShuffleActions(tracks)}
      />
    );
    content = grid(tracks);
  } else if (view === "songs") {
    header = (
      <LibraryHeader
        title="Songs"
        subtitle={`${tracks.length} songs`}
        actions={playShuffleActions(tracks)}
      />
    );
    content = (
      <TrackTable
        tracks={tracks}
        currentTrackId={currentTrackId}
        isPlaying={isPlaying}
        favorites={favorites}
        libraryReady={libraryReady}
        onPlay={(trackId) => playTrackId(trackId, visibleIds)}
        onToggleFavorite={toggleFavorite}
        onOpenMenu={(track, anchor) => openMenu(track, anchor, visibleIds)}
      />
    );
  } else if (view === "favorites") {
    header = (
      <LibraryHeader
        title="Favorites"
        subtitle={`${favoriteTracks.length} ${favoriteTracks.length === 1 ? "song" : "songs"}`}
        actions={playShuffleActions(favoriteTracks)}
      />
    );
    content =
      favoriteTracks.length > 0 ? (
        grid(favoriteTracks)
      ) : (
        <EmptyState
          icon={Heart}
          title="No favorites yet"
          description="Tracks you favorite will appear here."
        />
      );
  } else if (view === "artists") {
    if (selectedArtist) {
      header = (
        <LibraryHeader
          title={selectedArtist}
          subtitle={`${selectedArtistTracks.length} ${selectedArtistTracks.length === 1 ? "song" : "songs"}`}
          backLabel="Artists"
          onBack={() => setSelectedArtist(null)}
          actions={playShuffleActions(selectedArtistTracks)}
        />
      );
      content = grid(selectedArtistTracks, visibleIds);
    } else {
      header = (
        <LibraryHeader
          title="Artists"
          subtitle={`${artistGroups.length} ${artistGroups.length === 1 ? "artist" : "artists"}`}
        />
      );
      content =
        artistGroups.length > 0 ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-x-4 gap-y-7">
            {artistGroups.map((group) => (
              <button
                key={group.artist}
                type="button"
                onClick={() => setSelectedArtist(group.artist)}
                className="group flex min-w-0 flex-col items-center rounded-[10px] p-3 text-center outline-none transition-colors hover:bg-white/[0.035] focus-visible:bg-white/[0.05]"
              >
                <div className="aspect-square w-full max-w-[132px] overflow-hidden rounded-full bg-[#1c1c21] shadow-[0_14px_34px_rgba(0,0,0,0.35)] ring-1 ring-white/[0.08]">
                  <TrackArtwork
                    src={group.tracks[0]?.artworkUrl ?? null}
                    alt={`${group.artist} artwork`}
                    className="h-full w-full transition-transform duration-500 ease-out group-hover:scale-[1.035]"
                    iconClassName="h-8 w-8"
                  />
                </div>
                <span
                  className="mt-3 w-full truncate text-[13.5px] font-semibold text-white/90 transition-colors group-hover:text-white"
                  title={group.artist}
                >
                  {group.artist}
                </span>
                <span className="mt-0.5 text-[11.5px] text-white/40">
                  {group.tracks.length} {group.tracks.length === 1 ? "song" : "songs"}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <EmptyState icon={Mic2} title="No artists yet" />
        );
    }
  } else if (view === "albums" && selectedAlbumGroup) {
    const { album, tracks: albumTracks } = selectedAlbumGroup;
    const groupIds = albumTracks.map((track) => track.id);
    const albumContext: PlaybackContext = {
      type: "album",
      albumId: album.id,
    };
    const isAlbumContext =
      activePlaybackContext.type === "album" &&
      activePlaybackContext.albumId === album.id;

    header = null;
    content = (
      <AlbumDetail
        album={album}
        tracks={albumTracks}
        currentTrackId={currentTrackId}
        isPlaying={isPlaying}
        isAlbumContext={isAlbumContext}
        favorites={favorites}
        libraryReady={libraryReady}
        onBack={closeAlbum}
        onPlayPause={() => {
          if (isAlbumContext) toggle();
          else playAll(groupIds, albumContext);
        }}
        onShuffle={() => shuffleAll(groupIds, albumContext)}
        onPlayTrack={(trackId) => playTrackId(trackId, groupIds, albumContext)}
        onToggleFavorite={toggleFavorite}
        onOpenMenu={(track, anchor) =>
          openMenu(track, anchor, groupIds, albumContext)
        }
      />
    );
  } else {
    header = (
      <LibraryHeader
        title="Albums"
        subtitle={`${albumGroups.length} ${albumGroups.length === 1 ? "album" : "albums"}`}
      />
    );
    content =
      albumGroups.length > 0 ? (
        <AlbumLibrary albums={albumGroups} onOpenAlbum={openAlbum} />
      ) : (
        <EmptyState
          icon={Disc3}
          title="No albums"
          description="Albums appear when album metadata is configured for catalog tracks."
        />
      );
  }

  return (
    <>
      <div className="flex h-full min-h-0 w-full">
        <Sidebar
          view={view === "list" && !collection ? "home" : view}
          onViewChange={handleViewChange}
          query={query}
          selected={selected}
          open={open}
          totalCount={tracks.length}
          favoritesCount={favoriteTracks.length}
        />

        <main className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[320px] bg-[radial-gradient(900px_280px_at_28%_-20%,rgba(255,255,255,0.045),transparent_70%)]"
          />
          <div className="relative z-10 flex min-h-0 flex-1 flex-col">
            <label className="library-search">
              <Search size={17} />
              <input
                type="search"
                placeholder="Search songs, albums, artists"
                aria-label="Search library"
                ref={searchInputRef}
                value={query}
                onChange={(e) => handleQueryChange(e.target.value)}
              />
              {!query && <kbd>Ctrl K</kbd>}
            </label>
            {header}
            <div
              key={`${view}:${selected}:${selectedAlbumId ?? ""}:${isSearching ? "search" : "browse"}:${selectedArtist ?? ""}`}
              ref={scrollRef}
              className="library-scroll min-h-0 flex-1 overflow-y-auto px-8 pb-12 pt-6"
            >
              {content}
            </div>
          </div>
        </main>
      </div>

      {menu ? (
        <TrackContextMenu
          track={menu.track}
          anchor={menu.anchor}
          isFavorite={favorites.has(menu.track.id)}
          onPlay={() =>
            playTrackId(menu.track.id, menu.contextIds, menu.playbackContext)
          }
          onClose={closeMenu}
        />
      ) : null}
    </>
  );
}
