import { useId, useState } from 'react';

import { texts as t } from './lookTexts';

/** Un color, para elegirlo o para escribir su código. */
export function ColorField({
  names: [name = '', detail],
  value,
  onChange,
  error,
}: {
  /** El nombre y, si hace falta, para qué es. */
  names: string[];
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
}) {
  const id = useId();
  /** Lo que se está escribiendo, mientras no sea un código completo. */
  const [typed, setTyped] = useState<string | null>(null);
  const wrong = typed !== null && typed.length >= 7;
  return (
    <div className="grid content-start gap-1">
      <label htmlFor={id} className="font-semibold">
        {name}
      </label>
      <span className="flex gap-2">
        <input
          id={id}
          type="color"
          value={value}
          onChange={(e) => {
            setTyped(null);
            onChange(e.target.value.toLowerCase());
          }}
          className="border-muted bg-surface h-12 w-14 shrink-0 rounded-xl border p-1"
        />
        <input
          aria-label={t.code(name)}
          aria-invalid={wrong || undefined}
          value={typed ?? value}
          maxLength={7}
          spellCheck={false}
          onChange={(e) => {
            const next = `#${e.target.value.replace(/[^0-9a-f]/gi, '').toLowerCase()}`;
            const whole = /^#[0-9a-f]{6}$/.test(next);
            setTyped(whole ? null : next);
            if (whole) onChange(next);
          }}
          onBlur={() => setTyped(null)}
          className="border-muted bg-surface min-h-12 w-full min-w-0 rounded-xl border px-3"
        />
      </span>
      {detail && <span className="text-muted text-[0.9375rem]">{detail}</span>}
      {(error ?? (wrong && t.badCode)) && (
        <p className="text-bad font-semibold">{error ?? t.badCode}</p>
      )}
    </div>
  );
}
