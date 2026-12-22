import { ArrowLeft, PartyPopper } from 'lucide-react';
import { useState } from 'react';

import { QuestionRun } from '../questions/QuestionRun';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { useLoad } from '../ui/useLoad';
import { practice, type PracticeOutcome, type PracticeSession } from './api';
import { texts } from './texts';
import { useStart } from './topics';

const t = texts.session;

export function Session({ id }: { id: string }) {
  const [session, error, setSession] = useLoad((signal) => practice.open(id, signal), id);
  return (
    <section className="grid gap-6">
      <Link
        to="/practicar"
        className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
      >
        <ArrowLeft aria-hidden="true" className="size-5" /> {t.back}
      </Link>
      {error && <Notice>{error}</Notice>}
      {session === null ? (
        !error && <p role="status">{texts.loading}</p>
      ) : (
        <Run session={session} onChange={setSession} />
      )}
    </section>
  );
}

function Run({
  session,
  onChange,
}: {
  session: PracticeSession;
  onChange: (session: PracticeSession) => void;
}) {
  const { topic, level } = session;
  // Solo de las que respondió ahora: al recargar, el resumen dice cómo quedó el nivel
  const [outcomes, setOutcomes] = useState<Record<string, PracticeOutcome>>({});

  return (
    <>
      <header className="grid gap-1">
        <h1 className="text-3xl font-bold break-words sm:text-4xl">
          {topic?.title ?? (level === null ? t.drill : texts.practice.title)}
        </h1>
        {level !== null && <p className="text-muted text-lg">{texts.level(level)}</p>}
      </header>
      {topic?.concept && (
        <details className="border-line bg-surface rounded-2xl border">
          <summary className="min-h-12 cursor-pointer px-5 py-3 font-semibold">{t.concept}</summary>
          <div className="px-5 pb-5">
            <RichText text={topic.concept} />
          </div>
        </details>
      )}
      <QuestionRun
        questions={session.questions}
        finished={session.finished}
        stage={(question) => ({
          // Lo que se graba lo califica el docente: no sale en la práctica
          record: () => Promise.reject(new Error('Sin grabación')),
          renewAudio: async () => {
            const fresh = await practice.open(session.id);
            return String(fresh.questions.find((q) => q.id === question)?.prompt.audio);
          },
          voice: '',
        })}
        onAnswer={async (question, key, response) => {
          const outcome = await practice.answer(session.id, question, key, response);
          setOutcomes((o) => ({ ...o, [question]: outcome }));
          onChange({
            ...session,
            finished: outcome.finished,
            state: level === null ? null : (outcome.state ?? session.state),
            questions: session.questions.map((q) =>
              q.id === question ? { ...q, response, result: outcome.result } : q,
            ),
          });
          return outcome.result;
        }}
        note={(question) => <Counted outcome={outcomes[question]} />}
      >
        {(go) => <Done session={session} onReview={() => go(0)} />}
      </QuestionRun>
    </>
  );
}

function Counted({ outcome }: { outcome: PracticeOutcome | undefined }) {
  if (!outcome?.counted) return null;
  if (outcome.counted !== 'CLEAN') return <p>{t.counted[outcome.counted]}</p>;
  return outcome.state === 'MASTERED' ? <p className="text-ok font-bold">{t.mastered}</p> : null;
}

function Done({ session, onReview }: { session: PracticeSession; onReview: () => void }) {
  const { topic, level, state, harder, questions } = session;
  const { start, busy, message } = useStart();
  const up = state === 'MASTERED' ? harder : null;
  return (
    <>
      <PartyPopper aria-hidden="true" className="text-brand-ink size-10" />
      <h2 className="text-3xl font-bold">{t.done}</h2>
      <p className="text-2xl font-bold tabular-nums">
        {t.right(questions.filter((q) => q.result?.state === 'CORRECT').length, questions.length)}
      </p>
      {level !== null && state !== null && <p className="text-lg">{t.level(level, state)}</p>}
      {message && <Notice>{message}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        {topic && up !== null && (
          <Button disabled={busy} onClick={() => start(topic.id, up)}>
            {t.harder(up)}
          </Button>
        )}
        {topic && level !== null && (
          <Button
            look={up === null ? 'main' : 'plain'}
            disabled={busy}
            onClick={() => start(topic.id, level)}
          >
            {t.again}
          </Button>
        )}
        <Button look="plain" onClick={onReview}>
          {t.review}
        </Button>
        <Link
          to={level === null ? '/practicar/errores' : '/mi-ruta'}
          className="text-brand-ink px-3 py-3 font-semibold"
        >
          {level === null ? t.errors : t.path}
        </Link>
      </div>
    </>
  );
}
