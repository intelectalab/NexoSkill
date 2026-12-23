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

/** Los simulacros, para el alumno. */
export function MyMocks() {
  const [list, error] = useLoad((signal) => mocks.mine(signal), 'mine');
  const [asking, setAsking] = useState<MyMock | null>(null);
  return (
    <section className="grid gap-6">
      <header className="grid gap-1">
        <h1 className="text-4xl font-bold">{texts.title}</h1>
        <p className="text-muted text-lg">{texts.about}</p>
      </header>
      <Loaded value={list} error={error}>
        {(all) =>
          all.length === 0 ? (
            <p className="text-lg">{texts.empty}</p>
          ) : (
            <>
              <ul className="grid gap-4 lg:grid-cols-2">
                {all.map((m) => (
                  <Mock
                    key={m.id}
                    mock={m}
                    onStart={() => {
                      if (m.open === null) setAsking(m);
                      else navigate(`/simulacros/intento/${m.open}`);
                    }}
                  />
                ))}
              </ul>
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
          onConfirm={async () =>
            navigate(`/simulacros/intento/${(await mocks.start(asking.id)).id}`)
          }
          onClose={() => setAsking(null)}
        />
      )}
    </section>
  );
}

function Mock({ mock: m, onStart }: { mock: MyMock; onStart: () => void }) {
  const state = texts.states[m.state];
  const can = m.state === 'OPEN' || m.state === 'RUNNING';
  return (
    <li className={`${card} content-between`}>
      <div className="grid gap-2">
        <h2 className="text-xl font-bold break-words">{m.title}</h2>
        <p className="flex flex-wrap gap-2 empty:hidden">
          {m.course && <Tag>{m.course}</Tag>}
          {state && <Tag warn={m.state === 'RUNNING'}>{state}</Tag>}
        </p>
        {m.instructions && <p className="break-words whitespace-pre-line">{m.instructions}</p>}
        <p className="font-semibold">{texts.facts(m.questions, m.minutes, m.max)}</p>
        <p className="text-muted">
          {m.areas.map((a) => texts.area(a.name, a.questions)).join(' · ')}
        </p>
        <p>
          {texts.penalty(m.penalty)} {m.pass !== null && texts.pass(m.pass)}
        </p>
        {(can || m.state === 'SOON') && (
          <p>
            {m.state === 'SOON' && m.opens_at && `${texts.opens(when(m.opens_at))} `}
            {m.closes_at && `${texts.closes(when(m.closes_at))} `}
            {m.state !== 'RUNNING' && texts.left(m.attempts_left, m.attempts_max)}
          </p>
        )}
      </div>
      {can && (
        <Button className="justify-self-start" onClick={onStart}>
          {m.state === 'RUNNING'
            ? texts.keepGoing
            : m.attempts.length > 0
              ? texts.again
              : texts.start}
          <span className="sr-only">: {m.title}</span>
        </Button>
      )}
      {m.attempts.length > 0 && (
        <div className="border-line border-t pt-3">
          <h3 className="font-semibold">{texts.yours}</h3>
          <ul className="divide-line divide-y">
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
                  to={`/simulacros/intento/${a.id}`}
                  aria-label={texts.seeOne(m.title, a.number)}
                  className="text-brand-ink flex min-h-11 items-center px-2 font-semibold"
                >
                  {texts.see}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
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
