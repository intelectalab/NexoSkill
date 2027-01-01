import { Check, Scale, X } from 'lucide-react';
import { useId } from 'react';

import { Field } from '../../ui/Field';
import { plain } from '../../ui/plain';
import { WithFormulas } from '../../ui/RichText';
import { lookOf, toneOf, useFace } from '../presentation';
import type { Tone } from '../styles';
import { SaidField } from '../media/SaidField';
import { texts } from '../texts';
import { type Chip, define, removeAt, replaceAt } from './define';
import { Rows } from './rows';

const t = texts.tf;

interface Statement {
  text: string;
  value: boolean | null;
  feedback: string;
}
interface Values {
  values: Record<string, boolean>;
}

const blank: Statement = { text: '', value: null, feedback: '' };

/** Dos fichas grandes: verdadero y falso. */
export function Pair({
  label,
  value,
  onChange,
  disabled = false,
  tall = false,
  tone: drawn = 'PLAIN',
}: {
  label: string;
  value: boolean | null;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  /** Con la marca encima, para una sola afirmación. */
  tall?: boolean;
  /** Con qué colores. */
  tone?: Tone;
}) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-3">
      {[true, false].map((side) => {
        const Icon = side ? Check : X;
        const tone = toneOf(drawn, side ? 0 : 1);
        return (
          <label
            key={String(side)}
            className={`has-focus-visible:outline-brand-ink flex items-center justify-center gap-2 rounded-xl border-2 px-2 font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 ${tone.box} ${tall ? 'min-h-37 flex-col text-lg sm:text-[1.375rem]' : 'min-h-14'} ${disabled ? '' : drawn === 'PLAIN' ? 'hover:border-brand-ink cursor-pointer' : 'cursor-pointer'}`}
          >
            <input
              type="radio"
              name={name}
              checked={value === side}
              disabled={disabled}
              onChange={() => onChange(side)}
              className="sr-only"
            />
            <Icon
              aria-hidden="true"
              className={
                tall
                  ? `${drawn === 'PLAIN' ? 'bg-soft text-muted' : tone.badge} size-14 shrink-0 rounded-full p-3`
                  : 'size-5 shrink-0'
              }
            />
            {side ? t.true : t.false}
          </label>
        );
      })}
    </div>
  );
}

export const trueFalse = define<
  { statements: Statement[] },
  { statements: Chip[] },
  Values,
  Values
>({
  name: 'Verdadero o falso',
  detail: 'De una a seis afirmaciones',
  icon: Scale,
  empty: { statements: [blank] },
  stemHint: 'Por ejemplo: «Marca si cada afirmación es verdadera o falsa».',
  sample: {
    stem: 'Marca si cada afirmación es verdadera o falsa.',
    hint: 'Piensa de dónde viene la luz que vemos de noche.',
    explanation: 'La Tierra gira alrededor del Sol, y la Luna refleja la luz que recibe de él.',
    content: {
      statements: [
        { text: 'La Tierra gira alrededor del Sol.', value: true, feedback: '' },
        {
          text: 'La Luna tiene luz propia.',
          value: false,
          feedback: 'La Luna refleja la luz del Sol.',
        },
        { text: 'Un día dura lo que la Tierra tarda en girar.', value: true, feedback: '' },
      ],
    },
  },
  Form: ({ value: { statements }, onChange, errors }) => {
    const set = (i: number, change: Partial<Statement>) =>
      onChange({
        statements: replaceAt(statements, i, { ...(statements[i] ?? blank), ...change }),
      });
    return (
      <Rows
        label={t.label}
        error={errors.statements}
        count={statements.length}
        min={1}
        max={6}
        add={t.add}
        onAdd={() => onChange({ statements: [...statements, blank] })}
        onRemove={(i) => onChange({ statements: removeAt(statements, i) })}
      >
        {(i) => {
          const row = statements[i] ?? blank;
          const valueError = errors[`statements.${String(i)}.value`];
          return (
            <>
              <Field
                label={t.statement(i + 1)}
                value={row.text}
                maxLength={500}
                onChange={(e) => set(i, { text: e.target.value })}
                error={errors[`statements.${String(i)}.text`]}
              />
              <Pair
                label={t.statement(i + 1)}
                value={row.value}
                onChange={(value) => set(i, { value })}
              />
              {valueError && <p className="text-bad font-semibold">{valueError}</p>}
              <SaidField
                label={t.feedback}
                hint={t.feedbackHint}
                value={row.feedback}
                onChange={(feedback) => set(i, { feedback })}
                error={errors[`statements.${String(i)}.feedback`]}
              />
            </>
          );
        }}
      </Rows>
    );
  },
  Answer: ({ prompt, value, onChange, disabled }) => {
    const { look, tone } = useFace(lookOf('tf', prompt));
    const tall = look === 'TILES';
    return (
      <ol className="grid gap-5">
        {prompt.statements.map((s) => (
          <li key={s.id} className={`grid ${tall ? 'gap-4' : 'gap-2'}`}>
            <p className={`break-words ${tall ? 'text-lg' : ''}`}>
              <WithFormulas text={s.text} />
            </p>
            <Pair
              label={plain(s.text)}
              tall={tall}
              tone={tone}
              value={value?.values[s.id] ?? null}
              disabled={disabled}
              onChange={(side) => onChange({ values: { ...value?.values, [s.id]: side } })}
            />
          </li>
        ))}
      </ol>
    );
  },
  ready: (prompt, value) => prompt.statements.every((s) => s.id in value.values),
  Solution: ({ prompt, solution }) => (
    <ul className="grid gap-1">
      {prompt.statements.map((s) => (
        <li key={s.id}>
          <WithFormulas text={s.text} /> <strong>{solution.values[s.id] ? t.true : t.false}</strong>
        </li>
      ))}
    </ul>
  ),
});
