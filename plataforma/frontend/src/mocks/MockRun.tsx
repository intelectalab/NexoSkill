import { Trophy } from 'lucide-react';

import { Seen } from '../grades/Quiz';
import { Running } from '../grades/Running';
import { card } from '../participation/common';
import { Bar } from '../ui/Bar';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { type MockAttempt, mocks } from './api';
import { Back } from './Back';
import { score, texts } from './texts';
import { useSay } from '../template';

const t = texts.result;

/** Un intento: en marcha, se responde como un cuestionario; entregado, su resultado. */
export function MockRun({ course, id }: { course: string; id: string }) {
  const [data, error, setData] = useLoad((signal) => mocks.attempt(id, signal), id);
  return (
    <section className="grid gap-6">
      {data?.attempt.running !== true && <Back to={`/cursos/${course}/simulacros`} />}
      <Loaded value={data} error={error}>
        {(now) => (
          <>
            <header className="grid gap-1">
              <h1 className="text-3xl font-bold break-words sm:text-4xl">{now.mock.title}</h1>
              <p className="text-muted">{texts.unmarked}</p>
            </header>
            {now.attempt.running ? (
              <>
                {now.mock.instructions && (
                  <p className="text-lg break-words whitespace-pre-line">{now.mock.instructions}</p>
                )}
                <p className="text-muted">{texts.penalty(now.mock.penalty)}</p>
                <Running
                  attempt={now.attempt}
                  words={texts.run}
                  renew={(question) =>
                    mocks
                      .attempt(id)
                      .then((fresh) =>
                        String(
                          fresh.attempt.questions.find((q) => q.id === question)?.prompt.audio,
                        ),
                      )
                  }
                  onDone={async () => setData(await mocks.attempt(id))}
                />
              </>
            ) : (
              <Done data={now} />
            )}
          </>
        )}
      </Loaded>
    </section>
  );
}

function Done({ data }: { data: MockAttempt }) {
  const say = useSay();
  const { attempt, mock, result } = data;
  const weakest = result?.areas.reduce((a, b) => (b.max - b.points > a.max - a.points ? b : a));
  return (
    <>
      <section className={card}>
        <p className="text-muted">{texts.attempt(attempt.number)}</p>
        {result === null ? (
          <p className="text-2xl font-bold">{texts.correcting}</p>
        ) : (
          <>
            <p className="flex flex-wrap items-baseline gap-x-3">
              <span className="text-5xl font-bold tabular-nums">{score(result.points)}</span>
              <span className="text-xl">{t.of(result.max)}</span>
            </p>
            {result.passed !== null && mock.pass !== null && (
              <p className={`text-lg font-semibold ${result.passed ? 'text-ok' : 'text-warn'}`}>
                {result.passed ? t.passed : t.short(mock.pass - result.points)}
              </p>
            )}
            {result.rank && (
              <div>
                <p className="flex items-center gap-2 text-lg font-bold">
                  <Trophy aria-hidden="true" className="text-brand-ink size-6" />
                  {t.rank(result.rank.place, result.rank.of)}
                </p>
                <p className="text-muted">{t.rankAbout}</p>
              </div>
            )}
            <p>{attempt.reason === 'TIME' ? t.byTime : t.minutes(result.minutes)}</p>
          </>
        )}
      </section>
      {result && (
        <div className="grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
          <section className={card}>
            <h2 className="text-2xl font-bold">{t.areas}</h2>
            <ul className="grid gap-5">
              {result.areas.map((a) => (
                <li key={a.name} className="grid gap-1">
                  <p className="flex flex-wrap justify-between gap-x-4">
                    <b className="break-words">{a.name}</b>
                    <span className="tabular-nums">{texts.of(a.points, a.max)}</span>
                  </p>
                  <Bar label={a.name} value={a.points} max={a.max} />
                  <p className="text-muted">{t.detail(a)}</p>
                </li>
              ))}
            </ul>
          </section>
          {weakest && weakest.points < weakest.max && (
            <section className={card}>
              <h2 className="text-2xl font-bold">{t.first}</h2>
              <p className="text-lg font-bold break-words">{weakest.name}</p>
              <p>{t.firstDetail(weakest.max - weakest.points)}</p>
              <Link
                to={data.practice ? `/cursos/${data.mock.course_id}/practicar` : '/mi-ruta/temas'}
                className="text-brand-ink flex min-h-11 items-center justify-self-start font-semibold"
              >
                {t.practice}
              </Link>
            </section>
          )}
        </div>
      )}
      {attempt.answers_shown ? (
        <>
          <h2 className="text-2xl font-bold">{t.answers}</h2>
          {attempt.questions.map((q) => (
            <Seen key={q.id} question={q} total={attempt.total} shown />
          ))}
        </>
      ) : (
        <p className="text-muted">{say(t.hidden[attempt.answers])}</p>
      )}
    </>
  );
}
