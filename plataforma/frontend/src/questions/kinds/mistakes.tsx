import { Field } from '../../ui/Field';
import { FormulaField } from '../../ui/FormulaField';
import { More } from '../../ui/More';
import { SaidText } from '../media/SaidText';
import { texts } from '../texts';
import { removeAt, replaceAt } from './define';
import { Rows } from './rows';

const t = texts.typical;

export interface Mistake {
  formula: string;
  message: string;
}
export const noMistake: Mistake = { formula: '', message: '' };

/** Los cálculos equivocados más comunes, con lo que se le dice a quien cae en uno. */
export function Mistakes({
  value,
  onChange,
  errors,
  min,
  hint,
  label = t.wrong,
}: {
  value: Mistake[];
  onChange: (next: Mistake[]) => void;
  errors: Record<string, string>;
  min: number;
  hint: string;
  label?: string;
}) {
  return (
    <Rows
      label={label}
      hint={hint}
      error={errors.wrong}
      count={value.length}
      min={min}
      max={5}
      add={t.add}
      onAdd={() => onChange([...value, noMistake])}
      onRemove={(i) => onChange(removeAt(value, i))}
    >
      {(i) => {
        const row = value[i] ?? noMistake;
        const set = (change: Partial<Mistake>) =>
          onChange(replaceAt(value, i, { ...row, ...change }));
        return (
          <>
            <FormulaField
              compact
              label={t.formula(i + 1)}
              value={row.formula}
              onValue={(formula) => set({ formula })}
              error={errors[`wrong.${String(i)}.formula`]}
            />
            <Field
              label={t.message}
              hint={t.messageHint}
              value={row.message}
              maxLength={500}
              onChange={(e) => set({ message: e.target.value })}
              error={errors[`wrong.${String(i)}.message`]}
            />
          </>
        );
      }}
    </Rows>
  );
}

/** Los tipos que los admiten pero casi nunca los llevan. Sin decirlo, ninguno. */
export interface WithMistakes {
  wrong?: Mistake[];
}

/** Lo mismo, cerrado hasta que haga falta. */
export function MistakesMore({
  value,
  onChange,
  errors,
  hint = t.wrongValueHint,
}: {
  value: Mistake[] | undefined;
  onChange: (change: { wrong: Mistake[] }) => void;
  errors: Record<string, string>;
  hint?: string;
}) {
  return (
    <More
      title={t.fold}
      used={(value ?? []).length > 0}
      wrong={Object.keys(errors).some((name) => name === 'wrong' || name.startsWith('wrong.'))}
    >
      <Mistakes
        min={0}
        label={t.foldLabel}
        hint={hint}
        value={value ?? []}
        onChange={(wrong) => onChange({ wrong })}
        errors={errors}
      />
    </More>
  );
}

/** Lo que se le dice en una etapa o un inciso, cuando la pregunta ya se cerró. */
export function PartNote({ text }: { text: string | undefined }) {
  return text === undefined ? null : (
    <div className="bg-warn-soft grid gap-2 rounded-xl p-3">
      <SaidText text={text} />
    </div>
  );
}
