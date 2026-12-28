"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { CATALOG_IDS, isCatalogTrackId } from "./catalog";
import { dailyPicks, ListenCounter, type History } from "./listening";
import { usePlayerStore } from "./player/store";

export type Playlist = { id: string; name: string; ids: string[] };
export const modes = ["Ambient", "KINETIC", "Vinyl"] as const;
type Preferences = { mode: (typeof modes)[number]; intensity: number; reduced: boolean };
type Personal = Preferences & {
  history: History;
  lists: Playlist[];
  day: string;
  daily: string[];
  save: (list: Playlist) => void;
  remove: (id: string) => void;
  configure: (prefs: Partial<Preferences>) => void;
};

export const usePersonal = create<Personal>()(
  persist(
    (set) => ({
      history: {},
      lists: [],
      day: "",
      daily: [],
      mode: "Ambient",
      intensity: 55,
      reduced: false,
      save: (list) =>
        set((s) => ({
          lists: s.lists.some((l) => l.id === list.id)
            ? s.lists.map((l) => (l.id === list.id ? list : l))
            : [...s.lists, list],
        })),
      remove: (id) => set((s) => ({ lists: s.lists.filter((l) => l.id !== id) })),
      configure: (prefs) => set(prefs),
    }),
    {
      name: "290fm-personal-v1",
      skipHydration: true,
      merge(saved, current) {
        const prefs = saved as Partial<Personal> | undefined;
        const mode = modes.find((option) => option === prefs?.mode) ?? "Ambient";
        return { ...current, ...prefs, mode };
      },
    },
  ),
);

type Action =
  | { type: "create" | "add"; trackId?: string }
  | { type: "rename" | "delete"; list: Playlist };
export const useDialog = create<{ action: Action | null; show: (action: Action | null) => void }>(
  (set) => ({
    action: null,
    show: (action) => set({ action }),
  }),
);

function updateDay() {
  const day = new Date().toDateString();
  const s = usePersonal.getState();
  if (day !== s.day || s.daily.some((id) => !isCatalogTrackId(id))) {
    usePersonal.setState({ day, daily: dailyPicks(CATALOG_IDS, day, s.history) });
  }
}

export function watchListening() {
  void usePersonal.persist.rehydrate();
  updateDay();
  const timer = setInterval(updateDay, 30000);
  let counter = new ListenCounter();
  let last = performance.now();
  let pending = 0;
  let plays = 0;
  let current = "";
  function flush() {
    if (!pending || !current) return;
    const history = usePersonal.getState().history;
    const old = history[current];
    usePersonal.setState({
      history: {
        ...history,
        [current]: {
          id: current,
          playedAt: Date.now(),
          listenedMs: Math.round((old?.listenedMs ?? 0) + pending),
          plays: (old?.plays ?? 0) + plays,
        },
      },
    });
    pending = plays = 0;
  }
  const unsubscribe = usePlayerStore.subscribe((s, prev) => {
    const id = s.tracks[s.currentIndex]?.id ?? "";
    const reset = id !== current || s.playSession !== prev.playSession;
    const now = performance.now();
    if (
      reset ||
      !s.isPlaying ||
      s.isBuffering ||
      s.isLoading ||
      s.error ||
      !prev.isPlaying ||
      prev.isBuffering ||
      s.timelineVersion !== prev.timelineVersion
    ) {
      flush();
      if (reset) counter = new ListenCounter();
      else counter.resetBudget();
      current = id;
      last = now;
      return;
    }
    if (s.positionMs === prev.positionMs) return;
    const before = counter.total;
    plays += counter.sample(s.positionMs - prev.positionMs, now - last, s.durationMs);
    last = now;
    pending += counter.total - before;
    if (plays || pending >= 5000 || (before === 0 && pending)) flush();
  });
  window.addEventListener("pagehide", flush);
  return () => {
    flush();
    clearInterval(timer);
    unsubscribe();
    window.removeEventListener("pagehide", flush);
  };
}
