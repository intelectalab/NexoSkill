import { ChartSpline } from 'lucide-react';

import { Field } from '../../ui/Field';
import { RichText } from '../../ui/RichText';
import { Select } from '../../ui/Select';
import { texts } from '../texts';
import { Pool, Slot } from './chips';
import { type Chip, define, removeAt, replaceAt } from './define';
import { lineThrough, Plane } from './Plane';
import { Rows } from './rows';
import { useChips } from './useChips';

const t = texts.matchChart;

type Type = 'curve' | 'bars';
interface Chart {
  id: string;
  heights: (number | null)[];
}
interface Pairs {
  pairs: Record<string, string>;
}
const blank = { text: '', data: '' };

/** Lo que se ve, en palabras, para quien no lo ve. */
const inWords = ({ heights }: Chart, type: Type, size: number) =>
  type === 'bars'
    ? t.bars(heights.join(', '))
    : t.points(
        Array.from({ length: 9 }, (_, i) => {
          const y = heights[Math.round((i * (heights.length - 1)) / 8)];
          const x = -size + (size * i) / 4;
          return y == null || Math.abs(y) > size
            ? ''
            : `(${String(x)}, ${String(Number(y.toFixed(1)))})`;
        })
          .filter(Boolean)
          .join(' '),
      );

function Drawn({ chart, type, size }: { chart: Chart; type: Type; size: number }) {
  if (type === 'curve') {
    const last = chart.heights.length - 1;
    return (
      <Plane size={size} aria-hidden="true">
        <path
          d={lineThrough(chart.heights.map((y, i) => ({ x: -size + (2 * size * i) / last, y })))}
          fill="none"
          className="stroke-brand"
          strokeWidth={size / 45}
          strokeLinejoin="round"
        />
      </Plane>
    );
  }
  const heights = chart.heights.map((h) => h ?? 0);
  const top = Math.max(...heights, 1);
  return (
    <div aria-hidden="true" className="border-line bg-surface rounded-xl border p-3">
      <div className="border-muted flex h-36 items-end gap-1.5 border-b-2 border-l-2 px-2 pt-6">
        {heights.map((h, i) => (
          <span
            key={i}
            className="bg-brand relative flex-1 rounded-t"
            style={{ height: `${String((h / top) * 100)}%` }}
          >
            <span className="absolute inset-x-0 -top-6 text-center text-[0.9375rem] font-semibold">
              {h}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

const named = (charts: Chart[]): Chip[] =>
  charts.map((c, i) => ({ id: c.id, text: t.chart(String.fromCharCode(65 + i)) }));

export const matchChart = define<
  { type: Type; size: number; pairs: { text: string; data: string }[] },
  { type: Type; size: number; left: Chip[]; charts: Chart[] },
  Pairs,
  Pairs
>({
  name: 'Relacionar con gráficos',
  detail: 'Unir cada función o situación con su gráfico',
  icon: ChartSpline,
  empty: { type: 'curve', size: 5, pairs: [blank, blank, blank] },
  stemHint: 'Por ejemplo: «Une cada función con su gráfico».',
  sample: {
    stem: 'Une cada función con su gráfico.',
    hint: 'Mira cuánto vale cada una cuando x es 0.',
    explanation:
      '`y = x^2 - 2` es una parábola que se abre hacia arriba y corta el eje y en −2. `y = -x + 1` baja. `y = 2x` sube y pasa por el origen.',
    content: {
      type: 'curve',
      size: 5,
      pairs: [
        { text: '`y = x^2 - 2`', data: 'x^2 - 2' },
        { text: '`y = -x + 1`', data: '-x + 1' },
        { text: '`y = 2x`', data: '2x' },
      ],
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label={t.type}
          options={t.types}
          value={value.type}
          onChange={(e) => onChange({ ...value, type: e.target.value as Type })}
          error={errors.type}
        />
        {value.type === 'curve' && (
          <Select
            label={t.size}
            options={{ '5': t.sizes(5), '10': t.sizes(10) }}
            value={String(value.size)}
            onChange={(e) => onChange({ ...value, size: Number(e.target.value) })}
            error={errors.size}
          />
        )}
      </div>
      <Rows
        label={t.pairs}
        error={errors.pairs}
        count={value.pairs.length}
        min={2}
        max={6}
        add={t.add}
        onAdd={() => onChange({ ...value, pairs: [...value.pairs, blank] })}
        onRemove={(i) => onChange({ ...value, pairs: removeAt(value.pairs, i) })}
      >
        {(i) => {
          const row = value.pairs[i] ?? blank;
          const set = (change: Partial<typeof blank>) =>
            onChange({ ...value, pairs: replaceAt(value.pairs, i, { ...row, ...change }) });
          return (
            <div className="grid items-start gap-3 sm:grid-cols-2">
              <Field
                label={t.text(i + 1)}
                hint={i === 0 ? t.textHint : undefined}
                value={row.text}
                maxLength={200}
                onChange={(e) => set({ text: e.target.value })}
                error={errors[`pairs.${String(i)}.text`]}
              />
              <Field
                label={t.data[value.type](i + 1)}
                hint={i === 0 ? t.dataHint[value.type] : undefined}
                value={row.data}
                maxLength={200}
                autoCapitalize="none"
                onChange={(e) => set({ data: e.target.value })}
                error={errors[`pairs.${String(i)}.data`]}
              />
            </div>
          );
        }}
      </Rows>
    </>
  ),
  Answer: function Answer({ prompt, value, onChange, disabled }) {
    const pairs = value?.pairs ?? {};
    const chips = useChips(pairs, (next) => onChange({ pairs: next }));
    const all = named(prompt.charts);
    return (
      <div className="grid gap-5">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {prompt.charts.map((chart, i) => (
            <li key={chart.id} className="grid content-start gap-1">
              <span className="text-center font-semibold">{all[i]?.text}</span>
              <span className="sr-only">{inWords(chart, prompt.type, prompt.size)}</span>
              <Drawn chart={chart} type={prompt.type} size={prompt.size} />
            </li>
          ))}
        </ul>
        <ul className="grid gap-3">
          {prompt.left.map((l) => (
            <li key={l.id} className="grid items-center gap-2 sm:grid-cols-2 sm:gap-4">
              <div className="text-lg break-words">
                <RichText text={l.text} />
              </div>
              <Slot
                chips={chips}
                id={l.id}
                label={l.text.replaceAll('`', '')}
                chip={pairs[l.id]}
                all={all}
                disabled={disabled}
              />
            </li>
          ))}
        </ul>
        <Pool chips={chips} all={all} used={Object.values(pairs)} disabled={disabled} />
      </div>
    );
  },
  ready: (prompt, value) => prompt.left.every((l) => l.id in value.pairs),
  Solution: ({ prompt, solution }) => {
    const all = named(prompt.charts);
    return (
      <ul className="grid gap-1">
        {prompt.left.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center gap-x-2">
            <RichText text={l.text} /> →{' '}
            <strong>{all.find((c) => c.id === solution.pairs[l.id])?.text}</strong>
          </li>
        ))}
      </ul>
    );
  },
});
