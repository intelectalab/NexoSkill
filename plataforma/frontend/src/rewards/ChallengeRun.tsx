import { ArrowLeft, Clock } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { asApiError } from '../http';
import { usePlace } from '../practice/place';
import { QuestionRun } from '../questions/QuestionRun';
import { navigate } from '../router';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { clock, useCountdown } from '../ui/useClock';
import { useLoad } from '../ui/useLoad';
import { type Attempt, rewards } from './api';
import { Medal } from './Medal';
import { texts } from './texts';

const t = texts.run;

export function ChallengeRun({ id }: { id: string }) {
  const { base } = usePlace();
  const [attempt, error, setAttempt] = useLoad((signal) => rewards.attempt(id, signal), id);
  return (
    <section className="grid gap-6">
      <Link
        to={`${base}/retos`}
        className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
      >
        <ArrowLeft aria-hidden="true" className="size-5" /> {t.back}
      </Link>
      <Loaded value={attempt} error={error}>
        {(now) => <Run attempt={now} onChange={setAttempt} />}
      </Loaded>
    </section>
  );
}

function Run({ attempt, onChange }: { attempt: Attempt; onChange: (attempt: Attempt) => void }) {
  const { challenge, finished } = attempt;
  const [left] = useCountdown(attempt.seconds_left);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Cambia cuando el reto se cierra sin responder la última: la pantalla salta al resultado
  const [turn, setTurn] = useState(0);
  const missing = attempt.questions.filter((q) => q.result === null).length;

  const end = async () => {
    onChange(await rewards.finish(attempt.id));
    setTurn((n) => n + 1);
  };
  const endNow = useRef(end);
  useEffect(() => {
    endNow.current = end;
  });
  const up = left === 0 && !finished;
  useEffect(() => {
    if (up) endNow.current().catch((e: unknown) => setProblem(asApiError(e).message));
  }, [up]);

  return (
    <>
      <header className="grid gap-1">
        <h1 className="text-3xl font-bold break-words sm:text-4xl">{challenge.title}</h1>
        {!finished && <p className="text-muted text-lg">{t.about(challenge.goal)}</p>}
      </header>
      {!finished && (
        <div className="border-line bg-surface sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4">
          {left !== null && (
            <p
              role="timer"
              aria-label={t.left}
              className={`flex items-center gap-2 text-2xl font-bold tabular-nums ${left <= 60 ? 'text-bad' : ''}`}
            >
              <Clock aria-hidden="true" className="size-6" /> {clock(left)}
            </p>
          )}
          <span role="status" className="sr-only">
            {left !== null && left <= 60 && left > 0 && t.oneMinute}
          </span>
          <Button look="plain" onClick={() => setAsking(true)}>
            {t.finish}
          </Button>
        </div>
      )}
      {problem && <Notice>{problem}</Notice>}
      <QuestionRun
        key={turn}
        questions={attempt.questions}
        finished={finished}
        stage={(question) => ({
          // Lo que se graba lo califica el docente: no sale en un reto
          record: () => Promise.reject(new Error('Sin grabación')),
          renewAudio: async () => {
            const fresh = await rewards.attempt(attempt.id);
            return String(fresh.questions.find((q) => q.id === question)?.prompt.audio);
          },
          voice: '',
        })}
        onAnswer={async (question, key, response) => {
          try {
            const done = await rewards.answer(attempt.id, question, key, response);
            const questions = attempt.questions.map((q) =>
              q.id === question ? { ...q, response, result: done.result } : q,
            );
            const right = questions.filter((q) => q.result?.state === 'CORRECT').length;
            const percent = (100 * right) / questions.length;
            onChange({
              ...attempt,
              questions,
              right,
              finished: done.finished,
              ...(done.finished && {
                percent,
                won: percent >= challenge.goal,
                prize: done.prize,
                seconds_left: null,
              }),
            });
            return done.result;
          } catch (e) {
            // Llegó tarde, o la respondió en otra pestaña: lo que vale es lo que dice el servidor
            if (asApiError(e).status === 409) {
              onChange(await rewards.attempt(attempt.id));
              setTurn((n) => n + 1);
            }
            throw e;
          }
        }}
      >
        {(go) => <Done attempt={attempt} onReview={() => go(0)} />}
      </QuestionRun>
      {asking && (
        <Confirm
          title={t.finishTitle}
          detail={t.finishDetail(missing)}
          action={t.finish}
          cancel={t.stay}
          onConfirm={end}
          onClose={() => setAsking(false)}
        />
      )}
    </>
  );
}

function Done({ attempt, onReview }: { attempt: Attempt; onReview: () => void }) {
  const { base } = usePlace();
  const { challenge, won, prize } = attempt;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const again = async () => {
    setBusy(true);
    try {
      navigate(`${base}/retos/intento/${(await rewards.start(challenge.id)).id}`);
    } catch (e) {
      setProblem(asApiError(e).message);
      setBusy(false);
    }
  };
  return (
    <>
      <Medal look={challenge.badge} earned={won} large />
      <h2 className="text-3xl font-bold">{won ? t.won : t.lost}</h2>
      {attempt.reason === 'TIME' && <p>{t.timeUp}</p>}
      <p className="text-2xl font-bold tabular-nums">{t.right(attempt.right, attempt.total)}</p>
      <p className="text-lg">
        {prize ? t.earned(challenge.points) : won ? t.already : t.needed(challenge.goal)}
      </p>
      {problem && <Notice>{problem}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        {challenge.playable && (
          <Button look={won ? 'plain' : 'main'} disabled={busy} onClick={() => void again()}>
            {won ? texts.challenges.actions.WON : t.again}
          </Button>
        )}
        {attempt.questions.length > 0 && (
          <Button look="plain" onClick={onReview}>
            {t.review}
          </Button>
        )}
        <Link to={`${base}/retos`} className="text-brand-ink px-3 py-3 font-semibold">
          {t.back}
        </Link>
      </div>
    </>
  );
}
