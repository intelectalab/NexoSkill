import { ChartColumn } from 'lucide-react';
import type { PointerEvent } from 'react';

import { Field } from '../../ui/Field';
import { texts } from '../texts';
import { type Chip, define, numberOrEmpty, removeAt, replaceAt } from './define';
import { Rows } from './rows';

const t = texts.chart;

interface Bar {
  label: string;
  value: number | '';
}
interface Scale {
  max: number;
  step: number;
  unit: string;
}
interface Values {
  values: Record<string, number>;
}
const noBar: Bar = { label: '', value: '' };

/** Al paso más cercano, sin restos como 0.30000000000000004. */
const snap = (value: number, { max, step }: Scale) =>
  Number((Math.min(max, Math.max(0, Math.round(value / step) * step)) || 0).toFixed(6));

function Bars({
  bars,
  scale,
  values,
  onSet,
}: {
  bars: Chip[];
  scale: Scale;
  onSet?: ((id: string, value: number) => void) | undefined;
} & Values) {
  const drag = (id: string) => (e: PointerEvent<HTMLElement>) => {
    if (onSet === undefined || (e.type === 'pointermove' && e.buttons === 0)) return;
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId);
    const box = e.currentTarget.getBoundingClientRect();
    if (box.height > 0) onSet(id, snap(((box.bottom - e.clientY) / box.height) * scale.max, scale));
  };
  return (
    <figure aria-hidden="true" className="grid gap-1">
      {scale.unit && <figcaption className="text-muted">{scale.unit}</figcaption>}
      <div className="flex gap-2">
        <div className="text-muted relative my-3 w-12 shrink-0 text-right text-[0.9375rem] tabular-nums">
          {[0, 0.25, 0.5, 0.75, 1].map((part) => (
            <span
              key={part}
              className="absolute right-0 translate-y-1/2"
              style={{ bottom: `${String(part * 100)}%` }}
            >
              {Number((scale.max * part).toFixed(2))}
            </span>
          ))}
        </div>
        <div className="border-muted relative my-3 flex h-60 flex-1 gap-1 border-b-2 border-l-2 sm:gap-3 sm:px-3">
          {[0.25, 0.5, 0.75, 1].map((part) => (
            <span
              key={part}
              className="border-line absolute inset-x-0 border-t"
              style={{ bottom: `${String(part * 100)}%` }}
            />
          ))}
          {bars.map(({ id }) => {
            const value = values[id] ?? 0;
            return (
              <span
                key={id}
                onPointerDown={drag(id)}
                onPointerMove={drag(id)}
                className={`relative flex-1 ${onSet ? 'cursor-ns-resize touch-none' : ''}`}
              >
                <span
                  className="bg-brand absolute inset-x-[8%] bottom-0 rounded-t-md"
                  style={{ height: `${String((value / scale.max) * 100)}%` }}
                />
                <span
                  className="absolute inset-x-0 text-center font-bold tabular-nums"
                  style={{ bottom: `min(${String((value / scale.max) * 100)}%, 100% - 1.6rem)` }}
                >
                  <span className="bg-surface/90 rounded px-1">{value}</span>
                </span>
              </span>
            );
          })}
        </div>
      </div>
      <div className="flex gap-1 pl-14 sm:gap-3 sm:px-3 sm:pl-17">
        {bars.map(({ id, text }) => (
          <span key={id} className="flex-1 text-center text-[0.9375rem] leading-tight break-words">
            {text}
          </span>
        ))}
      </div>
    </figure>
  );
}

export const buildChart = define<
  { bars: Bar[]; max: number | ''; step: number | ''; unit: string },
  { bars: Chip[] } & Scale,
  Values,
  Values
