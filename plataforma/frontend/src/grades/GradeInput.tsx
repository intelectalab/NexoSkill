import { Field } from '../ui/Field';
import { Select } from '../ui/Select';
import type { ShownScale } from './api';
import { texts } from './texts';

/** La nota en la escala del curso: un número o una letra. La convierte el servidor. */
export function GradeInput({
  label,
  scale,
  value,
  onChange,
  error,
}: {
  label: string;
  scale: ShownScale;
  value: string;
  onChange: (next: string) => void;
  error: string | undefined;
}) {
  return scale.letters.length > 0 ? (
    <Select
      label={label}
      options={{ '': texts.work.choose, ...Object.fromEntries(scale.letters.map((l) => [l, l])) }}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      error={error}
    />
  ) : (
    <Field
      label={label}
      hint={texts.work.max(scale.max ?? 0)}
      inputMode="decimal"
      autoComplete="off"
      maxLength={10}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      error={error}
      className="max-w-40 text-xl font-semibold tabular-nums"
    />
  );
}
