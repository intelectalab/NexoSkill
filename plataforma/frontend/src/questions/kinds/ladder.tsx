import { TriangleRight } from 'lucide-react';

import { Field } from '../../ui/Field';
import { texts } from '../texts';
import { define, numberOrEmpty } from './define';

const t = texts.ladder;

interface Distance {
  distance: number;
}

/** La pared, el piso y la escalera, a escala. */
function Drawing({ height, max, distance }: { height: number; max: number } & Distance) {
  const m = 100;
  const [w, h] = [(max + 1.6) * m, (height + 0.9) * m];
  const wall = w - 0.8 * m;
  const floor = h - 0.4 * m;
  const top = floor - height * m;
  const foot = wall - distance * m;
  const thick = height * 1.6;
  const rungs = Math.round(height * 2.5);
  return (
    <svg
      viewBox={`0 0 ${String(w)} ${String(h)}`}
      aria-hidden="true"
      className="bg-soft mx-auto w-full rounded-xl"
      style={{ maxWidth: `calc(46dvh * ${String(w / h)})` }}
    >
      <rect x={wall} y={0} width={w - wall} height={h} className="fill-line" />
      <rect x={0} y={floor} width={w} height={h - floor} className="fill-muted" />
      <g className="stroke-brand" strokeWidth={thick} strokeLinecap="round">
        <path
          d={`M${String(foot)} ${String(floor)}L${String(wall)} ${String(top)}M${String(foot - 0.35 * m)} ${String(floor)}L${String(wall - 0.35 * m)} ${String(top)}`}
        />
        {Array.from({ length: rungs - 1 }, (_, i) => {
          const part = (i + 1) / rungs;
          const x = foot + (wall - foot) * part;
          const y = floor + (top - floor) * part;
          return (
            <path
              key={i}
              d={`M${String(x - 0.35 * m)} ${String(y)}H${String(x)}`}
              strokeWidth={thick * 0.7}
            />
          );
        })}
      </g>
    </svg>
  );
}

export const safeLadder = define<
  { height: number | ''; margin: number | '' },
  { height: number; max: number },
  Distance,
  Distance
>({
  name: 'Escalera segura',
  detail: 'Separar la escalera de la pared lo justo',
  icon: TriangleRight,
  empty: { height: 4, margin: 0.2 },
  sample: {
    stem: 'Vas a apoyar una escalera a 4 metros de altura. ¿Cuánto separas la base de la pared?',
    hint: 'Por cada 4 metros de altura, 1 metro de separación.',
    explanation:
      'Muy cerca, la escalera cae hacia atrás; muy lejos, la base resbala. La regla es 4 a 1.',
    content: { height: 4, margin: 0.2 },
  },
  Form: ({ value, onChange, errors }) => (
    <div className="grid gap-4">
      <p className="text-muted">{t.rule}</p>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        {(['height', 'margin'] as const).map((key) => (
          <Field
            key={key}
            label={t[key]}
            hint={t.hints[key]}
            type="number"
            step="any"
            value={value[key]}
            onChange={(e) => onChange({ ...value, [key]: numberOrEmpty(e.target.value) })}
            error={errors[key]}
          />
        ))}
      </div>
    </div>
  ),
  Answer: ({ prompt, value, onChange, disabled }) => {
    const distance = value?.distance ?? 0;
    return (
      <div className="grid gap-3">
        <Drawing {...prompt} distance={distance} />
        <label className="grid gap-1">
          <span className="flex flex-wrap justify-between gap-x-4">
            <span className="font-semibold">{t.slide}</span>
            <strong className="text-xl tabular-nums">{t.meters(distance)}</strong>
          </span>
          <input
            type="range"
            min={0}
            max={prompt.max}
            step={0.05}
            value={distance}
            aria-valuetext={t.meters(distance)}
            disabled={disabled}
            onChange={(e) => onChange({ distance: Number(e.target.value) })}
            className="accent-brand h-12 w-full"
          />
        </label>
        <p className="text-muted">{t.support(prompt.height)}</p>
      </div>
    );
  },
  ready: (_, value) => value.distance > 0,
  Solution: ({ prompt, solution }) => (
    <div className="grid gap-2">
      <p className="font-semibold">{t.meters(solution.distance)}</p>
      <Drawing {...prompt} distance={solution.distance} />
    </div>
  ),
});
