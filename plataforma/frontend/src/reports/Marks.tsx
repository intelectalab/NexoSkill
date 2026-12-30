import { useState } from 'react';

import { useSay } from '../template';
import { Button } from '../ui/Button';
import { csv, download } from '../ui/csv';
import { Empty } from '../ui/Empty';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { type GradesReport, type GradesSummary, reports, type Whose } from './api';
import { bandsOf, bare } from './bands';
import { texts } from './texts';

const t = texts.marks;

const sheet = (data: GradesReport) =>
  csv([
    t.groupHead,
    ...data.groups.map((g) => [
      g.name,
      String(g.students),
      String(g.progress),
      g.mean === null ? '' : bare(g.mean),
      String(g.passing),
      String(g.graded),
      String(g.certified),
      String(g.days ?? ''),
    ]),
  ]);

/** Cómo salieron las notas del grupo, y una sección al lado de otra. */
export function Marks({ courseId, whose }: { courseId: string; whose: Whose }) {
  const [dates, setDates] = useState({ from: '', to: '' });
  const [data, error] = useLoad(
    (signal) => reports.grades(courseId, { ...whose, ...dates }, 90, signal),
    JSON.stringify([whose, dates]),
  );
  const say = useSay();
  return (
    <Loaded value={data} error={error}>
      {(report) => {
        const { grades } = report;
        return (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
            <div className="tools">
              <Field
                label={texts.compare.from}
                type="date"
                value={dates.from}
                max={dates.to || undefined}
                onChange={(e) => setDates({ ...dates, from: e.target.value })}
              />
              <Field
                label={texts.to}
                type="date"
                value={dates.to}
                min={dates.from || undefined}
                onChange={(e) => setDates({ ...dates, to: e.target.value })}
              />
            </div>
            {grades === null ? (
              <Empty>{t.nothing}</Empty>
            ) : grades.graded === 0 ? (
              <Empty>{say(t.none)}</Empty>
            ) : (
              <>
                <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <Figure value={grades.mean ?? '—'} name={t.mean} />
                  <Figure value={grades.median ?? '—'} name={t.median} hint={t.medianHint} />
                  <Figure
                    value={texts.report.done(grades.passing, grades.graded)}
                    name={t.passing}
                    hint={t.pass(grades.pass)}
                  />
                  <Figure
                    value={texts.report.done(report.certified, report.students)}
                    name={t.certified}
                  />
                </ul>
                <section className="grid gap-4">
                  <div className="grid gap-1">
                    <h2 className="text-2xl font-bold">{t.spread}</h2>
                    <p className="text-muted">
                      {say(t.spreadDetail(grades.graded, report.students))}
                    </p>
                  </div>
                  <Spread grades={grades} />
                </section>
              </>
            )}
            {report.groups.length > 1 && (
              <section className="grid grid-cols-[minmax(0,1fr)] gap-4">
                <header className="flex flex-wrap items-end justify-between gap-3">
                  <h2 className="text-2xl font-bold">{t.groups}</h2>
                  <Button look="plain" onClick={() => download(t.file, sheet(report))}>
                    {texts.report.download}
                  </Button>
                </header>
                <div
                  role="region"
                  aria-label={t.groups}
                  tabIndex={0}
                  className="sheeted relative overflow-x-auto"
                >
                  <table className="w-full min-w-xl border-separate border-spacing-0 text-left tabular-nums">
                    <thead className="text-muted text-[0.9375rem]">
                      <tr>
                        {[
                          texts.group,
                          say(t.students),
                          t.progress,
                          t.mean,
                          t.passing,
                          t.certified,
                          t.days,
                        ].map((name) => (
                          <th key={name} scope="col" className={`${cell} font-semibold`}>
                            {name}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {report.groups.map((g) => (
                        <tr key={g.id}>
                          <th scope="row" className={`${cell} font-semibold break-words`}>
                            {g.name}
                          </th>
                          <td className={cell}>{g.students}</td>
                          <td className={cell}>{g.progress} %</td>
                          <td className={cell}>{g.mean ?? '—'}</td>
                          <td className={cell}>{texts.report.done(g.passing, g.graded)}</td>
                          <td className={cell}>{g.certified}</td>
                          <td className={cell}>{g.days ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        );
      }}
    </Loaded>
  );
}

const cell = 'border-line border-b px-3 py-3';

function Figure({ value, name, hint }: { value: string; name: string; hint?: string }) {
  return (
    <li className="border-line bg-surface grid content-start gap-1 rounded-2xl border p-4">
      <span className="text-xl leading-tight font-bold tabular-nums sm:text-[1.8125rem]">
        {value}
      </span>
      <span className="font-semibold">{name}</span>
      {hint && <span className="text-muted text-[0.9375rem]">{hint}</span>}
    </li>
  );
}

/** Cuántos alumnos hay en cada tramo de la escala. */
function Spread({ grades }: { grades: GradesSummary }) {
  const bands = bandsOf(grades);
  const top = Math.max(1, ...bands.map((b) => b.count));
  return (
    <div className="border-line bg-surface grid gap-4 rounded-2xl border p-4">
      <ul className="flex h-56 items-stretch gap-1.5 sm:gap-3">
        {bands.map((b) => (
          <li key={b.name} className="flex min-w-0 flex-1 flex-col items-stretch gap-1 text-center">
            <span className="sr-only">{t.band(b.name, b.count)}</span>
            <span aria-hidden="true" className="flex min-h-0 flex-1 flex-col justify-end gap-1">
              <b className="tabular-nums">{b.count > 0 && b.count}</b>
              <span
                className="flex shrink-0 flex-col overflow-hidden rounded-t-lg"
                style={{ height: `${String((82 * b.count) / top)}%` }}
              >
                <span className="bg-brand" style={{ flexGrow: b.passing }} />
                <span className="bg-bad" style={{ flexGrow: b.count - b.passing }} />
              </span>
              <span className="border-muted border-t" />
            </span>
            <span
              aria-hidden="true"
              className="text-muted text-[0.8125rem] tabular-nums sm:text-[0.9375rem]"
            >
              <span className="max-sm:hidden">{b.name}</span>
              <span className="sm:hidden">{b.name.split('–')[0]}</span>
            </span>
          </li>
        ))}
      </ul>
      <p aria-hidden="true" className="flex flex-wrap gap-x-5 gap-y-1 text-[0.9375rem]">
        <span className="flex items-center gap-2">
          <span className="bg-brand size-3 rounded-sm" /> {t.passes}
        </span>
        <span className="flex items-center gap-2">
          <span className="bg-bad size-3 rounded-sm" /> {t.fails}
        </span>
      </p>
    </div>
  );
}
