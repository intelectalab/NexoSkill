import { Minus, Plus, RotateCcw, Scale } from 'lucide-react';
import { useState } from 'react';

import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { texts } from '../texts';
import { define, numberOrEmpty } from './define';
import { MistakesMore, type WithMistakes } from './mistakes';

const t = texts.balance;

interface Side {
  boxes: number;
  weights: number;
}
interface Pan {
  boxes: number | '';
  weights: number | '';
}
type Pans<T> = Record<'left' | 'right', T>;
const sides = ['left', 'right'] as const;

/** Las cajas y pesas de un platillo, en filas. */
function Load({ side, x }: { side: Side; x: number }) {
  const things = [
    ...Array.from({ length: side.weights }, () => 'weight'),
    ...Array.from({ length: side.boxes }, () => 'box'),
  ];
  const place = (list: string[], kind: string, base: number, perRow: number, size: number) =>
    list
      .filter((k) => k === kind)
      .map((_, i, all) => {
        const row = Math.floor(i / perRow);
        const inRow = Math.min(perRow, all.length - row * perRow);
        return {
          key: `${kind}${String(i)}`,
          x: x + ((i % perRow) - (inRow - 1) / 2) * (size + 4),
          y: base - row * (size + 4) - size / 2,
        };
      });
  const boxes = place(things, 'box', 200, 4, 34);
  const top = 200 - Math.ceil(side.boxes / 4) * 38;
  const weights = place(things, 'weight', top, 8, 16);
  return (
    <>
      {boxes.map((b) => (
        <g key={b.key}>
          <rect
            x={b.x - 17}
            y={b.y - 17}
            width={34}
            height={34}
            rx={5}
            className="fill-brand stroke-surface"
            strokeWidth={2}
          />
          <text x={b.x} y={b.y + 7} textAnchor="middle" className="fill-on-brand text-xl font-bold">
            ?
          </text>
        </g>
      ))}
      {weights.map((w) => (
        <circle key={w.key} cx={w.x} cy={w.y} r={8} className="fill-ink stroke-surface" />
      ))}
    </>
  );
}

/** Hasta dónde sube lo que hay en un platillo. */
const topOf = ({ boxes, weights }: Side) =>
  200 - Math.ceil(boxes / 4) * 38 - Math.ceil(weights / 8) * 20;

function Drawing({ left, right, full }: Pans<Side> & { full: Pans<Side> }) {
  // Con todo puesto: así no cambia de tamaño al ir quitando
  const top = Math.min(topOf(full.left), topOf(full.right)) - 10;
  return (
    <figure className="grid gap-1">
      <svg
        viewBox={`0 ${String(top)} 420 ${String(268 - top)}`}
        aria-hidden="true"
        className="mx-auto w-full max-w-xl"
      >
        <path
          d="M20 202H190M230 202H400"
          className="stroke-muted"
          strokeWidth={6}
          strokeLinecap="round"
        />
        <path
          d="M105 205V225H315V205M210 225V258M165 260H255"
          fill="none"
          className="stroke-muted"
          strokeWidth={6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Load side={left} x={105} />
        <Load side={right} x={315} />
      </svg>
      <figcaption className="text-muted grid grid-cols-2 gap-4 text-center">
        <span>{t.has(left.boxes, left.weights)}</span>
        <span>{t.has(right.boxes, right.weights)}</span>
      </figcaption>
    </figure>
  );
}

export const balance = define<
  Pans<Pan> & WithMistakes,
  Pans<Side>,
  { value: number },
  { value: number }
>({
  name: 'Balanza',
  detail: 'Descubrir cuánto pesa una caja con la balanza en equilibrio',
  icon: Scale,
  empty: { left: { boxes: '', weights: '' }, right: { boxes: '', weights: '' } },
  sample: {
    stem: 'La balanza está en equilibrio. Todas las cajas pesan lo mismo y cada bolita pesa 1 kg. ¿Cuántos kilos pesa una caja?',
    hint: 'Quita lo mismo de los dos lados: la balanza sigue en equilibrio.',
    explanation:
      'Quitamos 1 caja y 2 bolitas de cada lado: quedan 2 cajas iguales a 8 bolitas. Cada caja pesa 4 kg.',
    content: { left: { boxes: 3, weights: 2 }, right: { boxes: 1, weights: 10 } },
  },
  Form: ({ value, onChange, errors }) => (
    <div className="grid gap-4">
      <p className="text-muted">{t.rule}</p>
      <div className="grid gap-6 sm:grid-cols-2">
        {sides.map((side) => (
          <fieldset key={side} className="grid content-start gap-3">
            <legend className="mb-1 font-semibold">{t[side]}</legend>
            {(['boxes', 'weights'] as const).map((key) => (
              <Field
                key={key}
                label={t[key]}
                type="number"
                min={0}
                value={value[side][key]}
                onChange={(e) =>
                  onChange({
                    ...value,
                    [side]: { ...value[side], [key]: numberOrEmpty(e.target.value) },
                  })
                }
                error={errors[`${side}.${key}`]}
              />
            ))}
          </fieldset>
        ))}
      </div>
      <MistakesMore
        value={value.wrong}
        onChange={(change) => onChange({ ...value, ...change })}
        errors={errors}
      />
    </div>
  ),
  Answer: function Answer({ prompt, value, onChange, disabled }) {
    // Quitar cosas es para pensar: lo que se corrige es el número
    const [taken, setTaken] = useState<Side>({ boxes: 0, weights: 0 });
    const left = (side: Side): Side => ({
      boxes: side.boxes - taken.boxes,
      weights: side.weights - taken.weights,
    });
    const now = { left: left(prompt.left), right: left(prompt.right) };
    const weight = value?.value ?? 0;
    const step =
      'border-muted hover:bg-soft grid size-12 place-items-center rounded-full border-2 disabled:opacity-40';
    return (
      <div className="grid gap-5">
        <Drawing {...now} full={prompt} />
        {!disabled && (
          <div className="flex flex-wrap gap-2">
            {(['boxes', 'weights'] as const).map((key) => (
              <Button
                key={key}
                look="plain"
                disabled={now.left[key] === 0 || now.right[key] === 0}
                onClick={() => setTaken({ ...taken, [key]: taken[key] + 1 })}
              >
                {t.take[key]}
              </Button>
            ))}
            {taken.boxes + taken.weights > 0 && (
              <Button look="plain" onClick={() => setTaken({ boxes: 0, weights: 0 })}>
                <RotateCcw aria-hidden="true" className="-ml-1 inline size-5" /> {t.reset}
              </Button>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <button
            type="button"
            className={step}
            aria-label={t.less}
            disabled={disabled || weight <= 0}
            onClick={() => onChange({ value: weight - 1 })}
          >
            <Minus aria-hidden="true" />
          </button>
          <div className="w-32">
            <Field
              label={t.answer}
              type="number"
              min={0}
              max={1000}
              disabled={disabled}
              value={value?.value ?? ''}
              onChange={(e) =>
                onChange({
                  value: Math.min(1000, Math.max(0, Math.round(Number(e.target.value)))),
                })
              }
              className="text-center text-xl font-bold"
            />
          </div>
          <button
            type="button"
            className={step}
            aria-label={t.more}
            disabled={disabled}
            onClick={() => onChange({ value: Math.min(1000, weight + 1) })}
          >
            <Plus aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  },
  ready: (_, value) => value.value > 0,
  Solution: ({ solution }) => <p className="text-xl font-semibold">{solution.value}</p>,
});