>({
  name: 'Armar el gráfico',
  detail: 'Subir cada barra hasta el valor de los datos',
  icon: ChartColumn,
  empty: { bars: [noBar, noBar, noBar], max: '', step: '', unit: '' },
  stemHint: 'Escribe aquí los datos que el alumno llevará al gráfico.',
  sample: {
    stem: 'En la biblioteca se prestaron **40 libros en marzo**, **el doble en abril** y **10 menos que en abril en mayo**. Arma el gráfico.',
    hint: 'Primero calcula abril: el doble de 40.',
    explanation: 'Marzo: 40. Abril: 2 × 40 = 80. Mayo: 80 − 10 = 70.',
    content: {
      bars: [
        { label: 'Marzo', value: 40 },
        { label: 'Abril', value: 80 },
        { label: 'Mayo', value: 70 },
      ],
      max: 100,
      step: 10,
      unit: 'Libros prestados',
    },
  },
  Form: ({ value, onChange, errors }) => (
    <div className="grid gap-6">
      <Rows
        label={t.label}
        hint={t.hint}
        error={errors.bars}
        count={value.bars.length}
        min={2}
        max={8}
        add={t.add}
        onAdd={() => onChange({ ...value, bars: [...value.bars, noBar] })}
        onRemove={(i) => onChange({ ...value, bars: removeAt(value.bars, i) })}
      >
        {(i) => {
          const row = value.bars[i] ?? noBar;
          const set = (change: Partial<Bar>) =>
            onChange({ ...value, bars: replaceAt(value.bars, i, { ...row, ...change }) });
          return (
            <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
              <Field
                label={t.bar(i + 1)}
                value={row.label}
                maxLength={30}
                onChange={(e) => set({ label: e.target.value })}
                error={errors[`bars.${String(i)}.label`]}
              />
              <Field
                label={t.value(i + 1)}
                type="number"
                step="any"
                value={row.value}
                onChange={(e) => set({ value: numberOrEmpty(e.target.value) })}
                error={errors[`bars.${String(i)}.value`]}
              />
            </div>
          );
        }}
      </Rows>
      <div className="grid items-start gap-4 sm:grid-cols-3">
        {(['max', 'step'] as const).map((key) => (
          <Field
            key={key}
            label={t[key]}
            type="number"
            step="any"
            value={value[key]}
            onChange={(e) => onChange({ ...value, [key]: numberOrEmpty(e.target.value) })}
            error={errors[key]}
          />
        ))}
        <Field
          label={t.unit}
          value={value.unit}
          maxLength={30}
          onChange={(e) => onChange({ ...value, unit: e.target.value })}
          error={errors.unit}
        />
      </div>
    </div>
  ),
  Answer: ({ prompt, value, onChange, disabled }) => {
    const values = value?.values ?? {};
    // Las que no tocó van en 0: también son una respuesta
    const set = (id: string, next: number) =>
      onChange({
        values: {
          ...Object.fromEntries(prompt.bars.map((b) => [b.id, 0])),
          ...values,
          [id]: next,
        },
      });
    return (
      <div className="grid gap-4">
        {!disabled && <p className="text-muted">{t.help}</p>}
        <Bars
          bars={prompt.bars}
          scale={prompt}
          values={values}
          onSet={disabled ? undefined : set}
        />
        <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {prompt.bars.map(({ id, text }) => (
            <li key={id}>
              <label className="grid gap-0.5">
                <span className="flex justify-between gap-3">
                  <span className="break-words">{text}</span>
                  <strong className="tabular-nums">{values[id] ?? 0}</strong>
                </span>
                <input
                  type="range"
                  min={0}
                  max={prompt.max}
                  step={prompt.step}
                  value={values[id] ?? 0}
                  disabled={disabled}
                  onChange={(e) => set(id, snap(Number(e.target.value), prompt))}
                  className="accent-brand h-11 w-full"
                />
              </label>
            </li>
          ))}
        </ul>
      </div>
    );
  },
  ready: (_, { values }) => Object.values(values).some((v) => v > 0),
  Solution: ({ prompt, solution }) => (
    <div className="grid gap-2">
      <Bars bars={prompt.bars} scale={prompt} values={solution.values} />
      <p className="sr-only">
        {prompt.bars.map(({ id, text }) => `${text}: ${String(solution.values[id])}`).join('. ')}
      </p>
    </div>
  ),
});
