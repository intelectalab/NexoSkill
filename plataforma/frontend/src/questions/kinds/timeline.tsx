import { CalendarRange } from 'lucide-react';

import { Field } from '../../ui/Field';
import { texts } from '../texts';
import { type Chip, define, numberOrEmpty, removeAt, replaceAt } from './define';
import { Rows } from './rows';

const t = texts.timeline;

interface Event {
  text: string;
  year: number | '';
}
interface Line {
  from: number;
  to: number;
  margin: number;
}
type LineForm = { [K in keyof Line]: number | '' };
interface Years {
  years: Record<string, number>;
}
const noEvent: Event = { text: '', year: '' };

/** La línea con los hechos que ya tienen año, numerados como en la lista. */
function Axis({ from, to, events, years }: Pick<Line, 'from' | 'to'> & { events: Chip[] } & Years) {
  return (
    <div aria-hidden="true" className="px-4 pt-11">
      <div className="bg-brand relative h-1.5 rounded-full">
        {events.map(({ id }, i) => {
          const year = years[id];
          return year === undefined || year < from || year > to ? null : (
            <span
              key={id}
              className="bg-brand text-on-brand border-surface absolute bottom-0 grid size-9 -translate-x-1/2 place-items-center rounded-full border-2 font-bold"
              style={{ left: `${String(((year - from) / (to - from)) * 100)}%` }}
            >
              {i + 1}
            </span>
          );
        })}
      </div>
      <p className="text-muted -mx-4 flex justify-between pt-1">
        <span>{t.year(from)}</span>
        <span>{t.year(to)}</span>
      </p>
    </div>
  );
}

export const timeline = define<
  { events: Event[] } & LineForm,
  { events: Chip[] } & Line,
  Years,
  Years
>({
  name: 'Línea del tiempo',
  detail: 'Ubicar cada hecho en su año',
  icon: CalendarRange,
  empty: { events: [noEvent, noEvent, noEvent], from: '', to: '', margin: '' },
  sample: {
    stem: 'Ubica cada hecho en la línea del tiempo.',
    hint: 'La batalla de Ayacucho fue después de la proclamación de la independencia.',
    explanation:
      'San Martín proclamó la independencia en 1821. Las batallas de Junín y Ayacucho la aseguraron en 1824.',
    content: {
      events: [
        { text: 'Rebelión de Túpac Amaru II', year: 1780 },
        { text: 'Proclamación de la independencia del Perú', year: 1821 },
        { text: 'Batalla de Ayacucho', year: 1824 },
      ],
      from: 1770,
      to: 1830,
      margin: 1,
    },
  },
  Form: ({ value, onChange, errors }) => (
    <div className="grid gap-6">
      <Rows
        label={t.label}
        hint={t.hint}
        error={errors.events}
        count={value.events.length}
        min={2}
        max={10}
        add={t.add}
        onAdd={() => onChange({ ...value, events: [...value.events, noEvent] })}
        onRemove={(i) => onChange({ ...value, events: removeAt(value.events, i) })}
      >
        {(i) => {
          const row = value.events[i] ?? noEvent;
          const set = (change: Partial<Event>) =>
            onChange({ ...value, events: replaceAt(value.events, i, { ...row, ...change }) });
          return (
            <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
              <Field
                label={t.event(i + 1)}
                value={row.text}
                maxLength={200}
                onChange={(e) => set({ text: e.target.value })}
                error={errors[`events.${String(i)}.text`]}
              />
              <Field
                label={t.yearOf(i + 1)}
                type="number"
                value={row.year}
                onChange={(e) => set({ year: numberOrEmpty(e.target.value) })}
                error={errors[`events.${String(i)}.year`]}
              />
            </div>
          );
        }}
      </Rows>
      <div className="grid items-start gap-4 sm:grid-cols-3">
        {(['from', 'to', 'margin'] as const).map((key) => (
          <Field
            key={key}
            label={t[key]}
            hint={key === 'margin' ? t.marginHint : undefined}
            type="number"
            value={value[key]}
            onChange={(e) => onChange({ ...value, [key]: numberOrEmpty(e.target.value) })}
            error={errors[key]}
          />
        ))}
      </div>
    </div>
  ),
  Answer: ({ prompt, value, onChange, disabled }) => {
    const { events, from, to, margin } = prompt;
    const years = value?.years ?? {};
    const set = (id: string, year: number | '') =>
      onChange({
        years:
          year === ''
            ? Object.fromEntries(Object.entries(years).filter(([key]) => key !== id))
            : { ...years, [id]: Math.trunc(year) },
      });
    return (
      <div className="grid gap-5">
        <p className="text-muted">
          {t.help} {t.accepts(margin)}
        </p>
        <Axis from={from} to={to} events={events} years={years} />
        <ol className="grid gap-3">
          {events.map(({ id, text }, i) => {
            const year = years[id];
            const outside = year !== undefined && (year < from || year > to);
            return (
              <li key={id} className="border-line grid gap-1 rounded-xl border-2 p-3">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <span className="flex min-w-48 flex-1 items-center gap-2 font-semibold">
                    <span
                      className={`grid size-8 shrink-0 place-items-center rounded-full ${year === undefined ? 'bg-soft' : 'bg-brand text-on-brand'}`}
                    >
                      {i + 1}
                    </span>
                    {text}
                  </span>
                  <input
                    type="number"
                    inputMode="numeric"
                    aria-label={t.typeYear(text)}
                    placeholder={t.placeholder}
                    aria-invalid={outside || undefined}
                    min={from}
                    max={to}
                    value={year ?? ''}
                    disabled={disabled}
                    onChange={(e) => set(id, numberOrEmpty(e.target.value))}
                    className={`bg-surface min-h-12 w-28 rounded-xl border px-3 font-bold tabular-nums ${outside ? 'border-bad' : 'border-muted'}`}
                  />
                </div>
                <input
                  type="range"
                  aria-label={t.slideYear(text)}
                  aria-valuetext={year === undefined ? t.unplaced : t.year(year)}
                  min={from}
                  max={to}
                  value={year ?? Math.round((from + to) / 2)}
                  disabled={disabled}
                  onChange={(e) => set(id, Number(e.target.value))}
                  className={`accent-brand h-11 w-full ${year === undefined ? 'opacity-60' : ''}`}
                />
                {outside && <p className="text-bad font-semibold">{t.outside(from, to)}</p>}
              </li>
            );
          })}
        </ol>
      </div>
    );
  },
  ready: ({ events, from, to }, { years }) =>
    events.every(({ id }) => {
      const year = years[id];
      return year !== undefined && year >= from && year <= to;
    }),
  Solution: ({ prompt: { events, from, to }, solution: { years } }) => (
    <div className="grid gap-3">
      <Axis from={from} to={to} events={events} years={years} />
      <ol className="list-decimal pl-6">
        {events.map(({ id, text }) => (
          <li key={id}>
            {text}: <strong>{t.year(years[id] ?? 0)}</strong>
          </li>
        ))}
      </ol>
    </div>
  ),
});
