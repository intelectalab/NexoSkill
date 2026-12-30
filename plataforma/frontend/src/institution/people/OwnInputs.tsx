import { Field } from '../../ui/Field';
import { Select } from '../../ui/Select';
import type { OwnField } from '../api';

/** Los datos que agregó la institución, como un campo más del formulario. */
export function OwnInputs({
  fields,
  value,
  errors,
  onChange,
}: {
  fields: OwnField[];
  value: Record<string, string>;
  errors: Record<string, string>;
  onChange: (value: Record<string, string>) => void;
}) {
  return fields.map((f) => {
    const shared = {
      label: f.name,
      value: value[f.id] ?? '',
      error: errors[`own.${f.id}`],
      onChange: (e: { target: { value: string } }) =>
        onChange({ ...value, [f.id]: e.target.value }),
    };
    return f.kind === 'CHOICE' ? (
      <Select
        key={f.id}
        {...shared}
        options={{ '': '—', ...Object.fromEntries(f.choices.map((c) => [c, c])) }}
      />
    ) : (
      <Field
        key={f.id}
        {...shared}
        type={f.kind === 'DATE' ? 'date' : 'text'}
        inputMode={f.kind === 'NUMBER' ? 'decimal' : undefined}
        maxLength={300}
      />
    );
  });
}
