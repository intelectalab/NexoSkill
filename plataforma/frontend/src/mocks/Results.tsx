import { Empty } from '../ui/Empty';
import { Download } from 'lucide-react';

import { card, Tag } from '../participation/common';
import { Bar } from '../ui/Bar';
import { Button } from '../ui/Button';
import { csv, download } from '../ui/csv';
import { Loaded } from '../ui/Loaded';
import { WithFormulas } from '../ui/RichText';
import { useLoad } from '../ui/useLoad';
import { mocks, type Results as Data } from './api';
import { Back } from './Back';
import { score, texts } from './texts';
import { useSay } from '../template';

const t = texts.results;

/** Cómo le fue a cada alumno, para quien armó el simulacro. */
export function Results({ course, id }: { course: string; id: string }) {
  const say = useSay();
  const [data, error] = useLoad((signal) => mocks.results(id, signal), id);
  return (
    <section className="grid gap-6">
      <Back to={`/cursos/${course}/evaluaciones/simulacros`} />
      <Loaded value={data} error={error}>
        {(r) => (
          <>
            <header className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-2xl font-bold break-words">{r.title}</h2>
                <p className="text-muted">{say(t.about)}</p>
              </div>
              {r.students.length > 0 && (
                <Button look="plain" onClick={() => download(t.file, sheet(r, say))}>
                  <Download aria-hidden="true" className="-ml-1 inline size-5" /> {t.export}
                </Button>
              )}
            </header>
            {r.students.length === 0 ? <Empty>{t.empty}</Empty> : <Report data={r} />}
          </>
        )}
      </Loaded>
    </section>
  );
}

const sheet = (r: Data, say: (text: string) => string) =>
  csv([
    [t.place, say(t.student), t.score, ...r.areas.map(t.rightIn), t.minutes],
    ...r.students.map((s) => [
      String(s.place),
      s.name,
      score(s.points),
      ...s.areas.map((a) => String(a.right)),
      String(s.minutes),
    ]),
  ]);

function Report({ data: r }: { data: Data }) {
  const say = useSay();
  const points = r.students.map((s) => s.points);
  const { pass } = r;
  const tiles = [
    [t.took, String(points.length)],
    [t.average, texts.of(points.reduce((a, b) => a + b, 0) / points.length, r.max)],
    [t.highest, score(Math.max(...points))],
    pass === null
      ? [t.lowest, score(Math.min(...points))]
      : [t.passed, t.right(points.filter((p) => p >= pass).length, points.length)],
  ];
  const cell = 'border-line border-b px-3 py-3 align-top';
  return (
    <>
      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {tiles.map(([name, value]) => (
          <div key={name} className="border-line bg-surface rounded-2xl border p-4">
            <dt className="text-muted">{name}</dt>
            <dd className="text-2xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className={card}>
          <h2 className="text-xl font-bold">{t.byArea}</h2>
          <ul className="grid gap-4">
            {r.areas.map((name, k) => {
              const all = r.students.map((s) => s.areas[k]);
              const total = all.reduce((sum, a) => sum + (a?.total ?? 0), 0);
              const right = all.reduce((sum, a) => sum + (a?.right ?? 0), 0);
              const percent = total === 0 ? 0 : (100 * right) / total;
              return (
                <li key={k} className="grid gap-1">
                  <p className="flex flex-wrap justify-between gap-x-4">
                    <b className="break-words">{name}</b>
                    <span className="tabular-nums">{texts.percent(percent)}</span>
                  </p>
                  <Bar label={name} value={percent} max={100} />
                </li>
              );
            })}
          </ul>
        </section>
        {r.hardest && (
          <section className={card}>
            <h2 className="text-xl font-bold">{t.hardest}</h2>
            <p className="text-lg break-words">
              <WithFormulas text={r.hardest.stem} />
            </p>
            <p className="text-muted">{t.hardestDetail(r.hardest.wrong, r.hardest.seen)}</p>
          </section>
        )}
      </div>
      <section className={card}>
        <h2 className="text-xl font-bold">{say(t.table)}</h2>
        <div className="-mx-2 overflow-x-auto" tabIndex={0} role="region" aria-label={say(t.table)}>
          <table className="w-full text-left">
            <thead>
              <tr>
                {[t.place, say(t.student), t.score, ...r.areas, t.minutes].map((name, i) => (
                  <th key={i} scope="col" className={`${cell} ${i > 2 ? 'min-w-28' : ''}`}>
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {r.students.map((s) => (
                <tr key={s.id}>
                  <td className={cell}>{s.place}</td>
                  <th scope="row" className={`${cell} min-w-36 font-semibold`}>
                    {s.name}
                  </th>
                  <td className={cell}>
                    <b>{score(s.points)}</b>
                    {pass !== null && (
                      <span className="mt-1 block whitespace-nowrap">
                        <Tag ok warn={s.points < pass}>
                          {s.points >= pass ? t.yes : t.no}
                        </Tag>
                      </span>
                    )}
                  </td>
                  {s.areas.map((a, k) => (
                    <td key={k} className={cell}>
                      {t.right(a.right, a.total)}
                    </td>
                  ))}
                  <td className={cell}>{s.minutes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
