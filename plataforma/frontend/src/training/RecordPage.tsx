import { Printer } from 'lucide-react';
import { useState } from 'react';

import { dayOf, plainDay } from '../dates';
import { hrefOf } from '../router';
import { Button } from '../ui/Button';
import { Empty } from '../ui/Empty';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { PageNote, PageTitle } from '../ui/PageTitle';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { type RecordKind, type RecordSession, training, type TrainingRecord } from './api';
import { texts as t } from './recordTexts';

const s = t.sheet;
const linked = 'text-brand-ink font-semibold underline';

/** El registro de capacitación de un periodo: para completarlo, imprimirlo con firmas o llevárselo en Excel. */
export function RecordPage() {
  const [from, setFrom] = useState(() => `${dayOf().slice(0, 4)}-01-01`);
  const [to, setTo] = useState(() => dayOf());
  const [area, setArea] = useState('');
  const [course, setCourse] = useState('');
  const [kind, setKind] = useState<RecordKind>('TRAINING');
  const good = from !== '' && to !== '' && from <= to;
  const query = new URLSearchParams({
    from,
    to,
    ...(area && { area }),
    ...(course && { course }),
  }).toString();
  const [record, error] = useLoad(
    (signal) => (good ? training.record(query, signal) : Promise.resolve(null)),
    query,
  );
  const [options, setOptions] = useState<Pick<TrainingRecord, 'areas' | 'courses'> | null>(null);
  // Mientras llega otro periodo, las listas no se vacían
  if (record && record.areas !== options?.areas)
    setOptions({ areas: record.areas, courses: record.courses });
  const some = good && record !== null && record.sessions.length > 0;
  const pick = (list: { id: string; title: string }[] | undefined, all: string) => ({
    '': all,
    ...Object.fromEntries((list ?? []).map((one) => [one.id, one.title])),
  });
  return (
    <section className="grid gap-6 print:block">
      <header className="flex flex-wrap items-start justify-between gap-4 print:hidden">
        <div className="grid flex-1 basis-72 gap-1">
          <PageTitle>{t.title}</PageTitle>
          <PageNote>{t.detail}</PageNote>
        </div>
        {some && (
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => window.print()}>
              <Printer aria-hidden="true" className="-ml-1 inline size-5" /> {t.print}
            </Button>
            <a
              href={hrefOf(`/api/v1/training/record/file?${query}&kind=${kind}`)}
              download
              className="border-line bg-surface hover:bg-soft rounded-button inline-flex min-h-11 items-center border-2 px-5 font-semibold"
            >
              {t.excel}
            </a>
          </div>
        )}
      </header>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 print:hidden">
        <Field label={t.from} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Field
          label={t.to}
          type="date"
          value={to}
          error={from !== '' && to !== '' && from > to ? t.badDates : undefined}
          onChange={(e) => setTo(e.target.value)}
        />
        <Select
          label={t.area}
          options={pick(options?.areas, t.allAreas)}
          value={area}
          onChange={(e) => setArea(e.target.value)}
        />
        <Select
          label={t.course}
          options={pick(options?.courses, t.allCourses)}
          value={course}
          onChange={(e) => setCourse(e.target.value)}
        />
        <Select
          label={t.kind}
          options={t.kinds}
          value={kind}
          onChange={(e) => setKind(e.target.value as RecordKind)}
        />
      </div>
      {good && (
        <Loaded value={record} error={error}>
          {(now) =>
            now.sessions.length === 0 ? (
              <Empty>{t.empty}</Empty>
            ) : (
              <>
                <Gaps record={now} />
                {now.sessions.map((one) => (
                  <Sheet key={one.course_id} session={one} employer={now.employer} kind={kind} />
                ))}
              </>
            )
          }
        </Loaded>
      )}
    </section>
  );
}

/** Lo que sale en blanco, y dónde se completa. */
function Gaps({ record: { employer, sessions } }: { record: TrainingRecord }) {
  const g = t.gaps;
  const lacks = (Object.keys(g.names) as (keyof typeof g.names)[]).filter((key) => !employer[key]);
  const everyone = sessions.flatMap((one) => [...one.attendees, ...one.missing]);
  const undocumented = new Set(
    everyone.filter((p) => p.document === null).map((p) => `${p.last_name} ${p.first_name}`),
  ).size;
  const named = (test: (one: RecordSession) => boolean) =>
    sessions
      .filter(test)
      .map((one) => `«${one.title}»`)
      .join(', ');
  const hours = named((one) => one.hours === null);
  const trainers = named((one) => one.trainers.length === 0);
  const exams = named((one) =>
    [...one.attendees, ...one.missing].some((p) => p.result === 'NO_EXAM'),
  );
  const before = everyone.filter((p) => p.result === 'UNKNOWN').length;
  return (
    <section
      aria-label={g.title}
      className="bg-warn-soft grid gap-2 rounded-2xl p-5 break-words print:hidden"
    >
      <h2 className="text-lg font-bold">{g.title}</h2>
      <p>{g.detail}</p>
      <ul className="grid list-disc gap-1 pl-5">
        {lacks.length > 0 && (
          <li>
            {g.employer(lacks.map((key) => g.names[key]).join(', '))}{' '}
            <Link to="/institucion" className={linked}>
              {g.institution}
            </Link>
            .
          </li>
        )}
        {undocumented > 0 && (
          <li>
            {g.documents(undocumented)}{' '}
            <Link to="/usuarios" className={linked}>
              {g.people}
            </Link>
            .
          </li>
        )}
        {hours && <li>{g.hours(hours)}</li>}
        {trainers && <li>{g.trainers(trainers)}</li>}
        {exams && <li>{g.exams(exams)}</li>}
        {before > 0 && <li>{g.before(before)}</li>}
        <li>{g.hand}</li>
      </ul>
    </section>
  );
}

