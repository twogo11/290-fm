export function formatTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0:00";
  const totalSeconds = Math.floor(ms / 1_000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function formatRemaining(ms: number): string {
  if (!Number.isFinite(ms)) return "-0:00";
  const remainingSeconds = Math.max(0, Math.ceil(ms / 1_000));
  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;
  return `-${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function formatDurationOrDash(ms: number): string {
  return ms > 0 ? formatTime(ms) : "—";
}
