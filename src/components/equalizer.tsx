export function Equalizer({
  playing,
  className = "",
}: {
  playing: boolean;
  className?: string;
}) {
  return (
    <span
      className={`equalizer ${className}`}
      data-playing={playing ? "true" : "false"}
      aria-hidden="true"
    >
      <span className="equalizer-bar" />
      <span className="equalizer-bar" />
      <span className="equalizer-bar" />
    </span>
  );
}
