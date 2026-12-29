/** Encendido o apagado, con efecto inmediato. */
export function Switch({
  label,
  name,
  on,
  onChange,
}: {
  label: string;
  /** De qué es, si a la vista solo dice cómo está. */
  name?: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={name}
      onClick={() => onChange(!on)}
      className="flex min-h-12 shrink-0 items-center gap-3 font-semibold"
    >
      <span
        aria-hidden="true"
        className={`flex h-7.5 w-13 items-center rounded-full border-2 px-0.5 ${on ? 'bg-ok justify-end border-current' : 'justify-start border-current'}`}
      >
        <span className={`size-5.5 rounded-full ${on ? 'bg-surface' : 'bg-current'}`} />
      </span>
      {label}
    </button>
  );
}
