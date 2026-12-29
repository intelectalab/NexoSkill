import { useState } from 'react';

import type { Trend } from './api';
import { texts } from './texts';

const t = texts.chart;

/** Los valores de la izquierda: redondos, y nunca más de cinco. */
export function ticks(max: number): number[] {
  const rough = Math.max(max, 1) / 4;
  const size = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 5, 10].map((n) => n * size).find((n) => n >= rough) ?? 1);
  const count = Math.max(1, Math.ceil(max / step));
  return Array.from({ length: count + 1 }, (_, i) => i * step);
}

const dayOf = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString('es-PE', { day: 'numeric', month: 'short' });

const line = (values: number[], top: number) =>
  values
    .map(
      (v, i) =>
        `${i === 0 ? 'M' : 'L'}${String((100 * i) / Math.max(1, values.length - 1))} ${String(100 - (100 * v) / top)}`,
    )
    .join('');

/** Un periodo contra el anterior, día por día. Con ratón o con el dedo dice cada valor; la tabla dice todos. */
export function TrendChart({
  name,
  trend,
  show,
}: {
  name: string;
  trend: Trend;
  /** Cómo se escribe una cantidad. */
  show: (value: number) => string;
}) {
  const [table, setTable] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  const { series } = trend;
  if (trend.now === 0 && trend.before === 0) return <p className="text-muted">{t.empty}</p>;
  const marks = ticks(Math.max(...series.flatMap((p) => [p.now, p.before])));
  const top = marks.at(-1) ?? 1;
  const now = line(
    series.map((p) => p.now),
    top,
  );
  const left = (i: number) => (100 * i) / Math.max(1, series.length - 1);
  const point = at === null ? undefined : series[at];
  const every = Math.ceil(series.length / 5);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[0.9375rem]">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="bg-brand-ink h-0.5 w-5" /> {t.now}
        </span>
        <span className="text-muted flex items-center gap-2">
          <span aria-hidden="true" className="border-muted w-5 border-t-2 border-dotted" />{' '}
          {t.before}
        </span>
        <button
          type="button"
          onClick={() => setTable(!table)}
          className="text-brand-ink ml-auto min-h-11 font-semibold underline lg:min-h-8"
        >
          {table ? t.chart : t.table}
        </button>
      </div>
      {table ? (
        <div className="relative max-h-72 overflow-auto">
          <table className="w-full text-left tabular-nums">
            <thead>
              <tr className="text-muted text-[0.9375rem]">
                {[t.from, t.now, t.before].map((head) => (
                  <th key={head} scope="col" className="pr-3 pb-2 font-medium">
                    {head}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {series.map((p) => (
                <tr key={p.from} className="border-line border-t">
                  <th scope="row" className="py-1.5 pr-3 font-normal">
                    {dayOf(p.from)}
                  </th>
                  <td className="pr-3">{show(p.now)}</td>
                  <td>{show(p.before)}</td>
                </tr>
              ))}
              <tr className="border-line border-t font-bold">
                <th scope="row" className="py-1.5 pr-3">
                  {t.total}
                </th>
                <td className="pr-3">{show(trend.now)}</td>
                <td>{show(trend.before)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 pt-2 pr-3">
          <div aria-hidden="true" className="text-muted relative h-44 text-right text-[0.8125rem]">
            {marks.map((m) => (
              <span
                key={m}
                className="absolute right-0 translate-y-1/2 leading-none whitespace-nowrap tabular-nums"
                style={{ bottom: `${String((100 * m) / top)}%` }}
              >
                {show(m)}
              </span>
            ))}
            {/* La marca más ancha reserva el sitio */}
            <span className="invisible whitespace-nowrap">{show(top)}</span>
          </div>
          <div
            role="img"
            aria-label={t.describe(name, show(trend.now), show(trend.before))}
            className="relative h-44 touch-pan-y"
            onPointerMove={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              const i = Math.round(((e.clientX - box.left) / box.width) * (series.length - 1));
              setAt(Math.min(series.length - 1, Math.max(0, i)));
            }}
            onPointerLeave={() => setAt(null)}
          >
            {marks.map((m) => (
              <span
                key={m}
                className="border-line absolute inset-x-0 border-t"
                style={{ bottom: `${String((100 * m) / top)}%` }}
              />
            ))}
            <svg
              aria-hidden="true"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 size-full overflow-visible"
              fill="none"
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
            >
              <path d={`${now}L100 100L0 100Z`} className="fill-brand-ink opacity-10" />
              <path
                d={line(
                  series.map((p) => p.before),
                  top,
                )}
                className="stroke-muted"
                strokeDasharray="1 5"
                vectorEffect="non-scaling-stroke"
              />
              <path d={now} className="stroke-brand-ink" vectorEffect="non-scaling-stroke" />
            </svg>
            {point && at !== null && (
              <>
                <span
                  className="border-muted absolute inset-y-0 border-l"
                  style={{ left: `${String(left(at))}%` }}
                />
                <span
                  className="bg-brand-ink border-surface absolute size-3 -translate-x-1/2 translate-y-1/2 rounded-full border-2"
                  style={{
                    left: `${String(left(at))}%`,
                    bottom: `${String((100 * point.now) / top)}%`,
                  }}
                />
                <span
                  className="bg-surface border-line pointer-events-none absolute top-0 z-10 grid rounded-lg border px-3 py-2 text-[0.9375rem] leading-snug whitespace-nowrap shadow-lg"
                  style={
                    left(at) > 50
                      ? { right: `calc(${String(100 - left(at))}% + 0.75rem)` }
                      : { left: `calc(${String(left(at))}% + 0.75rem)` }
                  }
                >
                  <span className="text-muted">{dayOf(point.from)}</span>
                  <span>
                    {t.now}: <b>{show(point.now)}</b>
                  </span>
                  <span>
                    {t.before}: <b>{show(point.before)}</b>
                  </span>
                </span>
              </>
            )}
          </div>
          <span />
          <div aria-hidden="true" className="text-muted relative h-6 text-[0.8125rem]">
            {series.map(
              (p, i) =>
                i % every === 0 && (
                  <span
                    key={p.from}
                    className={`absolute top-1.5 whitespace-nowrap ${i === 0 ? '' : '-translate-x-1/2'} ${(i / every) % 2 === 1 ? 'max-sm:hidden' : ''}`}
                    style={{ left: `${String(left(i))}%` }}
                  >
                    {dayOf(p.from)}
                  </span>
                ),
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Cuánto subió o bajó, y su forma en pequeño. */
export function Change({ trend }: { trend: Trend }) {
  const { now, before, series } = trend;
  const change = before === 0 ? 0 : Math.round((100 * (now - before)) / before);
  const top = Math.max(1, ...series.map((p) => p.now));
  return (
    <span className="grid min-w-0 flex-1 gap-2 text-[0.9375rem] leading-tight">
      {before === 0 && now > 0 ? (
        <span className="text-muted">{t.noBefore}</span>
      ) : change === 0 ? (
        <span className="text-muted">{t.same}</span>
      ) : (
        <span className={`font-bold ${change > 0 ? 'text-ok' : 'text-bad'}`}>
          <span aria-hidden="true">{change > 0 ? '▲' : '▼'}</span> {Math.abs(change)}%
          <span className="sr-only"> {change > 0 ? t.up : t.down}</span>
        </span>
      )}
      <svg
        aria-hidden="true"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="stroke-brand-ink h-5 w-full max-w-32 overflow-visible"
        fill="none"
        strokeWidth="1.5"
        strokeLinejoin="round"
      >
        <path
          d={line(
            series.map((p) => p.now),
            top,
          )}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </span>
  );
}

/** Pocas cantidades, de mayor a menor: el nombre, el valor y su barra. */
export function Ranking({ items }: { items: { name: string; value: number; shown: string }[] }) {
  const top = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="grid gap-3">
      {items.map(({ name, value, shown }) => (
        <li key={name} className="grid gap-1">
          <span className="flex items-baseline justify-between gap-3 leading-tight">
            <span className="min-w-0 break-words">{name}</span>
            <b className="whitespace-nowrap tabular-nums">{shown}</b>
          </span>
          <span aria-hidden="true" className="block h-2">
            <span
              className="bg-brand block h-full rounded-r"
              style={{ width: `${String((100 * value) / top)}%` }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}
