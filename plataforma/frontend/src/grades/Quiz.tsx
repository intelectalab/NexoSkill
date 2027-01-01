import { useCallback, useContext, useEffect, useRef, useState } from 'react';

import { when } from '../dates';
import { asApiError } from '../http';
import { kinds } from '../questions/kinds';
import type { AnyKind } from '../questions/kinds/define';
import { Closed } from '../questions/Player';
import { FaceContext, faceOf } from '../questions/presentation';
import { StageContext } from '../questions/stage';
import { Stem } from '../questions/Stem';
import { useDrawn } from '../questions/styles';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { useSubmit } from '../ui/useSubmit';
import { type EndReason, quiz, type QuizAttempt, type QuizCover, type QuizQuestion } from './api';
import { examTexts } from './examTexts';
import { ReviewNote } from './ReviewNote';
import { Running } from './Running';
import { texts } from './texts';
import { useSay } from '../template';

const t = texts.quiz;
const x = examTexts.cover;
const card = 'border-line bg-surface grid gap-5 rounded-2xl border p-5 sm:p-8';

/** Un cuestionario: la portada, el intento en marcha y su resultado. */
export function Quiz({ courseId, itemId }: { courseId: string; itemId: string }) {
  const [cover, setCover] = useState<QuizCover | null>(null);
  const [attempt, setAttempt] = useState<QuizAttempt | null>(null);
  const [error, setError] = useState<string | null>(null);

  const read = useCallback(
    async (show: string | null, signal?: AbortSignal) => {
      const next = await quiz.cover(courseId, itemId, signal);
      // Si hay un intento a medias, recargar la página vuelve a él
      const id = next.open ?? show;
      return [next, id === null ? null : await quiz.attempt(courseId, itemId, id)] as const;
    },
    [courseId, itemId],
  );
  const put = useCallback(([next, opened]: Awaited<ReturnType<typeof read>>) => {
    setCover(next);
    setAttempt(opened);
    setError(null);
  }, []);
  const load = (show: string | null) =>
    read(show).then(put, (e: unknown) => setError(asApiError(e).message));
  useEffect(() => {
    const controller = new AbortController();
    read(null, controller.signal).then(
      (found) => {
        if (!controller.signal.aborted) put(found);
      },
      (e: unknown) => {
        if (!controller.signal.aborted) setError(asApiError(e).message);
      },
    );
    return () => controller.abort();
  }, [read, put]);

  if (cover === null) {
    return error ? (
      <div className="grid justify-items-start gap-3">
        <Notice>{error}</Notice>
        <Button look="plain" onClick={() => void load(null)}>
          {texts.retry}
        </Button>
      </div>
    ) : (
      <p role="status">{texts.loading}</p>
    );
  }
  if (attempt?.running) {
    return (
      <Running
        // Otra página, o ya solo entregar: empieza de nuevo con lo que dice el servidor
        key={`${attempt.id}/${String(attempt.page)}/${String(attempt.grace)}`}
        watch
        attempt={attempt}
        renew={(question) =>
          quiz
            .attempt(courseId, itemId, attempt.id)
            .then((a) => String(a.questions.find((q) => q.id === question)?.prompt.audio))
        }
        onDone={() => load(attempt.id)}
      />
    );
  }
  return (
    <div className="grid gap-6">
      {error && <Notice>{error}</Notice>}
      <Cover
        cover={cover}
        shown={attempt?.id ?? null}
        onStart={async (code) => {
          await quiz.start(courseId, itemId, code);
          await load(null);
        }}
        onSee={(id) => load(id)}
      />
      {attempt && <Finished key={attempt.id} attempt={attempt} />}
    </div>
  );
}

