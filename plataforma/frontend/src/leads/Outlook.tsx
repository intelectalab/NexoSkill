import { Empty } from '../ui/Empty';
import type { Forecast } from './api';
import { monthName, soles } from './look';
import { texts } from './texts';

const t = texts.forecast;
const box =
  'border-line bg-surface grid grid-cols-[minmax(0,1fr)] content-start gap-3 rounded-2xl border p-4 sm:p-5';
const some = (amount: string) => (Number(amount) > 0 ? soles(amount) : '—');

/** Cuánto se espera cobrar cada mes, cuánto demora cada etapa y qué origen trae más clientes. */
export function Outlook({ forecast }: { forecast: Forecast }) {
  const { months, stages, sources, others = [], campaigns = [] } = forecast;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <div className={box}>
        {months.length === 0 ? (
          <Empty>{t.empty}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="text-muted text-[0.9375rem]">
                <tr className="border-line border-b">
                  {[t.month, t.open, t.likely, t.won].map((name) => (
                    <th key={name} className="py-2 pr-3 font-semibold">
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-line divide-y">
                {months.map((m) => (
                  <tr key={m.month ?? ''}>
                    <th scope="row" className="py-3 pr-3 font-normal first-letter:uppercase">
                      {m.month ? monthName(m.month, true) : t.noMonth}
                    </th>
                    {[m.open, m.likely, m.won].map((amount, i) => (
                      <td key={i} className="py-3 pr-3 whitespace-nowrap tabular-nums">
                        {some(amount)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-muted">{t.about}</p>
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section className={box}>
          <h2 className="text-xl font-bold">{t.times}</h2>
          <Bars
            rows={stages.map((s) => ({
              name: s.name,
              value: s.days ?? 0,
              text: s.days === null ? t.noDays : t.days(s.days),
            }))}
          />
        </section>
        <section className={box}>
          <h2 className="text-xl font-bold">{t.sources}</h2>
          {sources.length === 0 ? (
            <p>{t.noSources}</p>
          ) : (
            <Bars
              rows={sources.map((s) => ({
                name: texts.sources[s.source],
                value: s.won,
                text: t.won1(s.won, s.closed),
              }))}
            />
          )}
        </section>
        {campaigns.length > 0 && (
          <section className={box}>
            <h2 className="text-xl font-bold">{t.campaigns}</h2>
            <Bars
              rows={campaigns.map((c) => ({
                name: c.name,
                value: c.count,
                text: t.brought(c.count, c.won, c.clients),
              }))}
            />
          </section>
        )}
        {others.length > 0 && (
          <section className={box}>
            <h2 className="text-xl font-bold">{texts.filters.others}</h2>
            <Bars
              rows={others.map((o) => ({
                name: o.name,
                value: o.count,
                text: String(o.count),
              }))}
            />
          </section>
        )}
      </div>
    </div>
  );
}

function Bars({ rows }: { rows: { name: string; value: number; text: string }[] }) {
  const most = Math.max(...rows.map((r) => r.value), 0.1);
  return (
    <ul className="grid gap-3">
      {rows.map((row) => (
        <li key={row.name} className="grid gap-1">
          <span className="flex justify-between gap-3">
            <span className="min-w-0 break-words">{row.name}</span>
            <strong className="shrink-0">{row.text}</strong>
          </span>
          <span aria-hidden="true" className="bg-soft h-2 overflow-hidden rounded-full">
            <span
              className="bg-brand block h-full rounded-full"
              style={{ width: `${String((row.value / most) * 100)}%` }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}
