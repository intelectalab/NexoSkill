import type { ReactNode } from 'react';

import { useSay } from '../../template';
import { Field } from '../../ui/Field';

/** Un número opcional: vacío es «sin límite» o «no se dice». */
export function NumberField({
  value,
  onChange,
  ...props
}: {
  label: string;
  hint?: string;
  error?: string | undefined;
  min?: number;
  max?: number;
  value: string;
  onChange: (text: string) => void;
  onBlur?: () => void;
}) {
  return (
    <Field
      type="number"
      inputMode="numeric"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      {...props}
    />
  );
}

/** «12» → 12; vacío → null. */
export const numberOf = (text: string) => (text.trim() === '' ? null : Number(text));

/** Una de varias, con lo que significa cada una. */
export function Options<Key extends string>({
  label,
  options,
  value,
  onPick,
}: {
  label: string;
  options: Partial<Record<Key, readonly string[]>>;
  value: Key;
  onPick: (key: Key) => void;
}) {
  const say = useSay();
  return (
    <div
      role="group"
      aria-label={label}
      className={`grid gap-3 ${Object.keys(options).length > 3 ? 'sm:grid-cols-2 xl:grid-cols-4' : 'sm:grid-cols-3'}`}
    >
      {(Object.entries(options) as [Key, readonly string[]][]).map(([key, [name, detail]]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => onPick(key)}
          className="border-line hover:border-brand aria-pressed:border-brand aria-pressed:bg-brand-tint grid content-start gap-0.5 rounded-xl border-2 p-4 text-left"
        >
          <span className="font-bold">{say(name ?? '')}</span>
          <span className="text-muted text-[0.9375rem] leading-snug">{say(detail ?? '')}</span>
        </button>
      ))}
    </div>
  );
}

export const Pair = ({ children }: { children: ReactNode }) => (
  <div className="grid items-start gap-5 sm:grid-cols-2">{children}</div>
);
