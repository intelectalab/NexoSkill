import { type SelectHTMLAttributes, useId } from 'react';

export function Select({
  label,
  options,
  error,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  options: Record<string, string>;
  error?: string | undefined;
}) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={`bg-surface min-h-12 min-w-0 rounded-xl border px-4 ${error ? 'border-bad' : 'border-muted'}`}
        {...props}
      >
        {Object.entries(options).map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
      {error && (
        <p id={`${id}-error`} className="text-bad font-semibold">
          {error}
        </p>
      )}
    </div>
  );
}
