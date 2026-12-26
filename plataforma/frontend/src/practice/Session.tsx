import { useState } from 'react';

import { QuestionRun } from '../questions/QuestionRun';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { PenScore } from '../ui/Pen';
import { useLoad } from '../ui/useLoad';
import { practice, type PracticeOutcome, type PracticeSession } from './api';
import { Idea } from './Idea';
import { ideaOf } from './ideaOf';
import { Back, usePlace } from './place';
import { texts } from './texts';
import { useStart } from './topics';

const t = texts.session;

export function Session({ id }: { id: string }) {
  const { base, course } = usePlace();
  const [session, error, setSession] = useLoad((signal) => practice.open(id, signal), id);
  return session === null ? (
    <main className="mx-auto grid max-w-3xl gap-6 p-4">
      <Back to={base}>{course === null ? t.toPath : t.back}</Back>
      {error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>}
    </main>
  ) : (
    <Run session={session} onChange={setSession} />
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
  const { base } = usePlace();
  const title = topic?.title ?? (level === null ? t.drill : texts.practice.title);
  const concept = topic?.concept.trim() ?? '';

  return (
    <>
      <h1 className="sr-only">{title}</h1>
      <QuestionRun
        whole={{
          exit: base,
          place: level === null ? title : `${title} · ${texts.level(level)}`,
          ...(topic &&
            concept !== '' && {
              before: (
                <>
                  <p className="text-muted">{topic.unit}</p>
                  <h2 className="text-3xl font-bold break-words">{title}</h2>
                  <Idea concept={concept} />
                </>
              ),
              aside: (
                <details className="border-line rounded-xl border">
                  <summary className="text-brand-ink min-h-11 cursor-pointer px-4 py-2.5 font-semibold">
                    {ideaOf(concept).example === '' ? t.idea : t.ideaAndExample}
                  </summary>
                  <div className="px-4 pb-4">
                    <Idea concept={concept} />
                  </div>
                </details>
              ),
            }),
        }}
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
  const { base, course } = usePlace();
  const { topic, level, state, harder, questions } = session;
  const { start, busy, message } = useStart();
  const up = state === 'MASTERED' ? harder : null;
  return (
    <>
      <h2 className="text-3xl font-bold">{t.done}</h2>
      <PenScore>
        {t.right(questions.filter((q) => q.result?.state === 'CORRECT').length, questions.length)}
      </PenScore>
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
          to={level === null ? `${base}/errores` : base}
          className="text-brand-ink px-3 py-3 font-semibold"
        >
          {level === null ? t.errors : course === null ? t.path : t.topics}
        </Link>
      </div>
    </>
  );
}
