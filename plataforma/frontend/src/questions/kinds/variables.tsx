import { Field } from '../../ui/Field';
import { texts } from '../texts';
import { numberOrEmpty, removeAt, replaceAt } from './define';
import { Rows } from './rows';

const t = texts.variables;

export interface Variable {
  name: string;
  from: number | '';
  to: number | '';
  step: number | '';
}
/** Va dentro del contenido de cada tipo que cambia de números. */
export interface Varied {
  variables: Variable[];
  rules: string;
}
export const fixed: Varied = { variables: [], rules: '' };

/** Las letras que cambian de valor con cada alumno, y las condiciones que deben cumplir. */
export function VariablesForm({
  value,
  onChange,
  errors,
}: {
  value: Varied;
  onChange: (next: Varied) => void;
  errors: Record<string, string>;
}) {
  const { variables, rules } = value;
  const used = variables.map((v) => v.name);
  const free = [...'abkmnpq'].find((letter) => !used.includes(letter)) ?? '';
  const put = (next: Variable[]) => onChange({ variables: next, rules });
  return (
    <div className="grid gap-3">
      <Rows
        label={t.label}
        hint={variables.length === 0 ? t.none : t.hint}
        error={errors.variables}
        count={variables.length}
        min={0}
        max={6}
        add={variables.length === 0 ? t.first : t.add}
        onAdd={() => put([...variables, { name: free, from: 2, to: 9, step: 1 }])}
        onRemove={(i) => put(removeAt(variables, i))}
      >
        {(i) => {
          const row = variables[i] ?? { name: '', from: '', to: '', step: '' };
          const set = (change: Partial<Variable>) =>
            put(replaceAt(variables, i, { ...row, ...change }));
          return (
            <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-4">
              <Field
                label={t.name}
                value={row.name}
                maxLength={2}
                autoCapitalize="none"
                onChange={(e) => set({ name: e.target.value.trim() })}
                error={errors[`variables.${String(i)}.name`]}
              />
              {(['from', 'to', 'step'] as const).map((key) => (
                <Field
                  key={key}
                  label={t[key]}
                  type="number"
                  step="any"
                  value={row[key]}
                  onChange={(e) => set({ [key]: numberOrEmpty(e.target.value) })}
                  error={errors[`variables.${String(i)}.${key}`]}
                />
              ))}
            </div>
          );
        }}
      </Rows>
      {(variables.length > 0 || errors.rules) && (
        <Field
          label={t.rules}
          hint={t.rulesHint}
          value={rules}
          maxLength={300}
          onChange={(e) => onChange({ variables, rules: e.target.value })}
          error={errors.rules}
        />
      )}
    </div>
  );
}
