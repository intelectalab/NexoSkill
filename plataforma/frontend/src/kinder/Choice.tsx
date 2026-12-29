/** Elegir una entre pocas, con botones grandes. */
export function Choice<T extends string>({
  label,
  name,
  options,
  value,
  onChange,
}: {
  label: string;
  /** Único en la pantalla. */
  name: string;
  options: Record<T, string>;
  value: T | undefined;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="grid content-start gap-1">
      <legend className="text-muted mb-1 text-[0.9375rem]">{label}</legend>
      <div className="flex flex-wrap gap-1">
        {(Object.entries(options) as [T, string][]).map(([key, text]) => (
          <label
            key={key}
            className={`focus-within:outline-brand-ink grid min-h-11 cursor-pointer place-items-center rounded-full border-2 px-3 text-[0.9375rem] font-semibold focus-within:outline-2 focus-within:outline-offset-2 ${
              value === key
                ? 'bg-brand text-on-brand border-transparent'
                : 'border-line hover:bg-soft'
            }`}
          >
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={value === key}
              onChange={() => onChange(key)}
            />
            {text}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
