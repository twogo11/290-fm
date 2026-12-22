"use client";
import { useEffect, useRef } from "react";
import {
  ArrowDown,
  ArrowUp,
  ListMusic,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useDialog, usePersonal, type Playlist } from "@/lib/personal";
import type { DisplayTrack } from "@/lib/metadata";
import { usePlayerStore } from "@/lib/player/store";
import { TrackArtwork } from "./track-artwork";

function createPlaylistId() {
  // Non-local HTTP origins lack randomUUID but still support getRandomValues.
  return crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join("-");
}

export function PlaylistDialog() {
  const { action, show } = useDialog();
  const { lists, save, remove } = usePersonal();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !action) return;
    el.showModal();
    return () => el.close();
  }, [action]);
  if (!action) return null;
  const list = "list" in action ? action.list : null;
  const trackId = "trackId" in action ? action.trackId : undefined;
  const type = action.type;
  const title = {
    create: "New playlist",
    rename: "Rename playlist",
    delete: "Delete playlist",
    add: "Add to playlist",
  }[type];
  return (
    <dialog ref={ref} aria-label={title} className="playlist-dialog" onCancel={() => show(null)}>
      <div className="row-title">
        <h2>{title}</h2>
        <button aria-label="Cancel" onClick={() => show(null)}>
          <X size={18} />
        </button>
      </div>
      {type === "add" && trackId ? (
        <>
          {lists.map((l) => (
            <button
              className="option"
              key={l.id}
              disabled={l.ids.includes(trackId)}
              onClick={() => {
                save({ ...l, ids: [...l.ids, trackId] });
                show(null);
              }}
            >
              {l.name}
              {l.ids.includes(trackId) ? " · Added" : ""}
            </button>
          ))}
          <button className="option" onClick={() => show({ type: "create", trackId })}>
            <Plus size={16} />
            New playlist
          </button>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (type === "delete" && list) remove(list.id);
            else {
              const name = String(new FormData(e.currentTarget).get("name") || "").trim();
              if (!name) return;
              save({
                id: list?.id ?? createPlaylistId(),
                name,
                ids: list?.ids ?? (trackId ? [trackId] : []),
              });
            }
            show(null);
          }}
        >
          {type === "delete" ? (
            <p>Delete “{list?.name}”? Your songs will stay in the library.</p>
          ) : (
            <input
              name="name"
              autoFocus
              required
              pattern=".*\S.*"
              maxLength={70}
              aria-label="Playlist name"
              placeholder="Playlist name"
              defaultValue={list?.name}
            />
          )}
          <button className="save">
            {type === "delete" ? "Delete" : list ? "Save" : "Create"}
          </button>
        </form>
      )}
    </dialog>
  );
}

export function Collage({ tracks }: { tracks: DisplayTrack[] }) {
  return (
    <span className="collage" data-single={tracks.length < 4}>
      {tracks.length ? (
        tracks
          .filter((t) => t.artworkUrl)
          .concat(tracks.filter((t) => !t.artworkUrl))
          .slice(0, tracks.length < 4 ? 1 : 4)
          .map((t) => (
            <TrackArtwork key={t.id} src={t.artworkUrl} alt="" className="w-full h-full" />
          ))
      ) : (
        <ListMusic />
      )}
    </span>
  );
}

export function ListTools({ list }: { list: Playlist }) {
  const show = useDialog((s) => s.show);
  return (
    <div className="list-tools">
      <button
        aria-label="Rename playlist"
        title="Rename playlist"
        onClick={() => show({ type: "rename", list })}
      >
        <Pencil />
      </button>
      <button
        aria-label="Delete playlist"
        title="Delete playlist"
        onClick={() => show({ type: "delete", list })}
      >
        <Trash2 />
      </button>
    </div>
  );
}

export type MenuFn = (track: DisplayTrack, anchor: DOMRect, ids: string[]) => void;
export function SongRows({
  tracks,
  menu,
  list,
  ready,
}: {
  tracks: DisplayTrack[];
  menu: MenuFn;
  list?: Playlist;
  ready: boolean;
}) {
  const play = usePlayerStore((s) => s.playTrackId);
  const current = usePlayerStore((s) => (s.isPlaying ? s.tracks[s.currentIndex]?.id : null));
  const save = usePersonal((s) => s.save);
  const ids = tracks.map((t) => t.id);
  function move(index: number, delta: number) {
    if (!list) return;
    const next = ids.slice();
    const [id] = next.splice(index, 1);
    if (delta) next.splice(index + delta, 0, id);
    save({ ...list, ids: next });
  }
  return (
    <div className="song-rows">
      {tracks.map((t, i) => (
        <div
          key={t.id}
          className="song-row"
          data-playing={current === t.id}
          onContextMenu={(e) => {
            e.preventDefault();
            menu(t, new DOMRect(e.clientX, e.clientY), ids);
          }}
        >
          <button
            className="song-title"
            disabled={!ready}
            onClick={() => play(t.id, ids)}
            title={t.title}
          >
            <TrackArtwork src={t.artworkUrl} alt="" className="song-thumb" />
            <span>
              <strong>{t.title}</strong>
              <small>{t.artist}</small>
            </span>
          </button>
          {list && (
            <div className="list-tools">
              <button aria-label="Move up" disabled={!i} onClick={() => move(i, -1)}>
                <ArrowUp />
              </button>
              <button
                aria-label="Move down"
                disabled={i === tracks.length - 1}
                onClick={() => move(i, 1)}
              >
                <ArrowDown />
              </button>
              <button
                aria-label="Remove from playlist"
                title="Remove from playlist"
                onClick={() => move(i, 0)}
              >
                <X />
              </button>
            </div>
          )}
          <button
            className="row-menu"
            aria-label={"More options for " + t.title}
            onClick={(e) => menu(t, e.currentTarget.getBoundingClientRect(), ids)}
          >
            <MoreHorizontal size={17} />
          </button>
        </div>
      ))}
    </div>
  );
}