const cell = 'border-line border px-2 py-1.5 text-left align-top';
const head = `${cell} bg-soft font-semibold`;

/** Un tema: la hoja del formato, con su espacio para firmar. */
function Sheet({
  session: one,
  employer,
  kind,
}: {
  session: RecordSession;
  employer: TrainingRecord['employer'];
  kind: RecordKind;
}) {
  const m = t.missing;
  const failed = [...one.attendees, ...one.missing].filter((p) => p.result === 'FAILED').length;
  const renew = one.attendees.filter((p) => p.renewal !== null).length;
  const facts: [string, string][] = [
    [s.name, employer.name ?? ''],
    [s.tax, employer.tax_id ?? ''],
    [s.address, employer.address ?? ''],
    [s.activity, employer.activity ?? ''],
    [s.workers, ''],
  ];
  const about: [string, string][] = [
    [s.subject, one.title],
    [
      s.date,
      one.first_on && one.last_on ? s.between(plainDay(one.first_on), plainDay(one.last_on)) : '',
    ],
    [s.trainer, one.trainers.join(', ')],
    [s.hours, one.hours === null ? '' : String(one.hours)],
  ];
  // Quien terminó sin aprobar ya sale arriba, con su resultado
  return (
    <article className="border-line bg-surface grid gap-4 rounded-2xl border p-5 text-[0.9375rem] print:mb-0 print:block print:break-after-page print:border-0 print:p-0 print:text-[0.75rem] print:last:break-after-auto">
      <div className="grid gap-1 print:mb-2">
        <h2 className="text-xl font-bold break-words">{one.title}</h2>
        <p className="font-semibold">
          {[
            m.done(one.attendees.length),
            failed > 0 && m.failed(failed),
            renew > 0 && m.renew(renew),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <p className="text-muted hidden print:block">{s.title}</p>
        <p className="hidden print:block">{s.number}: ____________</p>
      </div>
      <Facts label={s.employer} rows={facts} />
      <p className="print:my-2">
        <strong>{s.mark}:</strong>{' '}
        {(Object.keys(t.kinds) as RecordKind[]).map((key) => (
          <span key={key} className="mr-4 inline-block whitespace-nowrap">
            <span>[{key === kind ? 'X' : '\u00a0'}]</span>{' '}
            <span className={key === kind ? 'font-semibold' : ''}>{t.kinds[key]}</span>
          </span>
        ))}
      </p>
      <Facts label={s.subject} rows={about} />
      {one.attendees.length === 0 ? (
        <p>{s.nobody}</p>
      ) : (
        <div
          role="region"
          aria-label={s.scroll(one.title)}
          tabIndex={0}
          className="overflow-x-auto print:mt-2 print:overflow-visible"
        >
          <table className="w-full min-w-[60rem] border-collapse print:min-w-0">
            <thead>
              <tr>
                {[s.people, s.document, s.area, s.ended, s.exam, s.valid, s.signature, s.notes].map(
                  (name) => (
                    <th key={name} scope="col" className={head}>
                      {name}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {one.attendees.map((p, i) => (
                <tr
                  key={`${p.last_name} ${p.first_name} ${String(i)}`}
                  className="break-inside-avoid"
                >
                  <th scope="row" className={`${cell} font-normal`}>
                    {p.last_name}, {p.first_name}
                  </th>
                  <td className={cell}>{p.document}</td>
                  <td className={cell}>{p.area}</td>
                  <td className={`${cell} tabular-nums`}>
                    {plainDay(p.date)}, {p.time}
                  </td>
                  <td className={cell}>
                    <strong className={p.result === 'FAILED' ? 'text-bad' : 'font-normal'}>
                      {t.results[p.result]}
                    </strong>
                    {p.grade !== null && ` · ${p.grade}`}
                  </td>
                  <td className={cell}>
                    {p.valid_until && plainDay(p.valid_until)}
                    {p.renewal && <strong className="block">{t.renewal[p.renewal]}</strong>}
                  </td>
                  <td className={`${cell} h-11 w-40`} />
                  <td className={`${cell} w-32`} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {one.missing.length > 0 && (
        <div className="grid gap-2 print:mt-3">
          <h3 className="font-bold">{m.title}</h3>
          <ul className="grid gap-1">
            {one.missing.map((p, i) => (
              <li key={`${p.last_name} ${p.first_name} ${String(i)}`} className="break-words">
                {[
                  `${p.last_name}, ${p.first_name}`,
                  p.document,
                  p.area,
                  [t.results[p.result], p.grade].filter(Boolean).join(' '),
                  m.open(p.percent),
                  p.due_on && m.late(plainDay(p.due_on)),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="hidden break-inside-avoid print:mt-4 print:block">
        <strong>{s.responsible}</strong>
        <div className="mt-3 grid grid-cols-4 gap-4">
          {s.lines.map((line) => (
            <p key={line} className="border-line border-b pb-5">
              {line}:
            </p>
          ))}
        </div>
      </div>
    </article>
  );
}

function Facts({ label, rows }: { label: string; rows: [string, string][] }) {
  return (
    <dl
      aria-label={label}
      className={`grid gap-x-6 gap-y-2 sm:grid-cols-2 print:grid ${rows.length === 4 ? 'lg:grid-cols-4 print:grid-cols-4' : 'lg:grid-cols-3 print:grid-cols-3'}`}
    >
      {rows.map(([name, value]) => (
        <div key={name} className="min-w-0">
          <dt className="text-muted">{name}</dt>
          <dd className="border-line min-h-6 border-b font-semibold break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
