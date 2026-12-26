import { TextCursorInput } from 'lucide-react';
import { Fragment } from 'react';

import { Field } from '../../ui/Field';
import { TextArea } from '../../ui/TextArea';
import { WithFormulas } from '../../ui/RichText';
import { texts } from '../texts';
import { Pool, Slot } from './chips';
import { type Chip, define, removeAt, replaceAt, textOf } from './define';
import { Rows } from './rows';
import { useChips } from './useChips';

const t = texts.words;

interface Content {
  text: string;
  distractors: string[];
}
interface Prompt {
  segments: (string | { slot: string })[];
  bank: Chip[];
}
interface Slots {
  slots: Record<string, string>;
}

/** WithFormulas quita los espacios de los extremos, y aquí separan el texto de las fichas. */
const Written = ({ text }: { text: string }) => (
  <>
    {/^\s*/.exec(text)?.[0]}
    <WithFormulas text={text} />
    {text.trim() === '' ? '' : /\s*$/.exec(text)?.[0]}
  </>
);

export const dragWords = define<Content, Prompt, Slots, Slots>({
  name: 'Completar espacios',
  detail: 'Poner cada palabra en su lugar',
  icon: TextCursorInput,
  empty: { text: '', distractors: [] },
  stemHint: 'Por ejemplo: «Completa el texto». El texto va más abajo.',
  sample: {
    stem: 'Completa el texto.',
    hint: 'Las aurículas están arriba.',
    explanation:
      'El corazón tiene dos aurículas, que reciben la sangre, y dos ventrículos, que la impulsan.',
    content: {
      text: 'El corazón tiene [cuatro] cavidades: dos [aurículas] arriba y dos [ventrículos] abajo.',
      distractors: ['tres', 'arterias'],
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <TextArea
        label={t.text}
        hint={t.textHint}
        rows={5}
        maxLength={4000}
        value={value.text}
        onChange={(e) => onChange({ ...value, text: e.target.value })}
        error={errors.text}
      />
      <Rows
        label={t.extras}
        hint={t.extrasHint}
        error={errors.distractors}
        count={value.distractors.length}
        min={0}
        max={6}
        add={t.addExtra}
        onAdd={() => onChange({ ...value, distractors: [...value.distractors, ''] })}
        onRemove={(i) => onChange({ ...value, distractors: removeAt(value.distractors, i) })}
      >
        {(i) => (
          <Field
            label={t.extra(i + 1)}
            value={value.distractors[i] ?? ''}
            maxLength={80}
            onChange={(e) =>
              onChange({
                ...value,
                distractors: replaceAt(value.distractors, i, e.target.value),
              })
            }
            error={errors[`distractors.${String(i)}`]}
          />
        )}
      </Rows>
    </>
  ),
  Answer: function Answer({ prompt, value, onChange, disabled }) {
    const slots = value?.slots ?? {};
    const chips = useChips(slots, (next) => onChange({ slots: next }));
    const order = prompt.segments.flatMap((s) => (typeof s === 'string' ? [] : [s.slot]));
    return (
      <div className="grid gap-4">
        <p className="leading-loose whitespace-pre-line">
          {prompt.segments.map((s, i) =>
            typeof s === 'string' ? (
              <Fragment key={i}>
                <Written text={s} />
              </Fragment>
            ) : (
              <Slot
                key={s.slot}
                chips={chips}
                id={s.slot}
                label={t.gap(order.indexOf(s.slot) + 1)}
                chip={slots[s.slot]}
                all={prompt.bank}
                disabled={disabled}
                inline
              />
            ),
          )}
        </p>
        <Pool chips={chips} all={prompt.bank} used={Object.values(slots)} disabled={disabled} />
      </div>
    );
  },
  ready: (prompt, value) =>
    prompt.segments.every((s) => typeof s === 'string' || s.slot in value.slots),
  Solution: ({ prompt, solution }) => (
    <p className="whitespace-pre-line">
      {prompt.segments.map((s, i) =>
        typeof s === 'string' ? (
          <Fragment key={i}>
            <Written text={s} />
          </Fragment>
        ) : (
          <strong key={i}>
            <WithFormulas text={textOf(prompt.bank, solution.slots[s.slot])} />
          </strong>
        ),
      )}
    </p>
  ),
});