export function Cover({
  cover,
  shown,
  onStart,
  onSee,
}: {
  cover: QuizCover;
  shown: string | null;
  onStart: (code: string | null) => Promise<void>;
  onSee: (id: string) => Promise<void>;
}) {
  const say = useSay();
  const [code, setCode] = useState('');
  const start = useSubmit(() => onStart(cover.needs_code ? code : null));
  const can = cover.attempts_left > 0 && !cover.closed;
  const { rules } = cover;
  const told = [
    rules.extra && x.extra,
    rules.expired === 'GRACE' && rules.grace !== null && x.grace(rules.grace),
    rules.expired === 'DISCARD' && x.discard,
    rules.sequential && x.forward,
    rules.question_seconds ? x.each(rules.question_seconds) : false,
    rules.behaviour !== 'DEFERRED' && x[rules.behaviour],
    rules.wrong_penalty > 0 && x.penalty(rules.wrong_penalty),
    rules.max_exits === null ? say(x.noted) : x.exits(rules.max_exits),
  ].filter((text) => typeof text === 'string');
  return (
    <section className={card}>
      <div className="grid gap-1 text-lg">
        <p className="font-semibold">{t.questions(cover.questions)}</p>
        <p>{cover.minutes === null ? t.noLimit : t.minutes(cover.minutes)}</p>
        <p>{t.attempts(cover.attempts_left, cover.attempts_max)}</p>
        {cover.attempts_max > 1 && <p>{t.policies[cover.policy]}</p>}
        {cover.closed ? (
          <p className="font-semibold">{t.closed}</p>
        ) : (
          cover.closes_at && <p>{t.closes(when(cover.closes_at))}</p>
        )}
      </div>
      {can && (
        <section className="grid gap-2">
          <h2 className="font-semibold">{x.rules}</h2>
          <ul className="grid list-disc gap-1 pl-6">
            {told.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </section>
      )}
      {cover.message && (
        <div className="bg-soft rounded-xl p-4 text-lg">
          <RichText text={cover.message} />
        </div>
      )}
      {can && cover.outside && <Notice>{x.outside}</Notice>}
      {can && cover.next_at && <p className="font-semibold">{x.next(when(cover.next_at))}</p>}
      {start.message && <Notice>{start.message}</Notice>}
      {can && !cover.outside && !cover.next_at && (
        <form className="grid justify-items-start gap-3" noValidate onSubmit={start.onSubmit}>
          {cover.needs_code && (
            <Field
              label={x.code}
              hint={x.codeHint}
              maxLength={40}
              autoComplete="off"
              autoCapitalize="characters"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              error={start.fields.code}
            />
          )}
          <Button type="submit" disabled={start.busy || (cover.needs_code && code.trim() === '')}>
            {cover.attempts.length === 0 ? t.start : t.another}
          </Button>
          <p className="text-muted">{t.startNote}</p>
        </form>
      )}
      {cover.attempts.length > 0 && (
        <section className="grid gap-2">
          <h2 className="text-2xl font-bold">{t.results}</h2>
          <ul className="divide-line divide-y">
            {cover.attempts.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-semibold">
                    {t.attempt(a.number)} · {say(scoreOf(a))}
                  </p>
                  <p className="text-muted">
                    {when(a.finished_at)}
                    {examTexts.reasons[a.reason] &&
                      ` · ${say(String(examTexts.reasons[a.reason]))}`}
                  </p>
                </div>
                <Button
                  look="plain"
                  aria-label={t.seeOne(a.number)}
                  aria-pressed={shown === a.id}
                  onClick={() => void onSee(a.id)}
                >
                  {t.see}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}

const scoreOf = (a: { percent: number | null; reason: EndReason | null }) =>
  a.reason === 'DISCARDED'
    ? examTexts.notCounted
    : a.percent === null
      ? t.pending
      : t.good(a.percent);

function Finished({ attempt }: { attempt: QuizAttempt }) {
  const say = useSay();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const { style } = faceOf(attempt.rules);
  const { base, box } = useDrawn(style);
  /** Quien necesita contraste alto lo necesita también al revisar. */
  const strong = base === 'CONTRAST';
  return (
    <div className="grid gap-5" {...(strong && box)}>
      <section className={card}>
        <h2 ref={title} tabIndex={-1} className="text-2xl font-bold outline-none">
          {t.result} · {t.attempt(attempt.number)}
        </h2>
        <p className="text-3xl font-bold tabular-nums">{say(scoreOf(attempt))}</p>
        {attempt.reason && examTexts.reasons[attempt.reason] && (
          <p>{say(examTexts.reasons[attempt.reason] ?? '')}</p>
        )}
        {attempt.message && (
          <div className="text-lg">
            <RichText text={attempt.message} />
          </div>
        )}
        {!attempt.answers_shown && attempt.reason !== 'DISCARDED' && (
          <p className="text-muted">{say(t.hidden[attempt.answers])}</p>
        )}
      </section>
      <FaceContext
        value={{
          ...faceOf(attempt.rules),
          // Aquí el veredicto va junto a la opción: sin verde ni rojo que se confundan con él
          style: strong || base === 'PLAIN' ? style : 'VIVID',
        }}
      >
        {attempt.questions.map((q) => (
          <Seen key={q.id} question={q} total={attempt.total} shown={attempt.answers_shown} />
        ))}
      </FaceContext>
    </div>
  );
}

export function Seen({
  question,
  total,
  shown,
}: {
  question: QuizQuestion;
  total: number;
  shown: boolean;
}) {
  const view = kinds[question.kind] as AnyKind;
  const { result, review } = question;
  const stage = useContext(StageContext);
  return (
    <section className={card}>
      <p className="text-muted">
        {t.question(question.position, total)} · {t.worth(question.points)}
      </p>
      <StageContext value={{ ...stage, renewAudio: null }}>
        <div className="text-lg">
          <Stem prompt={question.prompt} />
        </div>
        {view.Play && question.board !== undefined ? (
          <view.Play
            prompt={question.prompt}
            board={question.board}
            onMove={() => undefined}
            closed
          />
        ) : question.response === null ? (
          <p className="font-semibold">{t.blankAnswer}</p>
        ) : (
          <view.Answer
            prompt={question.prompt}
            value={question.response}
            onChange={() => undefined}
            disabled
            discarded={[]}
            notes={result && result.state !== 'RETRY' ? result.notes : undefined}
          />
        )}
        {result && result.state !== 'RETRY' && (
          <Closed view={view} prompt={question.prompt} result={result} reviewed={Boolean(review)} />
        )}
        {shown && !result && <p>{t.correcting}</p>}
        {review && <ReviewNote review={review} />}
      </StageContext>
    </section>
  );
}
