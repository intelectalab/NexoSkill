import { Rotate3d } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';

import { Field } from '../../ui/Field';
import { FormulaField } from '../../ui/FormulaField';
import { texts } from '../texts';
import { type Chip, define, numberOrEmpty } from './define';
import { DragSvg } from './DragSvg';
import { Chosen, option, OptionsAnswer, OptionsForm, type Option } from './options';
import { Slide } from './Slide';

const t = texts.surface;
type Heights = (number | null)[][];

/** La superficie en perspectiva: se dibujan primero los cuadros de atrás. */
function tiles(heights: Heights, turn: number, tilt: number) {
  const all = heights.flat().filter((z) => z !== null);
  const [low, high] = [Math.min(...all), Math.max(...all)];
  const tall = high - low || 1;
  const last = heights.length - 1;
  const [a, b] = [(turn * Math.PI) / 180, (tilt * Math.PI) / 180];
  const point = (r: number, c: number) => {
    const z = heights[r]?.[c];
    if (z == null) return null;
    const [x, y, h] = [(c / last) * 2 - 1, (r / last) * 2 - 1, ((z - low) / tall) * 1.5 - 0.75];
    const [across, deep] = [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
    return {
      x: across,
      y: deep * Math.sin(b) - h * Math.cos(b),
      near: deep * Math.cos(b) + h * Math.sin(b),
      part: (z - low) / tall,
    };
  };
  return Array.from({ length: last * last }, (_, i) => {
    const [r, c] = [Math.floor(i / last), i % last];
    const corners = [point(r, c), point(r, c + 1), point(r + 1, c + 1), point(r + 1, c)];
    const whole = corners.filter((p) => p !== null);
    if (whole.length < 4) return null;
    return {
      d: `M${whole.map((p) => `${p.x.toFixed(3)} ${p.y.toFixed(3)}`).join('L')}Z`,
      near: whole.reduce((sum, p) => sum + p.near, 0),
      part: whole.reduce((sum, p) => sum + p.part, 0) / 4,
    };
  })
    .filter((tile) => tile !== null)
    .sort((p, q) => p.near - q.near);
}

/** Cómo sube y baja por el medio, para quien no la ve. */
const inWords = (heights: Heights) => {
  const middle = Math.floor(heights.length / 2);
  const read = (list: (number | null | undefined)[]) =>
    [0, 0.25, 0.5, 0.75, 1]
      .map((part) => list[Math.round(part * (list.length - 1))])
      .map((z) => (z == null ? '—' : String(Math.round(z * 100) / 100)))
      .join(', ');
  return t.inWords(read(heights[middle] ?? []), read(heights.map((row) => row[middle])));
};

function Turning({ heights }: { heights: Heights }) {
  const [{ turn, tilt }, setView] = useState({ turn: 35, tilt: 30 });
  const held = useRef({ x: 0, y: 0, turn, tilt });
  const drawn = useMemo(() => tiles(heights, turn, tilt), [heights, turn, tilt]);
  const limit = (n: number) => Math.round(Math.max(5, Math.min(85, n)));
  return (
    <div className="mx-auto grid w-full max-w-lg gap-2">
      <p className="text-muted">{t.help}</p>
      <DragSvg
        viewBox="-1.5 -1.3 3 2.6"
        role="img"
        aria-label={inWords(heights)}
        className="border-line bg-surface w-full rounded-xl border"
        onMove={(x, y, first) => {
          if (first) held.current = { x, y, turn, tilt };
          const from = held.current;
          setView({
            turn: Math.round(from.turn - (x - from.x) * 240 + 720) % 360,
            tilt: limit(from.tilt + (y - from.y) * 120),
          });
        }}
      >
        {drawn.map(({ d, part }) => (
          <g key={d}>
            <path d={d} className="fill-surface" />
            <path
              d={d}
              className="fill-brand stroke-brand-ink"
              fillOpacity={0.15 + part * 0.75}
              strokeWidth={0.006}
              strokeLinejoin="round"
            />
          </g>
        ))}
      </DragSvg>
      <div className="grid grid-cols-2 gap-6">
        <Slide
          label={t.turn}
          shown={`${String(turn)}°`}
          value={turn}
          min={0}
          max={359}
          step={1}
          disabled={false}
          onChange={(next) => setView({ turn: next, tilt })}
        />
        <Slide
          label={t.tilt}
          shown={`${String(tilt)}°`}
          value={tilt}
          min={5}
          max={85}
          step={1}
          disabled={false}
          onChange={(next) => setView({ turn, tilt: next })}
        />
      </div>
    </div>
  );
}

export const surface = define<
  { surface: string; size: number | ''; options: Option[] },
  { heights: Heights; options: Chip[] },
  { selected: string },
  { selected: string }
>({
  name: 'Superficie en 3D',
  detail: 'Girarla y reconocer cuál es',
  icon: Rotate3d,
  empty: { surface: '', size: 2, options: [option('', true), option(''), option('')] },
  sample: {
    stem: 'Gira la superficie. ¿Cuál es su ecuación?',
    hint: 'Mira los cortes: en una dirección la curva sube y en la otra baja.',
    explanation:
      'Al avanzar por x la curva sube, como `x^2`; al avanzar por y baja, como `-y^2`. Es una silla de montar.',
    content: {
      surface: 'x^2 - y^2',
      size: 2,
      options: [
        option('`z = x^2 - y^2`', true),
        option('`z = x^2 + y^2`', false, 'Esa sube en las dos direcciones, como un cuenco.'),
        option('`z = x^2`', false, 'Esa queda plana al avanzar por y, como un canal.'),
        option('`z = x + y`', false, 'Esa es un plano: no tiene curvas.'),
      ],
    },
  },
  Form: ({ value, onChange, errors }) => (
    <div className="grid gap-4">
      <FormulaField
        label={t.formula}
        hint={t.formulaHint}
        value={value.surface}
        onValue={(next) => onChange({ ...value, surface: next })}
        error={errors.surface}
      />
      <div className="sm:max-w-xs">
        <Field
          label={t.size}
          type="number"
          min={1}
          max={10}
          value={value.size}
          onChange={(e) => onChange({ ...value, size: numberOrEmpty(e.target.value) })}
          error={errors.size}
        />
      </div>
      <OptionsForm
        value={value}
        onChange={(next) => onChange({ ...value, ...next })}
        errors={errors}
        many={false}
        max={6}
      />
    </div>
  ),
  Answer: ({ prompt, value, onChange, ...props }) => (
    <div className="grid gap-5">
      <Turning heights={prompt.heights} />
      <OptionsAnswer
        {...props}
        prompt={prompt}
        many={false}
        chosen={value ? [value.selected] : []}
        onPick={(selected) => onChange({ selected })}
      />
    </div>
  ),
  ready: (_, value) => value.selected !== '',
  Solution: ({ prompt, solution }) => <Chosen options={prompt.options} id={solution.selected} />,
});
