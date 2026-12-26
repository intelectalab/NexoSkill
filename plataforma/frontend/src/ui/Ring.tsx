/** Cuánto lleva, en un anillo con el número dentro. */
export function Ring({
  label,
  percent,
  band = false,
}: {
  label: string;
  percent: number;
  /** Más grande y con los colores de la franja oscura del curso. */
  band?: boolean;
}) {
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className={`relative grid shrink-0 place-items-center font-bold tabular-nums ${band ? 'size-21 text-xl' : 'size-13 text-sm'}`}
    >
      <svg aria-hidden="true" viewBox="0 0 36 36" className="absolute inset-0 -rotate-90">
        <circle
          cx="18"
          cy="18"
          r="15.5"
          className={`fill-none ${band ? 'stroke-hero-ink/25' : 'stroke-line'}`}
          strokeWidth="4"
        />
        <circle
          cx="18"
          cy="18"
          r="15.5"
          pathLength="100"
          className={`fill-none ${band ? 'stroke-accent' : 'stroke-brand'}`}
          strokeWidth="4"
          strokeDasharray={`${String(percent)} 100`}
        />
      </svg>
      {percent}%
    </span>
  );
}
