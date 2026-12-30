import { ChartNoAxesCombined } from 'lucide-react';
import { useRef } from 'react';

import { Field } from '../../ui/Field';
import { Formula } from '../../ui/Formula';
import { FormulaField } from '../../ui/FormulaField';
import { Select } from '../../ui/Select';
import { texts } from '../texts';
import { define } from './define';
import { DragSvg } from './DragSvg';
import { MistakesMore, type WithMistakes } from './mistakes';
import { Slide } from './Slide';
import { fixed, VariablesForm, type Varied } from './variables';

const t = texts.wave;

interface Shape {
  start: number;
  end: number;
  tau: number;
}
type Handle = keyof Shape;
interface Axis {
  low: number;
  high: number;
  step: number;
  time: number;
}
interface Prompt {
  ask: keyof typeof t.asks;
  name: string;
  unit: string;
  axis: Axis;
}

const [LEFT, WIDE, TOP, HIGH] = [62, 440, 24, 238];
const f = (n: number) => n.toFixed(1);
const tidy = (n: number) => Math.round(n * 1e6) / 1e6;
const valueAt = ({ start, end, tau }: Shape, time: number) =>
  end + (start - end) * Math.exp(-time / tau);
const handles: Handle[] = ['start', 'tau', 'end'];

const first = ({ time }: Axis): Shape => ({ start: 0, end: 0, tau: tidy(time / 4) });

function Graph({
  prompt: { axis, name, unit },
  shape,
  tone,
  onMove,
}: {
  prompt: Prompt;
  shape: Shape;
  tone: string;
  onMove?: ((change: Partial<Shape>) => void) | undefined;
}) {
  const held = useRef<Handle>('start');
  const { low, high, time, step } = axis;
  const x = (at: number) => LEFT + (at / time) * WIDE;
  const y = (value: number) => TOP + ((high - value) / (high - low)) * HIGH;
  const places: Record<Handle, [number, number]> = {
    start: [x(0), y(shape.start)],
    tau: [x(shape.tau), y(valueAt(shape, shape.tau))],
    end: [x(time), y(shape.end)],
  };
  const marks = [0, 1, 2, 3, 4, 5];
  return (
    <DragSvg
      viewBox="0 0 520 312"
      aria-hidden="true"
      className="border-line bg-surface w-full rounded-xl border"
      onMove={
        onMove &&
        ((px, py, isFirst) => {
          const [ax, ay] = [px * 520, py * 312];
          if (isFirst) {
            const away = handles.map((h) => Math.hypot(ax - places[h][0], ay - places[h][1]));
            held.current = handles[away.indexOf(Math.min(...away))] ?? 'start';
          }
          if (held.current === 'tau') {
            const small = time / 100;
            const at = Math.round((((ax - LEFT) / WIDE) * time) / small) * small;
            onMove({ tau: tidy(Math.max(small, Math.min(time / 2, at))) });
            return;
          }
          const value = Math.round((high - ((ay - TOP) / HIGH) * (high - low)) / step) * step;
          onMove({ [held.current]: tidy(Math.max(low, Math.min(high, value))) });
        })
      }
    >
      <g className="fill-muted text-[22px] sm:text-[0.9375rem]">
        {marks.map((i) => {
          const [value, at] = [low + ((high - low) * i) / 5, (time * i) / 5];
          return (
            <g key={i}>
              <path
                d={`M${f(LEFT)} ${f(y(value))}H${f(LEFT + WIDE)}M${f(x(at))} ${f(TOP)}V${f(TOP + HIGH)}`}
                className="stroke-line"
                strokeWidth={1.5}
              />
              <text x={LEFT - 8} y={y(value) + 5} textAnchor="end">
                {tidy(Math.round(value * 1000) / 1000)}
              </text>
              <text x={x(at)} y={TOP + HIGH + 22} textAnchor="middle">
                {tidy(at)}
              </text>
            </g>
          );
        })}
        <text x={LEFT + WIDE} y={TOP + HIGH + 46} textAnchor="end">
          t, {t.time}
        </text>
        <text x={LEFT + 6} y={16}>
          {name}
          {unit && `, ${unit}`}
        </text>
      </g>
      <path
        d={`M${f(LEFT)} ${f(y(0))}H${f(LEFT + WIDE)}`}
        className="stroke-muted"
        strokeWidth={2.5}
      />
      <g className={tone}>
        <path
          d={Array.from({ length: 101 }, (_, i) => {
            const at = (time * i) / 100;
            return `${i === 0 ? 'M' : 'L'}${f(x(at))} ${f(y(valueAt(shape, at)))}`;
          }).join('')}
          fill="none"
          strokeWidth={4.5}
          strokeLinejoin="round"
        />
        {handles.map((h) => (
          <circle key={h} cx={places[h][0]} cy={places[h][1]} r={10} />
        ))}
      </g>
    </DragSvg>
  );
}

