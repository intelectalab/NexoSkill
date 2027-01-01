import { Star } from 'lucide-react';
import { useState } from 'react';

import { AskHelp } from '../ai/tutor/AskHelp';
import { dayOf, plainDay } from '../dates';
import { SayButton } from '../kids/parts';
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
import { levelShown, phraseFor, tones } from './tone';
import { useStart } from './topics';

const t = texts.session;
const isKid = (level: string) => level === 'KINDER' || level === 'PRIMARY';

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
  const tone = tones[levelShown()];
  const total = session.questions.length;
  const mixed = topic !== null && session.questions.some((q) => q.topic.id !== topic.id);

  return (
    <>
      <h1 className="sr-only">{title}</h1>
      <QuestionRun
        whole={{
          exit: base,
          place: level === null ? title : `${title} · ${texts.level(level)}`,
          before: (
            <>
              {topic && <p className="text-muted">{topic.unit}</p>}
              <h2 className="text-3xl font-bold break-words">{title}</h2>
              <div className="grid gap-1 text-lg">
                <p className="font-semibold">
                  {topic ? tone.start(topic.title, total) : t.drillStart(total)}
                  {!isKid(levelShown()) && `, ${t.minutes(Math.ceil(total * 1.25))}`}
                </p>
                {mixed && <p>{t.mixed}</p>}
                <p className="text-muted text-base">{t.leave}</p>
              </div>
              {concept !== '' && <Idea concept={concept} />}
              {topic && <AskHelp order={{ task: 'START', topic: topic.id }} />}
            </>
          ),
          aside: (id) => {
            const about = session.questions.find((q) => q.id === id)?.topic;
            if (topic && about && about.id !== topic.id)
              return <p className="font-semibold">{t.from(about.title)}</p>;
            return (
              concept !== '' && (
                <details className="border-line rounded-xl border">
                  <summary className="text-brand-ink min-h-11 cursor-pointer px-4 py-2.5 font-semibold">
                    {ideaOf(concept).example === '' ? t.idea : t.ideaAndExample}
                  </summary>
                  <div className="px-4 pb-4">
                    <Idea concept={concept} />
                  </div>
                </details>
              )
            );
          },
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
          piece: (piece, to) => practice.piece(session.id, question, piece, to),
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
        note={(question) => (
          <>
            <Counted
              session={session}
              question={question}
              outcomes={outcomes}
              hasIdea={concept !== ''}
            />
            {['WRONG', 'PARTIAL'].includes(
              session.questions.find((q) => q.id === question)?.result?.state ?? '',
            ) && <AskHelp order={{ task: 'EXPLAIN', question }} />}
          </>
        )}
      >
        {(go) => <Done session={session} onReview={() => go(0)} />}
      </QuestionRun>
    </>
  );
}

/** Lo que lleva seguido hoy en el tema de la sesión: aciertos sin ayuda o errores. */
function inARow(session: PracticeSession, outcomes: Record<string, PracticeOutcome>) {
  const mine = Object.entries(outcomes)
    .filter(([id]) => session.questions.find((q) => q.id === id)?.topic.id === session.topic?.id)
    .map(([, outcome]) => outcome.counted)
    .filter((counted) => counted !== null);
  const last = mine.at(-1);
  const cut = mine.findLastIndex((counted) => counted !== last);
  return { last, times: mine.length - 1 - cut };
}

function Counted({
  session,
  question,
  outcomes,
  hasIdea,
}: {
  session: PracticeSession;
  question: string;
  outcomes: Record<string, PracticeOutcome>;
  hasIdea: boolean;
}) {
  const { start, busy, message } = useStart();
  const { topic, level, harder, easier } = session;
  const outcome = outcomes[question];
  const at = session.questions.findIndex((q) => q.id === question);
  const about = session.questions[at]?.topic;
  if (!outcome?.counted || !about) return null;

  const shown = levelShown();
  const tone = tones[shown];
  const said =
    outcome.counted === 'HELPED'
      ? t.counted.HELPED
      : phraseFor(
          outcome.counted === 'CLEAN' ? tone.right : tone.wrong,
          session.id,
          at,
          about.title,
        );
  // Lo que se propone sale de lo último que respondió, no de lo que vuelva a mirar
  const isLast = Object.keys(outcomes).at(-1) === question && !session.finished;
  const { last, times } = inARow(session, outcomes);
  const isMine = topic !== null && level !== null && about.id === topic.id && isLast;
  const stuck = isMine && last === 'WRONG' && times >= 2;
  const up = isMine && last === 'CLEAN' && times >= 3 ? harder : null;
  const to = stuck ? easier : up;
  return (
    <>
      <div className="flex items-center gap-3">
        <p className="min-w-0 text-lg">{said}</p>
        {isKid(shown) && <SayButton text={said} />}
      </div>
      {outcome.counted === 'WRONG' && <p className="text-muted">{t.counted.WRONG}</p>}
      {outcome.state === 'MASTERED' && outcome.counted === 'CLEAN' && (
        <p className="text-ok font-bold">{t.mastered}</p>
      )}
      {(to !== null || (stuck && hasIdea)) && (
        <div className="bg-soft grid justify-items-start gap-2 rounded-xl p-4">
          <p>{up !== null ? tone.harder : to !== null ? tone.easier : tone.reread}</p>
          {message && <Notice>{message}</Notice>}
          {to !== null && topic && (
            <Button look="plain" disabled={busy} onClick={() => start(topic.id, to)}>
              {up !== null ? t.harder(up) : t.easier}
            </Button>
          )}
        </div>
      )}
    </>
  );
}

function Done({ session, onReview }: { session: PracticeSession; onReview: () => void }) {
  const { base } = usePlace();
  const { topic, level, state, questions } = session;
  // Lo que domina y lo que vuelve se sabe recién al terminar
  const [ended] = useLoad((signal) => practice.open(session.id, signal), `${session.id}/fin`);
  const { start, busy, message } = useStart();
  const up = state === 'MASTERED' ? session.harder : null;
  const right = questions.filter((q) => q.result?.state === 'CORRECT').length;
  const { mastered = [], review = [] } = ended?.summary ?? {};
  const [tomorrow] = useState(() => dayOf(new Date(Date.now() + 86_400_000)));
  return (
    <>
      <h2 className="text-3xl font-bold">{t.done}</h2>
      {isKid(levelShown()) ? (
        <Stars count={Math.max(1, Math.round((3 * right) / questions.length))} />
      ) : (
        <PenScore>{t.right(right, questions.length)}</PenScore>
      )}
      {level !== null && state !== null && <p className="text-lg">{t.level(level, state)}</p>}
      {mastered.length > 0 && (
        <Kept
          title={t.summary.mastered}
          lines={mastered.map((m) => t.summary.topic(m.topic, m.level))}
        />
      )}
      {review.length > 0 && (
        <Kept
          title={t.summary.review}
          lines={review.map((r) =>
            t.summary.on(r.topic, r.on <= tomorrow ? t.summary.tomorrow : plainDay(r.on)),
          )}
        />
      )}
      {message && <Notice>{message}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        {topic && level !== null && (
          <Button disabled={busy} onClick={() => start(topic.id, up ?? level)}>
            {up === null ? t.again : t.harder(up)}
          </Button>
        )}
        <Link
          to={level === null ? `${base}/errores` : base}
          className="rounded-button border-line bg-surface hover:bg-soft inline-flex min-h-12 items-center border px-5 font-semibold no-underline"
        >
          {t.end}
        </Link>
        <button
          type="button"
          onClick={onReview}
          className="text-brand-ink min-h-11 px-3 font-semibold underline"
        >
          {t.review}
        </button>
      </div>
    </>
  );
}

function Kept({ title, lines }: { title: string; lines: string[] }) {
  return (
    <div>
      <h3 className="font-bold">{title}</h3>
      <ul className="list-disc pl-5">
        {lines.map((line) => (
          <li key={line} className="break-words">
            {line}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A los niños, estrellas: siempre al menos una, por terminar. */
function Stars({ count }: { count: number }) {
  return (
    <p role="img" aria-label={t.stars(count)} className="flex gap-2">
      {[1, 2, 3].map((n) => (
        <Star
          key={n}
          aria-hidden="true"
          className={`size-12 ${n <= count ? 'fill-accent text-warn' : 'text-muted'}`}
        />
      ))}
    </p>
  );
}
