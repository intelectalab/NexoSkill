import { Check as Mark, CheckSquare, CircleDot } from 'lucide-react';
import { type ReactNode, useId } from 'react';

import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { WithFormulas } from '../../ui/RichText';
import { SaidField } from '../media/SaidField';
import { columnsOf, type Look, lookOf, toneOf, useFace } from '../presentation';
import { texts } from '../texts';
import { type Chip, define, removeAt, replaceAt, textOf } from './define';
import { Rows } from './rows';

const t = texts.options;

export interface Option {
  text: string;
  correct: boolean;
  feedback?: string;
  /** Se queda al final al mezclar: «Todas las anteriores». */
  last?: true;
}
export interface OptionList {
  options: Option[];
  /** No se mezcla: una opción nombra a las otras por su letra. */
  fixed?: true;
}
interface Prompt {
  options: Chip[];
}

const blank: Option = { text: '', correct: false, feedback: '' };
export const option = (text: string, correct = false, feedback = ''): Option => ({
  text,
  correct,
  feedback,
});

export function OptionsForm({
  value,
  onChange,
  errors,
  many,
  max,
  explain = true,
  mixes = false,
}: {
  value: OptionList;
  onChange: (next: OptionList) => void;
  errors: Record<string, string>;
  many: boolean;
  max: number;
  /** ¿Cada opción incorrecta lleva su mensaje? */
  explain?: boolean;
  /** ¿Se elige qué opciones no se mezclan? */
  mixes?: boolean;
}) {
  const name = useId();
  const set = (at: number, change: Partial<Option>) =>
    onChange({
      ...value,
      options: value.options.map((o, i) => (i === at ? { ...o, ...change } : o)),
    });
  const list = (
    <Rows
      label={t.label}
      hint={many ? t.hintMany : t.hintOne}
      error={errors.options}
      count={value.options.length}
      min={2}
      max={max}
      add={t.add}
      onAdd={() => onChange({ ...value, options: [...value.options, blank] })}
      onRemove={(i) => onChange({ ...value, options: removeAt(value.options, i) })}
    >
      {(i) => {
        const row = value.options[i] ?? blank;
        return (
          <>
            <Field
              label={t.option(i + 1)}
              value={row.text}
              maxLength={500}
              onChange={(e) => set(i, { text: e.target.value })}
              error={errors[`options.${String(i)}.text`]}
            />
            <label className="flex min-h-11 items-center gap-3">
              <input
                type={many ? 'checkbox' : 'radio'}
                name={name}
                checked={row.correct}
                onChange={(e) =>
                  many
                    ? set(i, { correct: e.target.checked })
                    : onChange({
                        ...value,
                        options: value.options.map((o, j) => ({ ...o, correct: i === j })),
                      })
                }
                className="accent-ok size-6 shrink-0"
              />
              {t.correct}
            </label>
            {mixes && !value.fixed && (
              <Check
                checked={row.last ?? false}
                onChange={(e) => {
                  const rest = {
                    text: row.text,
                    correct: row.correct,
                    feedback: row.feedback ?? '',
                  };
                  onChange({
                    ...value,
                    options: replaceAt(
                      value.options,
                      i,
                      e.target.checked ? { ...rest, last: true } : rest,
                    ),
                  });
                }}
              >
                {t.last}
              </Check>
            )}
            {explain && !row.correct && (
              <SaidField
                label={t.feedback}
                hint={t.feedbackHint}
                value={row.feedback ?? ''}
                onChange={(feedback) => set(i, { feedback })}
                error={errors[`options.${String(i)}.feedback`]}
              />
            )}
          </>
        );
      }}
    </Rows>
  );
  if (!mixes) return list;
  return (
    <>
      {list}
      <Check
        checked={value.fixed ?? false}
        onChange={(e) =>
          onChange({ options: value.options, ...(e.target.checked ? { fixed: true } : {}) })
        }
      >
        <span className="block font-semibold">{t.fixed}</span>
        <span className="text-muted block">{t.fixedHint}</span>
      </Check>
    </>
  );
}