export const timeFunction = define<
  Varied &
    WithMistakes & {
      ask: Prompt['ask'];
      name: string;
      unit: string;
      start: string;
      end: string;
      tau: string;
    },
  Prompt,
  Partial<Shape> & { text?: string },
  Shape & { formula: string }
>({
  name: 'Escribir y graficar f(t)',
  detail: 'Una carga o un enfriamiento: su función y su gráfica',
  icon: ChartNoAxesCombined,
  empty: { ...fixed, ask: 'both', name: 'v', unit: '', start: '', end: '', tau: '' },
  stemHint: texts.stages.stemHint,
  sample: {
    stem: 'Un condensador descargado se conecta a {V} voltios a través de una resistencia. La constante de tiempo es {T} segundos. Escribe su voltaje y dibújalo.',
    hint: 'Empieza en 0 y se acerca a {V}. En {T} segundos hace el 63 % del camino.',
    explanation:
      'Llega a {V} y le falta cada vez menos: `v = {V} - {V}*e^(-t/{T})`. En t = 0 vale 0.',
    content: {
      variables: [
        { name: 'V', from: 6, to: 24, step: 6 },
        { name: 'T', from: 2, to: 5, step: 1 },
      ],
      rules: '',
      ask: 'both',
      name: 'v',
      unit: 'V',
      start: '0',
      end: 'V',
      tau: 'T',
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <p className="text-muted">{t.rule}</p>
      <div className="grid items-start gap-4 sm:grid-cols-3">
        <Select
          label={t.ask}
          options={t.asks}
          value={value.ask}
          onChange={(e) => onChange({ ...value, ask: e.target.value as Prompt['ask'] })}
          error={errors.ask}
        />
        <Field
          label={t.name}
          value={value.name}
          maxLength={1}
          autoCapitalize="none"
          onChange={(e) => onChange({ ...value, name: e.target.value })}
          error={errors.name}
        />
        <Field
          label={t.unit}
          value={value.unit}
          maxLength={20}
          autoCapitalize="none"
          onChange={(e) => onChange({ ...value, unit: e.target.value })}
          error={errors.unit}
        />
      </div>
      {(['start', 'end', 'tau'] as const).map((key) => (
        <FormulaField
          key={key}
          compact
          label={t[key]}
          hint={key === 'tau' ? t.tauHint : undefined}
          value={value[key]}
          onValue={(text) => onChange({ ...value, [key]: text })}
          error={errors[key]}
        />
      ))}
      <VariablesForm
        value={value}
        onChange={(next) => onChange({ ...value, ...next })}
        errors={errors}
      />
      {value.ask !== 'graph' && (
        <MistakesMore
          hint={texts.typical.wrongWaveHint}
          value={value.wrong}
          onChange={(change) => onChange({ ...value, ...change })}
          errors={errors}
        />
      )}
    </>
  ),
  Answer: ({ prompt, value, onChange, disabled }) => {
    const { axis, unit } = prompt;
    const shape = { ...first(axis), ...value };
    const move = (change: Partial<Shape>) =>
      onChange({
        ...value,
        start: shape.start,
        end: shape.end,
        tau: shape.tau,
        ...change,
      });
    return (
      <div className="grid gap-5">
        {prompt.ask !== 'graph' && (
          <FormulaField
            visual
            label={t.formula(prompt.name)}
            hint={disabled ? undefined : t.formulaHint}
            value={value?.text ?? ''}
            disabled={disabled}
            onValue={(text) => onChange({ ...value, text })}
            className="text-xl"
          />
        )}
        {prompt.ask !== 'formula' && (
          <div className="grid gap-3">
            {!disabled && <p className="text-muted">{t.help}</p>}
            <Graph
              prompt={prompt}
              shape={shape}
              tone="fill-brand stroke-brand"
              onMove={disabled ? undefined : move}
            />
            <div className="grid gap-x-6 gap-y-2 sm:grid-cols-3">
              {handles.map((key) => (
                <Slide
                  key={key}
                  label={t.handles[key]}
                  shown={`${String(shape[key])} ${key === 'tau' ? 's' : unit}`.trim()}
                  value={shape[key]}
                  min={key === 'tau' ? axis.time / 100 : axis.low}
                  max={key === 'tau' ? axis.time / 2 : axis.high}
                  step={key === 'tau' ? axis.time / 100 : axis.step}
                  disabled={disabled}
                  onChange={(next) => move({ [key]: tidy(next) })}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    );
  },
  ready: (prompt, value) =>
    (prompt.ask === 'graph' || (value.text ?? '').trim() !== '') &&
    (prompt.ask === 'formula' || value.tau !== undefined),
  Solution: ({ prompt, solution }) => (
    <div className="grid gap-2">
      <p className="text-xl">
        <Formula text={`${prompt.name}(t) = ${solution.formula}`} />
      </p>
      {prompt.ask !== 'formula' && (
        <Graph prompt={prompt} shape={solution} tone="fill-ok stroke-ok" />
      )}
    </div>
  ),
});
