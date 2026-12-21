import { Field } from '../../ui/Field';
import { texts } from '../texts';
import { numberOrEmpty, removeAt, replaceAt } from './define';
import { Rows } from './rows';

const t = texts.essay;

export interface Criterion {
  text: string;
  points: number | '';
}
export interface ShownCriterion {
  id: string;
  text: string;
  points: number;
}
export const blankCriterion: Criterion = { text: '', points: 1 };

/** Con qué califica el docente una respuesta escrita o hablada. */
export function CriteriaForm({
  value,
  onChange,
  errors,
}: {
  value: Criterion[];
  onChange: (next: Criterion[]) => void;
  errors: Record<string, string>;
}) {
  return (
    <Rows
      label={t.criteria}
      hint={t.criteriaHint}
      error={errors.criteria}
      count={value.length}
      min={1}
      max={8}
      add={t.addCriterion}
      onAdd={() => onChange([...value, blankCriterion])}
      onRemove={(i) => onChange(removeAt(value, i))}
    >
      {(i) => {
        const row = value[i] ?? blankCriterion;
        return (
          <div className="grid gap-3 sm:grid-cols-[1fr_7rem]">
            <Field
              label={t.criterion(i + 1)}
              value={row.text}
              maxLength={300}
              onChange={(e) => onChange(replaceAt(value, i, { ...row, text: e.target.value }))}
              error={errors[`criteria.${String(i)}.text`]}
            />
            <Field
              label={t.points}
              type="number"
              min={1}
              max={20}
              value={row.points}
              onChange={(e) =>
                onChange(replaceAt(value, i, { ...row, points: numberOrEmpty(e.target.value) }))
              }
              error={errors[`criteria.${String(i)}.points`]}
            />
          </div>
        );
      }}
    </Rows>
  );
}

export function CriteriaList({ criteria }: { criteria: ShownCriterion[] }) {
  return (
    <div>
      <p className="font-semibold">{t.graded}</p>
      <ul className="list-disc pl-6">
        {criteria.map((c) => (
          <li key={c.id}>
            {c.text} <span className="text-muted">({t.pointCount(c.points)})</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
