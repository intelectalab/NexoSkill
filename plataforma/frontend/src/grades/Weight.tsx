import { numberOrEmpty } from '../questions/kinds/define';
import { Field } from '../ui/Field';
import { texts } from './texts';

const t = texts.quizForm;

/** Cuánto pesa en la nota: igual en un cuestionario y en una tarea. */
export function Weight({
  value,
  onChange,
  error,
}: {
  value: number | '';
  onChange: (n: number | '') => void;
  error: string | undefined;
}) {
  return (
    <Field
      label={t.weight}
      hint={t.weightHint}
      type="number"
      min={0}
      max={1000}
      step="any"
      value={value}
      onChange={(e) => onChange(numberOrEmpty(e.target.value))}
      error={error}
    />
  );
}
