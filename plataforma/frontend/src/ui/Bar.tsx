/** Cuánto va de cuánto. Un puntaje bajo cero se ve vacío. */
export function Bar({ label, value, max }: { label: string; value: number; max: number }) {
  const shown = Math.min(max, Math.max(0, value));
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={shown}
      className="bg-soft higher:bg-line block h-3 overflow-hidden rounded-full"
    >
      <span
        className="bg-brand block h-full"
        style={{ width: `${String(max === 0 ? 0 : (100 * shown) / max)}%` }}
      />
    </span>
  );
}