export function OptionsAnswer({
  prompt,
  chosen,
  onPick,
  many,
  disabled,
  discarded = [],
  legend = many ? t.pickMany : t.pickOne,
  look = 'LIST',
}: {
  prompt: Prompt;
  chosen: string[];
  onPick: (id: string) => void;
  many: boolean;
  disabled: boolean;
  discarded?: string[];
  legend?: ReactNode;
  /** En columnas si son cortas. */
  look?: Look;
}) {
  const name = useId();
  const face = useFace(look);
  const tall = face.look === 'TILES';
  const long = lookOf('single', prompt) === 'LIST';
  /** La opción va pintada entera: apagada se atenúa. */
  const painted = face.tone === 'INTENSE' || face.tone === 'SOLID';
  return (
    <fieldset
      disabled={disabled}
      className={`grid gap-3 ${columnsOf(face.look, prompt.options.length, long)}`}
    >
      <legend className="text-muted mb-1">{legend}</legend>
      {prompt.options.map((o, i) => {
        const out = discarded.includes(o.id);
        const tone = toneOf(face.tone, i);
        const dim = painted && (out || (disabled && !chosen.includes(o.id))) ? 'opacity-60' : '';
        const size = tall
          ? 'relative min-h-32 flex-col justify-center p-4 text-center text-lg sm:text-xl'
          : `min-h-14 px-4 py-3 ${face.big ? 'text-lg' : ''}`;
        const color = !out
          ? ''
          : painted || face.tone === 'CARD'
            ? 'line-through decoration-2'
            : 'text-muted line-through';
        return (
          <label
            key={o.id}
            className={`has-focus-visible:outline-brand-ink flex items-center gap-3 rounded-xl border-2 has-focus-visible:outline-2 has-focus-visible:outline-offset-4 ${tone.box} ${size} ${color} ${dim} ${out || disabled ? '' : face.tone === 'PLAIN' ? 'hover:border-brand-ink cursor-pointer' : 'cursor-pointer'}`}
          >
            <input
              type={many ? 'checkbox' : 'radio'}
              name={name}
              checked={chosen.includes(o.id)}
              disabled={out}
              onChange={() => onPick(o.id)}
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className={`grid shrink-0 place-items-center font-bold ${tall ? 'size-11 text-xl' : 'size-9'} ${tone.badge} ${face.kept && !many ? 'rounded-full' : 'rounded-lg'}`}
            >
              {String.fromCharCode(65 + i)}
            </span>
            <span className="min-w-0 overflow-x-auto break-words">
              <WithFormulas text={o.text} />
            </span>
            {face.tone !== 'PLAIN' && (
              <Mark
                aria-hidden="true"
                strokeWidth={3}
                className={`hidden size-6 shrink-0 peer-checked:block ${tall ? 'absolute top-2 right-2' : 'ml-auto'}`}
              />
            )}
            {out && <span className="sr-only">{t.discarded}</span>}
          </label>
        );
      })}
    </fieldset>
  );
}

/** La opción correcta, al cerrar la pregunta. */
export const Chosen = ({ options, id }: Prompt & { id: string }) => (
  <p>
    <WithFormulas text={textOf(options, id)} />
  </p>
);

export const single = define<OptionList, Prompt, { selected: string }, { selected: string }>({
  name: 'Opción múltiple',
  detail: 'Varias opciones y una sola correcta',
  icon: CircleDot,
  empty: { options: [{ ...blank, correct: true }, blank, blank] },
  sample: {
    stem: '¿Qué órgano bombea la sangre a todo el cuerpo?',
    hint: 'Late más rápido cuando corres.',
    explanation: 'El corazón es un músculo que impulsa la sangre por las arterias.',
    content: {
      options: [
        option('El pulmón', false, 'El pulmón toma el oxígeno del aire; no impulsa la sangre.'),
        option('El corazón', true),
        option('El hígado', false, 'El hígado filtra la sangre, pero no la mueve.'),
        option('El riñón'),
      ],
    },
  },
  Form: (props) => <OptionsForm {...props} many={false} max={6} mixes />,
  Answer: ({ value, onChange, ...props }) => (
    <OptionsAnswer
      {...props}
      look={lookOf('single', props.prompt)}
      many={false}
      chosen={value ? [value.selected] : []}
      onPick={(selected) => onChange({ selected })}
    />
  ),
  ready: (_, value) => value.selected !== '',
  Solution: ({ prompt, solution }) => <Chosen {...prompt} id={solution.selected} />,
});

export const multi = define<OptionList, Prompt, { selected: string[] }, { selected: string[] }>({
  name: 'Varias respuestas',
  detail: 'Se marcan todas las correctas',
  icon: CheckSquare,
  empty: { options: [{ ...blank, correct: true }, { ...blank, correct: true }, blank] },
  sample: {
    stem: '¿Cuáles de estos números son primos?',
    hint: 'Un número primo solo se divide entre 1 y él mismo.',
    explanation: '2, 7 y 11 son primos. 9 es 3 × 3 y 15 es 3 × 5.',
    content: {
      options: [
        option('2', true),
        option('9', false, '9 se divide entre 3.'),
        option('7', true),
        option('15', false, '15 se divide entre 3 y entre 5.'),
        option('11', true),
      ],
    },
  },
  Form: (props) => <OptionsForm {...props} many max={8} mixes />,
  Answer: ({ value, onChange, ...props }) => {
    const chosen = value?.selected ?? [];
    return (
      <OptionsAnswer
        {...props}
        look={lookOf('multi', props.prompt)}
        many
        chosen={chosen}
        onPick={(id) =>
          onChange({
            selected: chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id],
          })
        }
      />
    );
  },
  ready: (_, value) => value.selected.length > 0,
  Solution: ({ prompt, solution }) => (
    <ul className="list-disc pl-6">
      {prompt.options
        .filter((o) => solution.selected.includes(o.id))
        .map((o) => (
          <li key={o.id}>
            <WithFormulas text={o.text} />
          </li>
        ))}
    </ul>
  ),
});
