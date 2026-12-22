import { CircleAlert, CircleCheck, Clock } from 'lucide-react';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';

import { when } from '../dates';
import { scanned } from '../files';
import { asApiError } from '../http';
import { kinds } from '../questions/kinds';
import type { AnyKind } from '../questions/kinds/define';
import { Closed } from '../questions/Player';
import { type Stage, StageContext } from '../questions/stage';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { useSubmit } from '../ui/useSubmit';
import { quiz, type QuizAttempt, type QuizCover, type QuizQuestion } from './api';
import { ReviewNote } from './ReviewNote';
import { texts } from './texts';

const t = texts.quiz;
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
        key={attempt.id}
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
        onStart={async () => {
          await quiz.start(courseId, itemId);
          await load(null);
        }}
        onSee={(id) => load(id)}
      />
      {attempt && <Finished key={attempt.id} attempt={attempt} />}
    </div>
  );
}

function Cover({
  cover,
  shown,
  onStart,
  onSee,
}: {
  cover: QuizCover;
  shown: string | null;
  onStart: () => Promise<void>;
  onSee: (id: string) => Promise<void>;
}) {
  const start = useSubmit(onStart);
  const can = cover.attempts_left > 0 && !cover.closed;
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
      {start.message && <Notice>{start.message}</Notice>}
      {can && (
        <div className="grid justify-items-start gap-2">
          <Button onClick={start.run} disabled={start.busy}>
            {cover.attempts.length === 0 ? t.start : t.another}
          </Button>
          <p className="text-muted">{t.startNote}</p>
        </div>
      )}
      {cover.attempts.length > 0 && (
        <section className="grid gap-2">
          <h2 className="text-2xl font-bold">{t.results}</h2>
          <ul className="divide-line divide-y">
            {cover.attempts.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-semibold">
                    {t.attempt(a.number)} · {a.percent === null ? t.pending : t.good(a.percent)}
                  </p>
                  <p className="text-muted">
                    {when(a.finished_at)}
                    {a.reason === 'TIME' && ` · ${t.byTime}`}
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

const clock = (seconds: number) => {
  const two = (n: number) => String(n).padStart(2, '0');
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return h > 0 ? `${String(h)}:${two(m)}:${two(s)}` : `${String(m)}:${two(s)}`;
};

/** El reloj lo lleva el servidor; aquí solo se cuenta lo que dijo que quedaba, y se corrige cada vez que responde. */
function useCountdown(initial: number | null) {
  const end = useRef(0);
  const [left, setLeft] = useState(initial);
  const sync = useCallback((seconds: number | null) => {
    if (seconds !== null) end.current = Date.now() + seconds * 1000;
  }, []);
  useEffect(() => {
    if (initial === null) return;
    sync(initial);
    const timer = setInterval(
      () => setLeft(Math.max(0, Math.ceil((end.current - Date.now()) / 1000))),
      500,
    );
    return () => clearInterval(timer);
  }, [initial, sync]);
  return [left, sync] as const;
}

function Running({
  attempt,
  renew,
  onDone,
}: {
  attempt: QuizAttempt;
  renew: (question: string) => Promise<string>;
  onDone: () => Promise<void>;
}) {
  const [left, sync] = useCountdown(attempt.seconds_left);
  const [questions, setQuestions] = useState(attempt.questions);
  const [values, setValues] = useState<Record<string, unknown>>(() =>
    Object.fromEntries(attempt.questions.map((q) => [q.id, q.response])),
  );
  const [at, setAt] = useState(0);
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState<'saved' | 'saving' | 'unsaved'>('saved');
  const [problem, setProblem] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);

  // Lo que falta guardar, por pregunta. Se envía de a uno y en orden: así nunca queda una versión vieja encima
  const waiting = useRef(new Map<string, unknown>());
  const line = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const stage = (id: string): Stage => ({
    record: async (audio) => {
      const file = await quiz.record(attempt.id, id, audio);
      await scanned(file);
      return file;
    },
    renewAudio: () => renew(id),
    voice: '',
  });

  const flush = (): Promise<void> => {
    clearTimeout(timer.current);
    line.current = line.current
      .catch(() => undefined)
      .then(async () => {
        for (const [id, value] of [...waiting.current]) {
          const question = questions.find((q) => q.id === id);
          const view = kinds[question?.kind ?? ''] as AnyKind;
          // Una grabación a medias todavía no es una respuesta
          const ready = !view.prepare || view.ready(question?.prompt, value);
          const response = ready && view.prepare ? await view.prepare(value, stage(id)) : value;
          const saved = await quiz.save(attempt.id, id, ready ? response : null);
          if (waiting.current.get(id) === value) waiting.current.delete(id);
          sync(saved.seconds_left);
          setQuestions((all) =>
            all.map((q) =>
              q.id === id ? { ...q, answered: saved.answered, problem: saved.problem } : q,
            ),
          );
        }
        setSaving(waiting.current.size === 0 ? 'saved' : 'saving');
        setProblem(null);
      });
    return line.current;
  };
  const save = () => {
    flush().catch((e: unknown) => {
      const error = asApiError(e);
      if (error.code === 'QUIZ_FINISHED') {
        void onDone();
        return;
      }
      setProblem(Object.values(error.fields)[0] ?? null);
      setSaving('unsaved');
      // Sin red se insiste solo; un dato que el servidor rechaza espera a que lo cambie
      if (error.status === 0 || error.status >= 500) timer.current = setTimeout(save, 4000);
    });
  };

  const end = async (timeUp = false) => {
    setEnding(true);
    try {
      await flush();
    } catch (e) {
      // Con el tiempo vencido vale lo guardado hasta aquí
      if (!timeUp && asApiError(e).code !== 'QUIZ_FINISHED') {
        setEnding(false);
        setSaving('unsaved');
        throw e;
      }
    }
    try {
      await quiz.finish(attempt.id);
      await onDone();
    } catch (e) {
      setEnding(false);
      throw e;
    }
  };
  // Al llegar a cero se entrega solo. Si falla, el servidor lo cierra igual: al volver se ve el resultado
  const up = left === 0;
  const endNow = useRef(end);
  useEffect(() => {
    endNow.current = end;
  });
  useEffect(() => {
    if (up) endNow.current(true).catch((e: unknown) => setProblem(asApiError(e).message));
  }, [up]);
  useEffect(() => () => clearTimeout(timer.current), []);

  // Si cierra la pestaña con algo sin guardar, el navegador pregunta antes
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (waiting.current.size > 0) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  const view = useRef<HTMLElement>(null);
  const shown = useRef(at);
  useEffect(() => {
    if (shown.current !== at) view.current?.focus();
    shown.current = at;
  }, [at]);

  const go = (to: number) => {
    if (waiting.current.size > 0) save();
    setAt(to);
  };
  const question = questions[at];
  const total = questions.length;
  const blank = questions.filter((q) => !q.answered).length;
  const incomplete = questions.filter((q) => q.answered && q.problem !== null).length;
  const minutes = left === null ? null : Math.ceil(left / 60);

  return (
    <div className="grid gap-5">
      <div className="border-line bg-surface sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4">
        {left === null ? (
          <span>{t.noLimit}</span>
        ) : (
          <p
            role="timer"
            aria-label={t.left}
            className={`flex items-center gap-2 text-2xl font-bold tabular-nums ${left <= 60 ? 'text-bad' : ''}`}
          >
            <Clock aria-hidden="true" className="size-6" /> {clock(left)}
          </p>
        )}
        <Button onClick={() => setAsking(true)} disabled={ending}>
          {t.finish}
        </Button>
        <span role="status" className="sr-only">
          {(minutes === 5 || minutes === 1) && left !== 0 && t.warn(minutes)}
        </span>
      </div>
      <nav aria-label={t.go}>
        <ol className="flex flex-wrap gap-2">
          {questions.map((q, i) => {
            const state = q.problem !== null ? 'incomplete' : q.answered ? 'answered' : 'blank';
            return (
              <li key={q.id}>
                <button
                  type="button"
                  aria-current={i === at ? 'step' : undefined}
                  aria-label={`${t.question(i + 1, total)}, ${t[state]}`}
                  onClick={() => go(i)}
                  className={`aria-[current=step]:outline-brand-ink grid size-11 place-items-center rounded-full border-2 font-bold tabular-nums aria-[current=step]:outline-3 aria-[current=step]:outline-offset-2 ${
                    state === 'answered'
                      ? 'bg-brand text-on-brand border-brand'
                      : state === 'incomplete'
                        ? 'bg-warn-soft text-warn border-warn'
                        : 'text-ink border-muted'
                  }`}
                >
                  {i + 1}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {left === 0 && !problem && <p role="status">{t.timeUp}</p>}
      {problem && <Notice>{problem}</Notice>}
      {question && (
        <section ref={view} tabIndex={-1} className={`${card} scroll-mt-28 outline-none`}>
          <p className="text-muted">
            {t.question(at + 1, total)} · {t.worth(question.points)}
          </p>
          <StageContext value={stage(question.id)}>
            <Answering
              key={question.id}
              question={question}
              value={values[question.id] ?? null}
              disabled={ending || left === 0}
              onChange={(next) => {
                setValues((all) => ({ ...all, [question.id]: next }));
                waiting.current.set(question.id, next);
                setSaving('saving');
                clearTimeout(timer.current);
                timer.current = setTimeout(save, 700);
              }}
            />
          </StageContext>
          {question.problem && (
            <p className="text-warn flex items-start gap-2 font-semibold">
              <CircleAlert aria-hidden="true" className="mt-1 size-5 shrink-0" />
              {question.problem}
            </p>
          )}
          <p
            role="status"
            className={`flex items-center gap-2 ${saving === 'unsaved' ? 'text-bad font-semibold' : 'text-muted'}`}
          >
            {saving === 'saved' && question.answered && (
              <CircleCheck aria-hidden="true" className="size-5" />
            )}
            {saving === 'saved' ? question.answered && t.saved : t[saving]}
          </p>
          <div className="flex flex-wrap gap-3">
            <Button look="plain" disabled={at === 0} onClick={() => go(at - 1)}>
              {t.previous}
            </Button>
            {at < total - 1 ? (
              <Button onClick={() => go(at + 1)}>{t.next}</Button>
            ) : (
              <Button onClick={() => setAsking(true)} disabled={ending}>
                {t.finish}
              </Button>
            )}
          </div>
        </section>
      )}
      {asking && !up && (
        <Confirm
          title={t.confirm}
          detail={
            blank + incomplete === 0
              ? t.allDone
              : [blank > 0 && t.missing(blank), incomplete > 0 && t.unfinished(incomplete)]
                  .filter(Boolean)
                  .join(' ')
          }
          action={t.hand}
          cancel={t.keep}
          onConfirm={() => end()}
          onClose={() => setAsking(false)}
        />
      )}
    </div>
  );
}

function Answering({
  question,
  value,
  disabled,
  onChange,
}: {
  question: QuizQuestion;
  value: unknown;
  disabled: boolean;
  onChange: (next: unknown) => void;
}) {
  const view = kinds[question.kind] as AnyKind;
  const [start] = useState(() => view.start?.(question.prompt) ?? null);
  return (
    <>
      <div className="text-lg">
        <RichText text={question.prompt.stem} />
      </div>
      <view.Answer
        prompt={question.prompt}
        value={value ?? start}
        onChange={onChange}
        disabled={disabled}
        discarded={[]}
      />
    </>
  );
}

function Finished({ attempt }: { attempt: QuizAttempt }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <div className="grid gap-5">
      <section className={card}>
        <h2 ref={title} tabIndex={-1} className="text-2xl font-bold outline-none">
          {t.result} · {t.attempt(attempt.number)}
        </h2>
        <p className="text-3xl font-bold tabular-nums">
          {attempt.percent === null ? t.pending : t.good(attempt.percent)}
        </p>
        {attempt.reason === 'TIME' && <p>{t.byTime}</p>}
        {!attempt.answers_shown && <p className="text-muted">{t.hidden[attempt.answers]}</p>}
      </section>
      {attempt.questions.map((q) => (
        <Seen key={q.id} question={q} total={attempt.total} shown={attempt.answers_shown} />
      ))}
    </div>
  );
}

function Seen({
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
          <RichText text={question.prompt.stem} />
        </div>
        {question.response === null ? (
          <p className="font-semibold">{t.blankAnswer}</p>
        ) : (
          <view.Answer
            prompt={question.prompt}
            value={question.response}
            onChange={() => undefined}
            disabled
            discarded={[]}
          />
        )}
        {result && (
          <Closed view={view} prompt={question.prompt} result={result} reviewed={Boolean(review)} />
        )}
        {shown && !result && <p>{t.correcting}</p>}
        {review && <ReviewNote review={review} />}
      </StageContext>
    </section>
  );
}
