import { Spline } from 'lucide-react';
import type { PointerEvent } from 'react';

import { Field } from '../../ui/Field';
import { Select } from '../../ui/Select';
import { texts } from '../texts';
import { define, numberOrEmpty } from './define';
import { lineThrough, Plane } from './Plane';

const t = texts.curve;
const SIZE = 8;

type Move = 'h' | 'v' | 'c';
type Family = 'line' | 'parabola' | 'abs' | 'root' | 'sine';
type Moves = Partial<Record<Move, number>>;

const start = { h: 0, v: 0, c: 1 };
const shapes: Record<Family, (x: number) => number> = {
  line: (x) => x,
  parabola: (x) => x * x,
  abs: Math.abs,
  root: Math.sqrt,
  sine: Math.sin,
};
const movesOf = (family: Family): Move[] =>
  family === 'line' || family === 'sine' ? ['v', 'c'] : ['h', 'v', 'c'];

const lineOf = (family: Family, moves: Moves) => {
  const { h, v, c } = { ...start, ...moves };
  return lineThrough(
    Array.from({ length: 321 }, (_, i) => {
      const x = -SIZE + (2 * SIZE * i) / 320;
      return { x, y: Math.max(-30, Math.min(30, c * shapes[family](x - h) + v)) };
    }).map(({ x, y }) => ({ x, y: Number.isNaN(shapes[family](x - h)) ? null : y })),
  );
};

const half = (n: number, most: number) =>
  Math.max(-most, Math.min(most, Math.round(n * 2) / 2)) || 0;

function Curve({
  family,
  moves,
  target,
  onDrag,
}: {
  family: Family;
  moves: Moves;
  /** La correcta, al cerrar la pregunta. */
  target?: Moves;
  onDrag?: ((h: number, v: number) => void) | undefined;
}) {
  const { h, v } = { ...start, ...moves };
  const drag = (e: PointerEvent<SVGSVGElement>) => {
    if (onDrag === undefined || (e.type === 'pointermove' && e.buttons === 0)) return;
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId);
    const box = e.currentTarget.getBoundingClientRect();
    if (box.width === 0) return;
    onDrag(
      half(((e.clientX - box.left) / box.width) * 2 * SIZE - SIZE, 6),
      half(SIZE - ((e.clientY - box.top) / box.height) * 2 * SIZE, 6),
    );
  };
  return (
    <div className="mx-auto w-full max-w-md">
      <Plane
        size={SIZE}
        aria-hidden="true"
        onPointerDown={drag}
        onPointerMove={drag}
        style={onDrag && { touchAction: 'none', cursor: 'move' }}
      >
        <path
          d={lineOf(family, target ?? {})}
          fill="none"
          className={target ? 'stroke-ok' : 'stroke-muted'}
          strokeWidth={target ? 0.14 : 0.07}
          strokeDasharray={target ? undefined : '0.25 0.2'}
        />
        {!target && (
          <>
            <path
              d={lineOf(family, moves)}
              fill="none"
              className="stroke-brand"
              strokeWidth={0.14}
              strokeLinejoin="round"
            />
            <circle
              cx={h}
              cy={v}
              r={0.38}
              className="fill-brand stroke-surface"
              strokeWidth={0.1}
            />
          </>
        )}
      </Plane>
    </div>
  );
}

const limits: Record<Move, number> = { h: 6, v: 6, c: 4 };

export const curveDrag = define<
  { family: Family; h: number | ''; v: number | ''; c: number | '' },
  { family: Family; moves: Move[] },
  Moves,
  Moves
>({
  name: 'Mover una curva',
  detail: 'Llevar una gráfica a su sitio',
  icon: Spline,
  empty: { family: 'parabola', h: '', v: '', c: 1 },
  stemHint: 'Escribe a dónde hay que llevarla, como «Mueve la parábola hasta `y = (x - 2)^2 - 1`».',
  sample: {
    stem: 'Mueve la parábola hasta que sea `y = (x - 2)^2 - 3`.',
    hint: 'El vértice está donde el cuadrado vale cero.',
    explanation:
      'El vértice de `y = (x - 2)^2 - 3` es el punto (2, −3): 2 a la derecha y 3 hacia abajo. No se abre ni se cierra.',
    content: { family: 'parabola', h: 2, v: -3, c: 1 },
  },
  Form: ({ value, onChange, errors }) => (
    <div className="grid gap-4">
      <p className="text-muted">{t.rule}</p>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Select
          label={t.family}
          options={t.families}
          value={value.family}
          onChange={(e) => onChange({ ...value, family: e.target.value as Family, h: 0 })}
          error={errors.family}
        />
        {movesOf(value.family).map((key) => (
          <Field
            key={key}
            label={t.moves[key]}
            hint={t.hints[key]}
            type="number"
            step={0.5}
            min={-limits[key]}
            max={limits[key]}
            value={value[key]}
            onChange={(e) => onChange({ ...value, [key]: numberOrEmpty(e.target.value) })}
            error={errors[key]}
          />
        ))}
      </div>
      <Curve
        family={value.family}
        moves={{ h: value.h || 0, v: value.v || 0, c: value.c === '' ? 1 : value.c }}
      />
    </div>
  ),
  Answer: ({ prompt, value, onChange, disabled }) => {
    const now = {
      ...Object.fromEntries(prompt.moves.map((m) => [m, start[m]])),
      ...value,
    } as Moves;
    return (
      <div className="grid gap-4">
        {!disabled && <p className="text-muted">{t.help}</p>}
        <Curve
          family={prompt.family}
          moves={now}
          onDrag={
            disabled
              ? undefined
              : (h, v) => onChange({ ...now, v, ...(prompt.moves.includes('h') ? { h } : {}) })
          }
        />
        <div className="grid gap-x-6 gap-y-2 sm:grid-cols-3">
          {prompt.moves.map((move) => (
            <label key={move} className="grid gap-0.5">
              <span className="flex justify-between gap-3">
                <span className="font-semibold">{t.moves[move]}</span>
                <strong className="tabular-nums">{now[move]}</strong>
              </span>
              <input
                type="range"
                min={-limits[move]}
                max={limits[move]}
                step={0.5}
                value={now[move]}
                disabled={disabled}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  // Con cero, la curva sería una raya: se la salta
                  const skip = move === 'c' && next === 0 ? ((now.c ?? 1) > 0 ? -0.5 : 0.5) : next;
                  onChange({ ...now, [move]: skip });
                }}
                className="accent-brand h-11 w-full"
              />
            </label>
          ))}
        </div>
      </div>
    );
  },
  ready: (prompt, value) => prompt.moves.some((m) => value[m] !== start[m]),
  Solution: ({ prompt, solution }) => (
    <div className="grid gap-2">
      <Curve family={prompt.family} moves={{}} target={solution} />
      <p className="text-center">
        {prompt.moves.map((m) => `${t.moves[m]}: ${String(solution[m])}`).join(' · ')}
      </p>
    </div>
  ),
});
