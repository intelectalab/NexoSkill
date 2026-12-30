import { TrendingUp } from 'lucide-react';

import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { FormulaField } from '../../ui/FormulaField';
import { Select } from '../../ui/Select';
import { texts } from '../texts';
import { define, numberOrEmpty } from './define';
import { onDrag } from './drag';
import { MistakesMore, type WithMistakes } from './mistakes';
import { lineThrough, Plane } from './Plane';
import { Slide } from './Slide';

const t = texts.tangent;

interface Curve {
  size: number;
  show_slope: boolean;
  heights: (number | null)[];
}

/** La altura y la pendiente en un punto, leídas del mismo dibujo que ve el alumno. */
function at({ size, heights }: Curve, x: number): { y: number; slope: number } | null {
  const step = (2 * size) / (heights.length - 1);
  const i = Math.min(heights.length - 2, Math.max(1, Math.round((x + size) / step)));
  const [a, y, b] = [heights[i - 1], heights[i], heights[i + 1]];
  return a == null || y == null || b == null ? null : { y, slope: (b - a) / (2 * step) };
}

function Drawing({
  curve,
  points,
  tone,
  onMove,
}: {
  curve: Curve;
  points: number[];
  tone: { line: string; dot: string };
  onMove?: ((x: number) => void) | undefined;
}) {
  const { size, heights } = curve;
  return (
    <div className="mx-auto w-full max-w-md">
      <Plane
        size={size}
        aria-hidden="true"
        {...onDrag(onMove && ((x) => onMove(Math.round((x * 2 - 1) * size * 20) / 20)))}
      >
        <path
          d={lineThrough(
            heights.map((y, i) => ({ x: -size + (2 * size * i) / (heights.length - 1), y })),
          )}
          fill="none"
          className="stroke-muted"
          strokeWidth={size / 60}
          strokeLinejoin="round"
        />
        {points.map((x) => {
          const here = at(curve, x);
          if (here === null) return null;
          const reach = (size * 0.4) / Math.hypot(1, here.slope);
          return (
            <g key={x}>
              <path
                d={`M${String(x - reach)} ${String(here.y - reach * here.slope)}L${String(x + reach)} ${String(here.y + reach * here.slope)}`}
                className={tone.line}
                strokeWidth={size / 45}
                strokeLinecap="round"
              />
              <circle
                cx={x}
                cy={here.y}
                r={size / 26}
                className={`stroke-surface ${tone.dot}`}
                strokeWidth={size / 90}
              />
            </g>
          );
        })}
      </Plane>
    </div>
  );
}

export const tangent = define<
  WithMistakes & {
    curve: string;
    size: number;
    slope: number | '';
    margin: number | '';
    show_slope: boolean;
  },
  Curve,
  { x: number },
  { x: number[] }
>({
  name: 'Recta tangente',
  detail: 'Llevar el punto donde la curva tiene cierta pendiente',
  icon: TrendingUp,
  empty: { curve: '', size: 5, slope: 0, margin: 0.15, show_slope: true },
  sample: {
    stem: 'Lleva el punto a un lugar de `f(x) = x^3/3 - 4x` donde la recta tangente sea horizontal.',
    hint: 'Una recta horizontal tiene pendiente cero. Mira dónde la curva deja de subir y empieza a bajar.',
    explanation:
      'La derivada es `x^2 - 4`, que vale cero en x = 2 y en x = -2. En esos puntos la curva deja de subir o de bajar.',
    content: { curve: 'x^3/3 - 4x', size: 10, slope: 0, margin: 0.2, show_slope: true },
  },
  Form: ({ value, onChange, errors }) => (
    <div className="grid gap-4">
      <FormulaField
        label={t.curve}
        hint={t.curveHint}
        value={value.curve}
        onValue={(curve) => onChange({ ...value, curve })}
        error={errors.curve}
      />
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Select
          label={texts.matchChart.size}
          options={{ 5: texts.matchChart.sizes(5), 10: texts.matchChart.sizes(10) }}
          value={value.size}
          onChange={(e) => onChange({ ...value, size: Number(e.target.value) })}
          error={errors.size}
        />
        {(
          [
            ['slope', t.slope, t.slopeHint],
            ['margin', t.margin, t.marginHint],
          ] as const
        ).map(([key, label, hint]) => (
          <Field
            key={key}
            label={label}
            hint={hint}
            type="number"
            step="any"
            value={value[key]}
            onChange={(e) => onChange({ ...value, [key]: numberOrEmpty(e.target.value) })}
            error={errors[key]}
          />
        ))}
      </div>
      <Check
        checked={value.show_slope}
        onChange={(e) => onChange({ ...value, show_slope: e.target.checked })}
      >
        {t.show}
      </Check>
      <MistakesMore
        hint={texts.typical.wrongPointHint}
        value={value.wrong}
        onChange={(change) => onChange({ ...value, ...change })}
        errors={errors}
      />
    </div>
  ),
  Answer: ({ prompt, value, onChange, disabled }) => {
    const x = value?.x ?? prompt.size / 10;
    const put = (next: number) => onChange({ x: next });
    return (
      <div className="grid gap-3">
        {!disabled && <p className="text-muted">{t.help}</p>}
        <Drawing
          curve={prompt}
          points={[x]}
          tone={{ line: 'stroke-brand', dot: 'fill-brand' }}
          onMove={disabled ? undefined : put}
        />
        <Slide
          label={t.point}
          shown={t.reads(x, prompt.show_slope ? (at(prompt, x)?.slope ?? null) : null)}
          value={x}
          min={-prompt.size}
          max={prompt.size}
          step={0.05}
          disabled={disabled}
          onChange={put}
        />
      </div>
    );
  },
  ready: () => true,
  Solution: ({ prompt, solution }) => (
    <div className="grid gap-2">
      <p className="font-semibold">{t.places(solution.x)}</p>
      <Drawing curve={prompt} points={solution.x} tone={{ line: 'stroke-ok', dot: 'fill-ok' }} />
    </div>
  ),
});
