import { Cable } from 'lucide-react';

import { Field } from '../../ui/Field';
import { WithFormulas } from '../../ui/RichText';
import { texts } from '../texts';
import { Pool, Slot } from './chips';
import { type Chip, define, removeAt, replaceAt, textOf } from './define';
import { Rows } from './rows';
import { useChips } from './useChips';

const t = texts.match;

interface Content {
  pairs: { left: string; right: string }[];
  extras: string[];
}
interface Prompt {
  left: Chip[];
  right: Chip[];
}
interface Pairs {
  pairs: Record<string, string>;
}

const blank = { left: '', right: '' };

export const matching = define<Content, Prompt, Pairs, Pairs>({
  name: 'Relacionar',
  detail: 'Unir cada elemento con su pareja',
  icon: Cable,
  empty: { pairs: [blank, blank, blank], extras: [] },
  stemHint: 'Por ejemplo: «Relaciona cada país con su capital».',
  sample: {
    stem: 'Relaciona cada país con su capital.',
    hint: 'Una de las ciudades sobra: es la capital de Bolivia según su Constitución.',
    explanation: 'Lima es la capital del Perú, Quito la del Ecuador y Bogotá la de Colombia.',
    content: {
      pairs: [
        { left: 'Perú', right: 'Lima' },
        { left: 'Ecuador', right: 'Quito' },
        { left: 'Colombia', right: 'Bogotá' },
      ],
      extras: ['Sucre'],
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <Rows
        label={t.pairs}
        error={errors.pairs}
        count={value.pairs.length}
        min={2}
        max={8}
        add={t.addPair}
        onAdd={() => onChange({ ...value, pairs: [...value.pairs, blank] })}
        onRemove={(i) => onChange({ ...value, pairs: removeAt(value.pairs, i) })}
      >
        {(i) => {
          const row = value.pairs[i] ?? blank;
          const set = (change: Partial<typeof blank>) =>
            onChange({ ...value, pairs: replaceAt(value.pairs, i, { ...row, ...change }) });
          return (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label={t.left(i + 1)}
                value={row.left}
                maxLength={300}
                onChange={(e) => set({ left: e.target.value })}
                error={errors[`pairs.${String(i)}.left`]}
              />
              <Field
                label={t.right(i + 1)}
                value={row.right}
                maxLength={300}
                onChange={(e) => set({ right: e.target.value })}
                error={errors[`pairs.${String(i)}.right`]}
              />
            </div>
          );
        }}
      </Rows>
      <Rows
        label={t.extras}
        hint={t.extrasHint}
        error={errors.extras}
        count={value.extras.length}
        min={0}
        max={4}
        add={t.addExtra}
        onAdd={() => onChange({ ...value, extras: [...value.extras, ''] })}
        onRemove={(i) => onChange({ ...value, extras: removeAt(value.extras, i) })}
      >
        {(i) => (
          <Field
            label={t.extra(i + 1)}
            value={value.extras[i] ?? ''}
            maxLength={300}
            onChange={(e) =>
              onChange({ ...value, extras: replaceAt(value.extras, i, e.target.value) })
            }
            error={errors[`extras.${String(i)}`]}
          />
        )}
      </Rows>
    </>
  ),
  Answer: function Answer({ prompt, value, onChange, disabled }) {
    const pairs = value?.pairs ?? {};
    const chips = useChips(pairs, (next) => onChange({ pairs: next }));
    return (
      <div className="grid gap-4">
        <ul className="grid gap-3">
          {prompt.left.map((l) => (
            <li key={l.id} className="grid items-center gap-2 sm:grid-cols-2 sm:gap-4">
              <span className="font-semibold break-words">
                <WithFormulas text={l.text} />
              </span>
              <Slot
                chips={chips}
                id={l.id}
                label={l.text}
                chip={pairs[l.id]}
                all={prompt.right}
                disabled={disabled}
              />
            </li>
          ))}
        </ul>
        <Pool chips={chips} all={prompt.right} used={Object.values(pairs)} disabled={disabled} />
      </div>
    );
  },
  ready: (prompt, value) => prompt.left.every((l) => l.id in value.pairs),
  Solution: ({ prompt, solution }) => (
    <ul className="grid gap-1">
      {prompt.left.map((l) => (
        <li key={l.id}>
          <WithFormulas text={l.text} /> →{' '}
          <strong>
            <WithFormulas text={textOf(prompt.right, solution.pairs[l.id])} />
          </strong>
        </li>
      ))}
    </ul>
  ),
});
