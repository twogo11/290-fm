/**
 * Authoritative-clock interpolation for lyric timing.
 * SoundCloud's positionMs is the clock source; between widget updates the
 * position is extrapolated with requestAnimationFrame timestamps, and drift is
 * corrected smoothly against each new authoritative sample.
 */

export interface ClockSample {
  positionMs: number;
  /** High-resolution timestamp (performance.now()). */
  nowMs: number;
  isPlaying: boolean;
  isBuffering: boolean;
  trackKey?: string;
  /** True on seek, pause/resume, buffering end or track change: snap immediately. */
  force?: boolean;
}

export interface ClockSyncResult {
  driftMs: number;
  snapped: boolean;
}

export const DRIFT_SNAP_THRESHOLD_MS = 400;
export const DRIFT_CORRECTION_WINDOW_MS = 400;

export class LyricsClock {
  private initialized = false;
  private playing = false;
  private anchorPositionMs = 0;
  private anchorTimeMs = 0;
  private pendingDriftMs = 0;
  private trackKey: string | null = null;

  sync(sample: ClockSample): ClockSyncResult {
    const { positionMs, nowMs, isPlaying, isBuffering, trackKey, force } = sample;
    const frozen = !isPlaying || isBuffering;
    const trackChanged =
      trackKey !== undefined && this.trackKey !== null && trackKey !== this.trackKey;

    if (!this.initialized || force || trackChanged) {
      this.snap(positionMs, nowMs, isPlaying && !isBuffering);
      this.trackKey = trackKey ?? this.trackKey;
      return { driftMs: 0, snapped: true };
    }

    this.trackKey = trackKey ?? this.trackKey;

    if (frozen) {
      // Pause/buffering: freeze on the authoritative position immediately.
      this.snap(positionMs, nowMs, false);
      return { driftMs: 0, snapped: true };
    }

    if (!this.playing) {
      // Resume: start interpolating from the authoritative position.
      this.snap(positionMs, nowMs, true);
      return { driftMs: 0, snapped: true };
    }

    const predicted = this.getPosition(nowMs);
    const driftMs = positionMs - predicted;

    if (Math.abs(driftMs) >= DRIFT_SNAP_THRESHOLD_MS) {
      this.snap(positionMs, nowMs, true);
      return { driftMs, snapped: true };
    }

    // Keep the current interpolated position and converge to the authoritative
    // sample over the correction window instead of jumping on every poll.
    this.anchorPositionMs = predicted;
    this.anchorTimeMs = nowMs;
    this.pendingDriftMs = driftMs;
    this.playing = true;
    return { driftMs, snapped: false };
  }

  /** Immediately jumps the clock to a position (seek, stop, track change). */
  seek(positionMs: number, nowMs: number, isPlaying = false): void {
    this.snap(positionMs, nowMs, isPlaying);
  }

  getPosition(nowMs: number): number {
    if (!this.initialized) return 0;
    if (!this.playing) return this.anchorPositionMs;

    const elapsed = Math.max(0, nowMs - this.anchorTimeMs);
    const correctionProgress = Math.min(1, elapsed / DRIFT_CORRECTION_WINDOW_MS);
    return Math.max(0, this.anchorPositionMs + elapsed + this.pendingDriftMs * correctionProgress);
  }

  isPlaying(): boolean {
    return this.playing;
  }

  private snap(positionMs: number, nowMs: number, playing: boolean): void {
    this.initialized = true;
    this.anchorPositionMs = Math.max(0, positionMs);
    this.anchorTimeMs = nowMs;
    this.pendingDriftMs = 0;
    this.playing = playing;
  }
}
