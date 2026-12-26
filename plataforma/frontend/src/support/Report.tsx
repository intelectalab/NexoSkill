import { useState } from 'react';

import { dayOf } from '../dates';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { type DeskApi, type ReportSums, topics } from './api';
import { span } from './look';
import { texts } from './texts';

const t = texts.desk;

const values = (r: ReportSums): Record<keyof typeof t.sums, string> => ({
  total: String(r.total),
  solved: String(r.solved),
  late: String(r.late),
  first: span(r.first),
  solution: span(r.solution),
  rating: r.rating === null ? '—' : `${String(r.rating)} de 5 (${String(r.rated)})`,
});
const columns = Object.keys(t.sums) as (keyof typeof t.sums)[];

export function Report({ api, onClose }: { api: DeskApi; onClose: () => void }) {
  const [from, setFrom] = useState(() => dayOf(new Date(Date.now() - 29 * 86_400_000)));
  const [to, setTo] = useState(() => dayOf());
  const [report, error] = useLoad(
    (signal) => (from && to ? api.report(from, to, signal) : Promise.resolve(null)),
    `${from}/${to}`,
  );
  return (
    <Dialog title={t.report} onClose={onClose} size="full">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <div className="grid grid-cols-2 gap-3 sm:max-w-md">
          <Field
            label={t.from}
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
          <Field label={t.to} type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <Loaded value={report} error={error}>
          {(r) =>
            r.total === 0 ? (
              <p className="text-lg">{t.noReport}</p>
            ) : (
              <>
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {columns.map((key) => (
                    <div key={key} className="bg-soft grid content-start gap-1 rounded-xl p-3">
                      <dt className="text-muted text-[15px]">{t.sums[key]}</dt>
                      <dd className="text-xl font-bold">{values(r)[key]}</dd>
                    </div>
                  ))}
                </dl>
                <p className="text-muted">{t.average}</p>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-xl text-left">
                    <thead className="text-muted text-[15px]">
                      <tr>
                        <th className="p-2">{t.byArea}</th>
                        {columns.map((key) => (
                          <th key={key} className="p-2">
                            {t.sums[key]}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {r.areas.map((a) => (
                        <tr key={a.name ?? ''} className="border-line border-t">
                          <th className="p-2 font-semibold">{a.name ?? t.noArea}</th>
                          {columns.map((key) => (
                            <td key={key} className="p-2">
                              {values(a)[key]}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                  {!api.platform && (
                    <Counts
                      title={t.byTopic}
                      rows={r.topics.map((x) => [topics[x.topic], x.total])}
                    />
                  )}
                  {r.tags.length > 0 && (
                    <Counts title={t.byTag} rows={r.tags.map((x) => [x.tag, x.total])} />
                  )}
                </div>
              </>
            )
          }
        </Loaded>
        <Button look="plain" className="justify-self-start" onClick={onClose}>
          {t.close}
        </Button>
      </div>
    </Dialog>
  );
}

function Counts({ title, rows }: { title: string; rows: [string, number][] }) {
  return (
    <section className="grid content-start gap-2">
      <h3 className="text-lg font-bold">{title}</h3>
      <ul>
        {rows.map(([name, total]) => (
          <li key={name} className="border-line flex justify-between gap-3 border-t py-2">
            <span className="min-w-0 break-words">{name}</span>
            <strong>{total}</strong>
          </li>
        ))}
      </ul>
    </section>
  );
}
