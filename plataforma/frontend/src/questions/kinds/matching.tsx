import { Cable } from 'lucide-react';

import { type Clue, isEmpty, type Media, nameOf } from '../media/clue';
import { ClueField, mediaErrorOf } from '../media/ClueField';
import { ChipFace, ChipOf, ClueView, Owed } from '../media/ClueView';
import { texts } from '../texts';
import { Pool, Slot } from './chips';
import { type Chip, clueOf, define, removeAt, replaceAt, type Written, writtenOf } from './define';
import { Rows } from './rows';
import { useChips } from './useChips';

const t = texts.match;

interface Pair {
  left: string;
  right: string;
  /** Solo si alguno de los dos lados lleva algo. */
  media?: { left?: Media; right?: Media };
}
interface Content {
  pairs: Pair[];
  /** Una de puro texto va escrita sola. */
  extras: Written[];
}
interface Prompt {
  left: Chip[];
  right: Chip[];
}
interface Pairs {
  pairs: Record<string, string>;
}

const blank: Pair = { left: '', right: '' };

/** Cambia un lado y, si no queda nada que acompañe, no deja su sitio vacío. */
function withSide(row: Pair, side: 'left' | 'right', next: Clue): Pair {
  const media = { ...row.media, [side]: next.media };
  const kept = Object.fromEntries(Object.entries(media).filter(([, m]) => !isEmpty(m)));
  return {
    left: row.left,
    right: row.right,
    [side]: next.text,
    ...(Object.keys(kept).length > 0 ? { media: kept } : {}),
  };
}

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
          return (
            <div className="grid gap-3 sm:grid-cols-2">
              {(['left', 'right'] as const).map((side) => (
                <ClueField
                  key={side}
                  label={t[side](i + 1)}
                  value={{ text: row[side], media: row.media?.[side] }}
                  answer={side === 'left' ? row.right : row.left}
                  maxLength={300}
                  onChange={(next) =>
                    onChange({
                      ...value,
                      pairs: replaceAt(value.pairs, i, withSide(row, side, next)),
                    })
                  }
                  error={errors[`pairs.${String(i)}.${side}`]}
                  mediaError={
                    mediaErrorOf(errors, `pairs.${String(i)}.media.${side}`) ??
                    mediaErrorOf(errors, `pairs.${String(i)}.${side}.media`)
                  }
                />
              ))}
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
          <ClueField
            label={t.extra(i + 1)}
            value={clueOf(value.extras[i])}
            maxLength={300}
            onChange={(next) =>
              onChange({ ...value, extras: replaceAt(value.extras, i, writtenOf(next)) })
            }
            error={errors[`extras.${String(i)}`]}
            mediaError={mediaErrorOf(errors, `extras.${String(i)}.media`)}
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
          {prompt.left.map((l, i) => (
            <li key={l.id} className="grid items-center gap-2 sm:grid-cols-2 sm:gap-4">
              <span className="font-semibold break-words">
                <ClueView clue={l} label={nameOf(l, i)} />
              </span>
              <Slot
                chips={chips}
                id={l.id}
                label={nameOf(l, i)}
                chip={pairs[l.id]}
                all={prompt.right}
                disabled={disabled}
              />
            </li>
          ))}
        </ul>
        <Pool chips={chips} all={prompt.right} used={Object.values(pairs)} disabled={disabled} />
        <Owed images={prompt.right.map((r) => r.media?.image)} />
      </div>
    );
  },
  ready: (prompt, value) => prompt.left.every((l) => l.id in value.pairs),
  Solution: ({ prompt, solution }) => (
    <ul className="grid gap-1">
      {prompt.left.map((l) => (
        <li key={l.id} className="flex flex-wrap items-center gap-x-2">
          <ChipFace clue={l} /> <span>→</span>
          <strong>
            <ChipOf chips={prompt.right} id={solution.pairs[l.id]} />
          </strong>
        </li>
      ))}
    </ul>
  ),
});
