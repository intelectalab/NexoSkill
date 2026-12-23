/** Un control que se desliza, con su nombre y su valor a la vista. */
export function Slide({
  label,
  shown,
  onChange,
  ...props
}: {
  label: string;
  /** El valor, como se lee. */
  shown: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled: boolean;
  onChange: (next: number) => void;
}) {
  return (
    <label className="grid gap-0.5">
      <span className="flex flex-wrap justify-between gap-x-3">
        <span className="font-semibold">{label}</span>
        <strong className="tabular-nums">{shown}</strong>
      </span>
      <input
        type="range"
        aria-valuetext={shown}
        onChange={(e) => onChange(Number(e.target.value))}
        className="accent-brand h-11 w-full"
        {...props}
      />
    </label>
  );
}
