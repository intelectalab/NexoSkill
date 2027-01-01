import { Trash2 } from 'lucide-react';
import { useId } from 'react';

import { removeAt, replaceAt } from '../questions/kinds/define';
import { texts as questionTexts } from '../questions/texts';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { TextArea } from '../ui/TextArea';
import type { Card } from './api';
import { texts } from './texts';

const t = texts.start.cards;
const KINDS = ['single', 'multi', 'tf'] as const;
const MOST = 30;
const MOST_OPTIONS = 6;
const letter = (i: number) => String.fromCharCode(65 + i);

export const blankCard = (kind: Card['kind'] = 'single'): Card => ({
  kind,
  stem: '',
  options: [1, 2, 3, 4].map(() => ({ text: '', right: false })),
  value: null,
});

export const isBlank = (c: Card) =>
  c.stem.trim() === '' && c.options.every((o) => o.text.trim() === '');

/** Qué le falta para poder jugarse. Null: está completa. */
export function lacks(card: Card): string | null {
  if (card.stem.trim() === '') return t.noStem;
  if (card.kind === 'tf') return card.value === null ? t.noValue : null;
  const said = card.options.filter((o) => o.text.trim() !== '');
  if (said.length < 2) return t.noOptions;
  return said.some((o) => o.right) ? null : card.kind === 'multi' ? t.noRights : t.noRight;
}

/** Las preguntas de la partida, escritas sin ningún símbolo: el círculo marca la correcta. */
export function QuestionCards({
  cards,
  onChange,
  errors,
}: {
  cards: Card[];
  onChange: (next: Card[]) => void;
  /** Lo que dijo el servidor de cada una, por su lugar entre las que no están vacías. */
  errors: (n: number) => string | undefined;
}) {
  return (
    <div className="grid gap-4">
      {cards.map((card, i) => {
        const sent = cards.slice(0, i).filter((c) => !isBlank(c)).length;
        return (
          <OneCard
            key={i}
            n={i + 1}
            card={card}
            error={isBlank(card) ? undefined : errors(sent)}
            onChange={(next) => onChange(replaceAt(cards, i, next))}
            onRemove={cards.length > 1 ? () => onChange(removeAt(cards, i)) : null}
          />
        );
      })}
      {cards.length < MOST && (
        <Button
          look="plain"
          className="justify-self-start"
          onClick={() => onChange([...cards, blankCard()])}
        >
          {t.another}
        </Button>
      )}
    </div>
  );
}

function OneCard({
  n,
  card,
  error,
  onChange,
  onRemove,
}: {
  n: number;
  card: Card;
  error: string | undefined;
  onChange: (next: Card) => void;
  onRemove: (() => void) | null;
}) {
  const name = useId();
  const many = card.kind === 'multi';
  const missing = lacks(card);
  const toKind = (kind: Card['kind']) => {
    // De varias a una: se queda la primera que estaba marcada
    const first = card.options.findIndex((o) => o.right);
    onChange({
      ...card,
      kind,
      options:
        kind === 'single'
          ? card.options.map((o, i) => ({ ...o, right: i === first }))
          : card.options,
    });
  };
  const mark = (i: number, right: boolean) =>
    onChange({
      ...card,
      options: card.options.map((o, x) => ({ ...o, right: x === i ? right : many && o.right })),
    });
  return (
    <fieldset className="border-line bg-surface grid min-w-0 gap-3 rounded-2xl border p-4">
      <legend className="sr-only">{t.question(n)}</legend>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p aria-hidden="true" className="font-bold">
          {t.question(n)}
        </p>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={t.remove(n)}
            className="hover:bg-soft grid size-11 place-items-center rounded-xl"
          >
            <Trash2 aria-hidden="true" className="size-5" />
          </button>
        )}
      </div>
      <div role="group" aria-label={t.kind} className="grid gap-2 sm:grid-cols-3">
        {KINDS.map((kind) => (
          <Button
            key={kind}
            look={card.kind === kind ? 'main' : 'plain'}
            aria-pressed={card.kind === kind}
            className="px-3 py-2"
            onClick={() => toKind(kind)}
          >
            {t.kinds[kind]}
          </Button>
        ))}
      </div>
      <TextArea
        label={card.kind === 'tf' ? t.statement : t.stem}
        rows={2}
        maxLength={2000}
        value={card.stem}
        onChange={(e) => onChange({ ...card, stem: e.target.value })}
        className="min-w-0 resize-y"
      />
      {card.kind === 'tf' ? (
        <div role="radiogroup" aria-label={t.which} className="flex flex-wrap gap-x-8 gap-y-1">
          {[true, false].map((value) => (
            <label key={String(value)} className="flex min-h-11 items-center gap-3">
              <input
                type="radio"
                name={name}
                checked={card.value === value}
                onChange={() => onChange({ ...card, value })}
                className="accent-brand size-6 shrink-0"
              />
              {value ? questionTexts.tf.true : questionTexts.tf.false}
            </label>
          ))}
        </div>
      ) : (
        <div className="grid gap-3">
          <p className="text-muted">{many ? t.markMany : t.markOne}</p>
          {card.options.map((o, i) => (
            <div key={i} className="flex min-w-0 items-end gap-3">
              <label className="grid size-12 shrink-0 cursor-pointer place-items-center">
                <span className="sr-only">{t.right(letter(i))}</span>
                <input
                  type={many ? 'checkbox' : 'radio'}
                  name={name}
                  checked={o.right}
                  onChange={(e) => mark(i, e.target.checked)}
                  className="accent-brand size-6"
                />
              </label>
              <div className="min-w-0 flex-1">
                <Field
                  label={t.option(letter(i))}
                  maxLength={500}
                  value={o.text}
                  onChange={(e) =>
                    onChange({
                      ...card,
                      options: replaceAt(card.options, i, { ...o, text: e.target.value }),
                    })
                  }
                />
              </div>
            </div>
          ))}
          {card.options.length < MOST_OPTIONS && (
            <button
              type="button"
              onClick={() =>
                onChange({ ...card, options: [...card.options, { text: '', right: false }] })
              }
              className="text-brand-ink min-h-11 justify-self-start font-semibold"
            >
              {t.addOption}
            </button>
          )}
        </div>
      )}
      {error ? (
        <p role="alert" className="text-bad font-semibold">
          {error}
        </p>
      ) : (
        !isBlank(card) && missing && <p className="text-muted">{missing}</p>
      )}
    </fieldset>
  );
}
