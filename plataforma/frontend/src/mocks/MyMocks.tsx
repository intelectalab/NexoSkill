import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { day, when } from '../dates';
import { card, Tag } from '../participation/common';
import { navigate } from '../router';
import { Bar } from '../ui/Bar';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { mocks, type MyMock } from './api';
import { texts } from './texts';

/** Los simulacros de un curso, para el alumno. */
export function MyMocks({ course }: { course: string }) {
  const [list, error] = useLoad((signal) => mocks.mine(course, signal), course);
  const [asking, setAsking] = useState<MyMock | null>(null);
  const open = (attempt: string) => navigate(`/cursos/${course}/simulacros/${attempt}`);
  return (
    <section className="grid gap-5">
      <p className="bg-soft rounded-xl px-4 py-3">
        <b>{texts.practice}</b> {texts.unmarkedLong}
      </p>
      <Loaded value={list} error={error}>
        {(all) =>
          all.length === 0 ? (
            <Empty>{texts.empty}</Empty>
          ) : (
            <>
              <Table
                all={all}
                course={course}
                onStart={(m) => (m.open === null ? setAsking(m) : open(m.open))}
              />
              <Progress all={all} />
            </>
          )
        }
      </Loaded>
      {asking && (
        <Confirm
          title={texts.ask}
          detail={texts.askDetail(asking.minutes)}
          action={texts.start}
          cancel={texts.notNow}
          onConfirm={async () => open((await mocks.start(asking.id)).id)}
          onClose={() => setAsking(null)}
        />
      )}
    </section>
  );
}

const best = (m: MyMock) =>
  m.attempts.reduce<MyMock['attempts'][number] | null>(
    (top, a) => (a.points !== null && a.points > (top?.points ?? -Infinity) ? a : top),
    null,
  );

/** En el celular cada simulacro es un bloque, con el nombre de cada dato al lado. */
function Table({
  all,
  course,
  onStart,
}: {
  all: MyMock[];
  course: string;
  onStart: (mock: MyMock) => void;
}) {
  const [name, questions, time, top, action] = texts.columns;
  const cell = 'md:border-line md:border-b md:px-3 md:py-3 align-top';
  const label = 'text-muted md:hidden';
  return (
    <table className="block w-full border-separate border-spacing-0 text-left md:table">
      <thead className="text-muted hidden text-[0.9375rem] md:table-header-group">
        <tr>
          {[name, questions, time, top, action].map((title, i) => (
            <th key={title} scope="col" className="border-line border-b px-3 py-2 font-medium">
              <span className={i === 4 ? 'sr-only' : ''}>{title}</span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="grid gap-3 md:table-row-group">
        {all.map((m) => {
          const can = m.state === 'OPEN' || m.state === 'RUNNING';
          const score = best(m);
          return (
            <tr
              key={m.id}
              className="border-line bg-surface grid gap-1 rounded-2xl border p-4 md:table-row md:bg-transparent"
            >
              <th scope="row" className={`${cell} font-normal`}>
                <Name mock={m} course={course} />
              </th>
              <td className={`${cell} tabular-nums`}>
                <span className={label}>{questions}: </span>
                {m.questions}
              </td>
              <td className={`${cell} whitespace-nowrap tabular-nums`}>
                <span className={label}>{time}: </span>
                {texts.minutes(m.minutes)}
              </td>
              <td className={`${cell} tabular-nums`}>
                <span className={label}>{top}: </span>
                {score?.points != null && score.max !== null
                  ? texts.of(score.points, score.max)
                  : m.attempts.length > 0
                    ? texts.correcting
                    : '—'}
              </td>
              <td className={`${cell} max-md:pt-2`}>
                {can && (
                  <Button
                    look={m.attempts.length > 0 && m.state !== 'RUNNING' ? 'plain' : 'main'}
                    onClick={() => onStart(m)}
                  >
                    {m.state === 'RUNNING'
                      ? texts.keepGoing
                      : m.attempts.length > 0
                        ? texts.again
                        : texts.start}
                    <span className="sr-only">: {m.title}</span>
                  </Button>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Su nombre, cuándo se puede dar y, al abrirlo, cómo es y lo que ya sacó. */
function Name({ mock: m, course }: { mock: MyMock; course: string }) {
  const state = texts.states[m.state];
  const can = m.state === 'OPEN' || m.state === 'RUNNING';
  return (
    <div className="grid gap-1">
      <b className="text-lg leading-tight break-words">{m.title}</b>
      {state && (
        <span>
          <Tag warn={m.state === 'RUNNING'}>{state}</Tag>
        </span>
      )}
      {(can || m.state === 'SOON') && (
        <span className="text-muted">
          {m.state === 'SOON' && m.opens_at && `${texts.opens(when(m.opens_at))} `}
          {m.closes_at && `${texts.closes(when(m.closes_at))} `}
          {m.state !== 'RUNNING' && texts.left(m.attempts_left, m.attempts_max)}
        </span>
      )}
      <details>
        <summary className="text-brand-ink min-h-11 cursor-pointer py-2.5 font-semibold">
          {m.attempts.length > 0 ? texts.moreYours : texts.more}
          <span className="sr-only">: {m.title}</span>
        </summary>
        <div className="grid gap-2 pb-2">
          {m.instructions && <p className="break-words whitespace-pre-line">{m.instructions}</p>}
          <p>
            {m.areas.map((a) => texts.area(a.name, a.questions)).join(' · ')}. {texts.most(m.max)}{' '}
            {texts.penalty(m.penalty)} {m.pass !== null && texts.pass(m.pass)}
          </p>
          {m.attempts.length > 0 && (
            <ul aria-label={texts.yours} className="divide-line border-line divide-y border-t">
              {m.attempts.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-x-4">
                  <span className="flex-1">
                    {texts.attempt(a.number)}:{' '}
                    <b className="tabular-nums">
                      {a.points === null || a.max === null
                        ? texts.correcting
                        : texts.of(a.points, a.max)}
                    </b>
                  </span>
                  <Link
                    to={`/cursos/${course}/simulacros/${a.id}`}
                    aria-label={texts.seeOne(m.title, a.number)}
                    className="text-brand-ink flex min-h-11 items-center px-2 font-semibold"
                  >
                    {texts.see}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </details>
    </div>
  );
}

/** Los últimos resultados de todos sus simulacros, en orden. */
function Progress({ all }: { all: MyMock[] }) {
  const done = all
    .flatMap((m) =>
      m.attempts.flatMap((a) =>
        a.points === null || a.max === null
          ? []
          : [{ id: a.id, title: m.title, at: a.finished_at, percent: (100 * a.points) / a.max }],
      ),
    )
    .sort((a, b) => (a.at < b.at ? -1 : 1))
    .slice(-8);
  if (done.length < 2) return null;
  return (
    <section className={card}>
      <h2 className="text-2xl font-bold">{texts.progress}</h2>
      <ol className="grid gap-4">
        {done.map((a) => (
          <li key={a.id} className="grid gap-1">
            <p className="flex flex-wrap justify-between gap-x-4">
              <span className="min-w-0 break-words">
                {a.title} <span className="text-muted">· {day(a.at)}</span>
              </span>
              <b className="tabular-nums">{texts.percent(a.percent)}</b>
            </p>
            <Bar label={a.title} value={a.percent} max={100} />
          </li>
        ))}
      </ol>
    </section>
  );
}
