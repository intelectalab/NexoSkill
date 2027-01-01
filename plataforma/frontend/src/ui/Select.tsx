import { type SelectHTMLAttributes, useId } from 'react';

import { useSay } from '../template';

export function Select({
  label,
  options,
  hint,
  error,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  /** Un grupo lleva adentro las suyas: su nombre es el del grupo. */
  options: Record<string, string | Record<string, string>>;
  hint?: string | undefined;
  error?: string | undefined;
}) {
  const say = useSay();
  const id = useId();
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="font-semibold">
        {say(label)}
      </label>
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={
          [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined
        }
        className={`bg-surface min-h-12 min-w-0 rounded-xl border px-4 ${error ? 'border-bad' : 'border-muted'}`}
        {...props}
      >
        {Object.entries(options).map(([value, text]) =>
          typeof text === 'string' ? (
            <option key={value} value={value}>
              {text}
            </option>
          ) : (
            <optgroup key={value} label={value}>
              {Object.entries(text).map(([inner, name]) => (
                <option key={inner} value={inner}>
                  {name}
                </option>
              ))}
            </optgroup>
          ),
        )}
      </select>
      {hint && (
        <p id={`${id}-hint`} className="text-muted">
          {say(hint)}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
