/** Cuánto lleva, en un anillo con el número dentro. */
export function Ring({ label, percent }: { label: string; percent: number }) {
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className="relative grid size-13 shrink-0 place-items-center text-sm font-bold tabular-nums"
    >
      <svg aria-hidden="true" viewBox="0 0 36 36" className="absolute inset-0 -rotate-90">
        <circle cx="18" cy="18" r="15.5" className="stroke-line fill-none" strokeWidth="4" />
        <circle
          cx="18"
          cy="18"
          r="15.5"
          pathLength="100"
          className="stroke-brand fill-none"
          strokeWidth="4"
          strokeDasharray={`${String(percent)} 100`}
        />
      </svg>
      {percent}%
    </span>
  );
}
