import type { PersistStorage, StorageValue } from "zustand/middleware";

const RESUME_INTERVAL_MS = 5_000;

// Zustand calls setItem on every set, even when partialize returns identical data.
// Compare immutable queue/favorite references before touching JSON or localStorage.
export function playerStorage<T extends { lastPositionMs: number }>(playing: () => boolean) {
  let saved: T | undefined;
  let pending: StorageValue<T> | undefined;
  let key = "";
  let nextWrite = 0;
  let readable = false;

  function flush() {
    if (!pending || !readable) return;
    if (saved) {
      const snapshot = pending.state;
      const keys = Object.keys(snapshot) as (keyof T)[];
      if (keys.every((field) => snapshot[field] === saved?.[field])) {
        pending = undefined;
        return;
      }
    }
    nextWrite = Date.now() + RESUME_INTERVAL_MS;
    try {
      localStorage.setItem(key, JSON.stringify(pending));
      saved = pending.state;
      pending = undefined;
    } catch {
      // Keep the pending snapshot for the next checkpoint or pagehide.
    }
  }

  const storage: PersistStorage<T> = {
    getItem(name) {
      readable = false;
      try {
        const raw = localStorage.getItem(name);
        const value = raw ? JSON.parse(raw) : null;
        readable = true;
        return value;
      } catch {
        // Never overwrite a saved queue we couldn't read.
        return null;
      }
    },
    setItem(name, value) {
      if (!readable) return;
      key = name;
      const state = value.state;
      const previous = pending?.state ?? saved;
      let important = !previous;
      if (previous) {
        for (const field in state) {
          if (field !== "lastPositionMs" && state[field] !== previous[field]) {
            important = true;
            break;
          }
        }
      }
      if (!important && !pending && previous?.lastPositionMs === state.lastPositionMs) return;
      pending = value;
      if (important || Date.now() >= nextWrite || !playing()) flush();
    },
    removeItem(name) {
      pending = saved = undefined;
      try { localStorage.removeItem(name); } catch { /* Storage may be disabled. */ }
    },
  };
  return { storage, flush };
}
