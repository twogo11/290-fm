"use client";
import { Plus, Play } from "lucide-react";
import type { DisplayTrack } from "@/lib/metadata";
import { CATALOG } from "@/lib/catalog";
import { usePersonal, useDialog, type Playlist } from "@/lib/personal";
import { usePlayerStore } from "@/lib/player/store";
import { Collage, SongRows, type MenuFn } from "./playlists";
import source from "../../data/mixes.json";

const groups = new Map(source.map((m) => [m.name, new Set(m.ids)]));
for (const track of CATALOG) {
  for (const name of track.playlists ?? []) {
    if (!groups.has(name)) groups.set(name, new Set());
    groups.get(name)!.add(track.id);
  }
}
export const mixes: Playlist[] = Array.from(groups, ([name, ids]) => ({
  name,
  id: "mix:" + name,
  ids: [...ids],
}));

export function selectTracks(tracks: DisplayTrack[], ids: string[]) {
  const byId = new Map(tracks.map((t) => [t.id, t]));
  return ids.map((id) => byId.get(id)).filter((t): t is DisplayTrack => !!t);
}

export function Home({
  tracks,
  ready,
  menu,
  open,
}: {
  tracks: DisplayTrack[];
  ready: boolean;
  menu: MenuFn;
  open: (id: string) => void;
}) {
  const daily = usePersonal((s) => s.daily);
  const history = usePersonal((s) => s.history);
  const lists = usePersonal((s) => s.lists);
  const playAll = usePlayerStore((s) => s.playAll);
  const recent = Object.values(history).sort((a, b) => b.playedAt - a.playedAt);
  const repeat = recent.filter((r) => r.plays > 0).sort((a, b) => b.plays - a.plays);
  function shelf(items: Playlist[]) {
    return (
      <div className="mixes">
        {items.map((m) => {
          const songs = selectTracks(tracks, m.ids);
          return (
            <article key={m.id}>
              <button className="collection" onClick={() => open(m.id)}>
                <Collage tracks={songs} />
                <strong>{m.name}</strong>
                <small>
                  {songs.length} {songs.length === 1 ? "song" : "songs"}
                </small>
              </button>
              {songs.length > 0 && (
                <button
                  className="mix-play"
                  aria-label={"Play " + m.name}
                  disabled={!ready}
                  onClick={() => playAll(songs.map((t) => t.id))}
                >
                  <Play size={18} fill="currentColor" />
                </button>
              )}
            </article>
          );
        })}
      </div>
    );
  }
  return (
    <div className="home">
      <section className="today">
        <div className="row-title">
          <h1>Recommended for Today</h1>
          <button
            className="play-picks"
            onClick={() => playAll(daily)}
            disabled={!ready || !daily.length}
          >
            <Play size={14} fill="currentColor" />
            Play all
          </button>
        </div>
        <SongRows tracks={selectTracks(tracks, daily)} ready={ready} menu={menu} />
      </section>
      <section>
        <h2>Made for You</h2>
        {shelf(mixes)}
      </section>
      <div className="history">
        <section>
          <h2>Recently Played</h2>
          {recent.length ? (
            <SongRows
              tracks={selectTracks(
                tracks,
                recent.slice(0, 6).map((r) => r.id),
              )}
              ready={ready}
              menu={menu}
            />
          ) : (
            <p>Play a song to start your listening history.</p>
          )}
        </section>
        <section>
          <h2>On Repeat</h2>
          {repeat.length ? (
            <SongRows
              tracks={selectTracks(
                tracks,
                repeat.slice(0, 6).map((r) => r.id),
              )}
              ready={ready}
              menu={menu}
            />
          ) : (
            <p>Your most-played songs will appear here.</p>
          )}
        </section>
      </div>
      <section>
        <div className="row-title">
          <h2>My Playlists</h2>
          <button
            className="play-picks"
            onClick={() => useDialog.getState().show({ type: "create" })}
          >
            <Plus size={16} />
            New playlist
          </button>
        </div>
        {lists.length ? shelf(lists) : <p>Use a song’s menu to add it to a playlist.</p>}
      </section>
    </div>
  );
}
