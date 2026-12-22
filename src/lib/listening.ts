export type Listen = { id: string; playedAt: number; listenedMs: number; plays: number };
export type History = Record<string, Listen>;

export function dailyPicks(ids: readonly string[], day: string, history: History) {
  // A repeatable shuffle with room for familiar tracks and less played ones.
  let seed = 17;
  for (const c of day) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0;
  const scored = ids.map((id) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return { id, score: seed / 4294967296, plays: history[id]?.plays ?? 0 };
  });
  const familiar = scored
    .filter((t) => t.plays)
    .sort((a, b) => b.plays - a.plays || a.score - b.score)
    .slice(0, 2);
  const rest = scored.filter((t) => !familiar.includes(t)).sort((a, b) => a.score - b.score);
  return [...familiar, ...rest]
    .slice(0, 8)
    .sort((a, b) => a.score - b.score)
    .map((t) => t.id);
}

export class ListenCounter {
  total = 0;
  qualified = false;
  private wallBudget = 0;
  resetBudget() {
    this.wallBudget = 0;
  }
  sample(positionDelta: number, elapsed: number, duration: number) {
    // Count only plausible forward progress. Seeking and buffering are excluded upstream.
    if (positionDelta <= 0 || positionDelta > elapsed + 350) return 0;
    // Polls and widget events can overlap. Carry a small timing allowance
    // across samples, but never credit more time than actually elapsed.
    this.wallBudget += elapsed;
    const credit = Math.min(this.wallBudget, positionDelta);
    this.wallBudget = Math.min(350, this.wallBudget - credit);
    this.total += credit;
    if (!this.qualified && this.total >= (duration > 0 ? Math.min(30000, duration / 2) : 30000)) {
      this.qualified = true;
      return 1;
    }
    return 0;
  }
}

export function pulseAge(ms: number, beats: number[], bpm?: number | null, offset?: number | null) {
  if (beats.length) {
    let low = 0,
      high = beats.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (beats[mid] <= ms) low = mid + 1;
      else high = mid;
    }
    return low ? ms - beats[low - 1] : Infinity;
  }
  if (!bpm || bpm <= 0 || offset == null || ms < offset) return Infinity;
  return (ms - offset) % (60000 / bpm);
}
