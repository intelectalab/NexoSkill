import { CircleAlert, CircleCheck, Clock, WifiOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { scanned } from '../files';
import { asApiError } from '../http';
import type { Result } from '../questions/api';
import { kinds } from '../questions/kinds';
import type { AnyKind } from '../questions/kinds/define';
import { Closed, Retry } from '../questions/Player';
import { FaceContext, faceOf, useFace } from '../questions/presentation';
import { type Stage, StageContext } from '../questions/stage';
import { Stem } from '../questions/Stem';
import { useDrawn } from '../questions/styles';
import { Verdict } from '../questions/Verdict';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Notice } from '../ui/Notice';
import { clock, useCountdown } from '../ui/useClock';
import { quiz, type QuizAttempt, type QuizQuestion } from './api';
import { examTexts } from './examTexts';
import { texts } from './texts';
import { useWatch } from './useWatch';

const t = texts.quiz;
const x = examTexts.run;
const card = 'border-line bg-surface grid gap-5 rounded-2xl border p-5 sm:p-8';

/** El servidor ya no recibe esa respuesta: hay que volver a mirar cómo está el intento. */
const settled = [
  'QUIZ_FINISHED',
  'ONLY_HAND_IN',
  'QUESTION_TIME',
  'NAVIGATION_LOCKED',
  'ALREADY_ANSWERED',
];
const isSettled = (e: unknown) => settled.includes(asApiError(e).code ?? '');
const isClosed = (result: Result | null | undefined) => result != null && result.state !== 'RETRY';

/** El intento en marcha: lo usan un cuestionario y un simulacro. */
export function Running({
  attempt,
  renew,
  onDone,
  words = t,
  watch = false,
}: {
  attempt: QuizAttempt;
  renew: (question: string) => Promise<string>;
  words?: Pick<typeof t, 'confirm' | 'missing'>;
  /** Anotar cuándo sale de la ventana. */
  watch?: boolean;
  onDone: () => Promise<void>;
}) {
  const [left, sync] = useCountdown(attempt.seconds_left);
  const [own] = useCountdown(attempt.question_left ?? null);
  const [questions, setQuestions] = useState(attempt.questions);
  const [values, setValues] = useState<Record<string, unknown>>(() =>
    Object.fromEntries(attempt.questions.map((q) => [q.id, q.response])),
  );
  const [at, setAt] = useState(0);
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState<'saved' | 'saving' | 'unsaved'>('saved');
  const [problem, setProblem] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [checking, setChecking] = useState<string | null>(null);
  const [last, setLast] = useState<string | null>(null);
  const { rules } = attempt;
  const { exits, offline } = useWatch(attempt.id, watch && !attempt.grace, attempt.exits, () => {
    void onDone();
  });

  // Lo que falta guardar, por pregunta. Se envía de a uno y en orden: así nunca queda una versión vieja encima
  const waiting = useRef(new Map<string, unknown>());
  const line = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Si la red falla al comprobar, se repite con la misma clave: así no gasta otra oportunidad
  const keys = useRef(new Map<string, string>());
  const moving = useRef(false);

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
      if (isSettled(e)) {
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
      if (!timeUp && !isSettled(e)) {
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
  const change = (id: string, next: unknown) => {
    setValues((all) => ({ ...all, [id]: next }));
    keys.current.delete(id);
    waiting.current.set(id, next);
    setLast(id);
    setSaving('saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(save, 700);
  };

  /** Comprueba una sola pregunta, después de lo que ya estaba en la fila. */
  const check = async (question: QuizQuestion) => {
    const { id } = question;
    const view = kinds[question.kind] as AnyKind;
    const key = keys.current.get(id) ?? crypto.randomUUID();
    keys.current.set(id, key);
    waiting.current.delete(id);
    setChecking(id);
    setProblem(null);
    const sent = line.current
      .catch(() => undefined)
      .then(async () => {
        const value = values[id];
        const response = view.prepare ? await view.prepare(value, stage(id)) : value;
        return quiz.check(attempt.id, id, key, response);
      });
    line.current = sent.then(
      () => undefined,
      () => undefined,
    );
    try {
      const result = await sent;
      keys.current.delete(id);
      setQuestions((all) =>
        all.map((q) => (q.id === id ? { ...q, result, answered: true, problem: null } : q)),
      );
      setSaving(waiting.current.size === 0 ? 'saved' : 'saving');
      // La opción descartada ya no se puede volver a enviar
      if (result.state === 'RETRY' && result.discarded.length > 0) {
        setValues((all) => ({ ...all, [id]: null }));
      }
    } catch (e) {
      if (isSettled(e)) void onDone();
      else setProblem(Object.values(asApiError(e).fields)[0] ?? asApiError(e).message);
    }
    setChecking(null);
  };

  /** Una jugada: el tablero lo lleva el servidor, y al terminar trae cómo le fue. */
  const play = async (question: QuizQuestion, move: object) => {
    if (moving.current || question.board === undefined) return;
    moving.current = true;
    try {
      const { board, result } = await quiz.move(attempt.id, question.id, question.board.turn, move);
      setQuestions((all) =>
        all.map((q) =>
          q.id === question.id ? { ...q, board, ...(result && { result, answered: true }) } : q,
        ),
      );
      setProblem(null);
    } catch (e) {
      if (isSettled(e)) void onDone();
      else setProblem(asApiError(e).message);
    }
    moving.current = false;
  };

  const nextPage = async () => {
    await flush();
    await quiz.advance(attempt.id, attempt.page ?? 1);
    await onDone();
  };

  // Al llegar a cero, lo que eligió su docente: entregar, dejarle unos minutos para entregar, o no contarlo
  const timeUp = async () => {
    if (rules.expired === 'SUBMIT') return end(true);
    const more = rules.expired === 'GRACE' && !attempt.grace;
    if (more) await flush().catch(() => undefined);
    // El servidor espera unos segundos a lo que venía en camino antes de cerrarlo
    await new Promise((done) => setTimeout(done, more ? 1000 : 6500));
    await onDone();
  };
  // Si falla, el servidor lo cierra igual: al volver se ve el resultado
  const up = left === 0;
  const endNow = useRef(timeUp);
  useEffect(() => {
    endNow.current = timeUp;
  });
  useEffect(() => {
    if (up) endNow.current().catch((e: unknown) => setProblem(asApiError(e).message));
  }, [up]);
  useEffect(() => () => clearTimeout(timer.current), []);

  // Cada pregunta con su tiempo: al acabarse pasa sola a la siguiente y, en la última, entrega. Lo que ya se corrigió no corre
  const timing = own !== null && !attempt.grace && !up && !isClosed(questions[0]?.result);
  const ownUp = timing && own === 0;
  const passOn = async () => {
    if (attempt.page === attempt.total) return end(true);
    // Vale lo que alcanzó a guardar
    await flush().catch(() => undefined);
    await quiz.advance(attempt.id, attempt.page ?? 1);
    await onDone();
  };
  const passNow = useRef(passOn);
  useEffect(() => {
    passNow.current = passOn;
  });
  useEffect(() => {
    if (!ownUp) return;
    let here = true;
    let again: ReturnType<typeof setTimeout>;
    const pass = () => {
      passNow
        .current()
        .catch((e: unknown) => {
          if (here) setProblem(asApiError(e).message);
        })
        .finally(() => {
          // Sin conexión se insiste solo: nadie se queda sin seguir ni sin entregar
          if (here) again = setTimeout(pass, 4000);
        });
    };
    pass();
    return () => {
      here = false;
      clearTimeout(again);
    };
  }, [ownUp]);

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
  const total = attempt.total;
  // Si solo avanza, el servidor manda únicamente la página en la que está
  const size = rules.sequential || rules.per_page === 0 ? questions.length : rules.per_page;
  const page = Math.floor(at / size);
  const here = questions.slice(page * size, (page + 1) * size);
  const pages = rules.per_page === 0 ? 1 : Math.ceil(total / rules.per_page);
  const lastPage = rules.sequential ? attempt.page === pages : page === pages - 1;
  const ahead = lastPage || !rules.sequential ? 0 : total - (questions.at(-1)?.position ?? total);
  const locked = ending || left === 0 || attempt.grace || ownUp;
  const face = faceOf(rules);
  const { box } = useDrawn(face.style);
  const blank = questions.filter((q) => !q.answered).length;
  const incomplete = questions.filter((q) => q.answered && q.problem !== null).length;
  const undone = blank + incomplete;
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
        <Button onClick={() => setAsking(true)} disabled={ending || left === 0}>
          {t.finish}
        </Button>
        {/* Si solo avanza, el servidor manda la página en la que está: no se sabe el resto */}
        {!rules.sequential && (
          <p className="text-muted w-full tabular-nums">
            {t.tally(questions.length - undone, incomplete, blank)}
          </p>
        )}
        <span role="status" className="sr-only">
          {(minutes === 5 || minutes === 1) && left !== 0 && t.warn(minutes)}
        </span>
      </div>
      {/* Con todas a la vista no hay a dónde ir: basta el resumen */}
      {!rules.sequential && rules.per_page !== 0 && (
        <Numbers questions={questions} at={at} total={total} onGo={go} />
      )}

      {attempt.grace && left !== 0 && <Notice>{x.grace}</Notice>}
      {left === 0 && !problem && (
        <p role="status">{rules.expired === 'SUBMIT' ? t.timeUp : x.over}</p>
      )}
      {offline && (
        <p role="status" className="bg-warn-soft flex items-center gap-3 rounded-xl p-4">
          <WifiOff aria-hidden="true" className="text-warn size-5 shrink-0" /> {x.offline}
        </p>
      )}
      {rules.max_exits !== null && exits > 0 && (
        <p role="status" className="bg-warn-soft rounded-xl p-4 font-semibold">
          {x.exits(exits, rules.max_exits)}
        </p>
      )}
      {problem && <Notice>{problem}</Notice>}
      {pages > 1 && rules.per_page > 1 && (
        <p className="text-muted">
          {x.page(rules.sequential ? (attempt.page ?? 1) : page + 1, pages)}
        </p>
      )}
      {here.map((question) => {
        const status = question.id === last ? saving : 'saved';
        return (
          <section
            key={question.id}
            ref={question === questions[at] ? view : undefined}
            tabIndex={-1}
            {...box}
            className={`${card} scroll-mt-28 outline-none`}
          >
            {timing && <Own left={own} total={rules.question_seconds ?? own} />}
            <p className="text-muted">
              {t.question(question.position, total)} · {t.worth(question.points)}
            </p>
            <FaceContext value={face}>
              <StageContext value={stage(question.id)}>
                <Answering
                  question={question}
                  value={values[question.id] ?? null}
                  disabled={locked || checking === question.id || isClosed(question.result)}
                  onChange={(next) => change(question.id, next)}
                  onMove={(move) => void play(question, move)}
                />
                {rules.behaviour !== 'DEFERRED' && (
                  <Checked
                    question={question}
                    value={values[question.id] ?? null}
                    busy={checking === question.id}
                    disabled={locked || checking !== null}
                    onCheck={() => void check(question)}
                  />
                )}
              </StageContext>
            </FaceContext>
            {question.problem && (
              <p className="text-warn flex items-start gap-2 font-semibold">
                <CircleAlert aria-hidden="true" className="mt-1 size-5 shrink-0" />
                {question.problem}
              </p>
            )}
            <p
              role="status"
              className={`flex items-center gap-2 empty:hidden ${status === 'unsaved' ? 'text-bad font-semibold' : 'text-muted'}`}
            >
              {status === 'saved' && question.answered && (
                <CircleCheck aria-hidden="true" className="size-5" />
              )}
              {status === 'saved' ? question.answered && t.saved : t[status]}
            </p>
          </section>
        );
      })}
      <div className="flex flex-wrap gap-3">
        {!rules.sequential && pages > 1 && (
          <Button look="plain" disabled={page === 0} onClick={() => go((page - 1) * size)}>
            {t.previous}
          </Button>
        )}
        {lastPage ? (
          <Button onClick={() => setAsking(true)} disabled={ending || left === 0}>
            {t.finish}
          </Button>
        ) : rules.sequential ? (
          <Button
            disabled={locked}
            onClick={() => {
              if (undone > 0) setLeaving(true);
              else nextPage().catch((e: unknown) => setProblem(asApiError(e).message));
            }}
          >
            {rules.per_page > 1 ? x.nextPage : t.next}
          </Button>
        ) : (
          <Button onClick={() => go((page + 1) * size)}>{t.next}</Button>
        )}
      </div>
      {leaving && !up && !ownUp && (
        <Confirm
          title={rules.per_page > 1 ? x.leave : x.leaveOne}
          detail={x.leaveDetail(undone)}
          action={x.leaveYes}
          cancel={t.keep}
          onConfirm={nextPage}
          onClose={() => setLeaving(false)}
        />
      )}
      {asking && !up && !ownUp && (
        <Confirm
          title={words.confirm}
          detail={
            undone + ahead === 0
              ? t.allDone
              : [
                  ahead > 0 && x.ahead(ahead),
                  blank > 0 && words.missing(blank),
                  incomplete > 0 && t.unfinished(incomplete),
                ]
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

/** La cuenta atrás de la pregunta, en su tarjeta. */
function Own({ left, total }: { left: number; total: number }) {
  const hurry = left <= 5;
  return (
    <div className="grid gap-2">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="bg-soft h-3 flex-1 overflow-hidden rounded-full">
          <span
            className={`block h-full rounded-full transition-[width] duration-500 ease-linear ${hurry ? 'bg-bad' : 'bg-brand'}`}
            style={{ width: `${String(Math.min(100, (100 * left) / Math.max(1, total)))}%` }}
          />
        </span>
        <span
          role="timer"
          aria-label={x.own}
          className={`min-w-10 text-right text-2xl font-bold tabular-nums ${hurry ? 'text-bad' : ''}`}
        >
          {left < 60 ? left : clock(left)}
        </span>
      </div>
      <p role="status" className={left === 0 ? 'font-semibold' : 'sr-only'}>
        {left === 0 ? x.ownOver : left <= 10 && x.ownSoon}
      </p>
    </div>
  );
}

/** Desde cuántas preguntas el mapa se achica: sin esto, cien ocupan trece filas en un teléfono. */
const MANY = 30;
const dots = {
  answered: 'bg-brand text-on-brand border-brand',
  incomplete: 'bg-warn-soft text-warn border-warn border-dashed',
  blank: 'text-ink border-muted',
};

/** El mapa de preguntas. Cada estado se distingue también sin color: llena, punteada o vacía. */
function Numbers({
  questions,
  at,
  total,
  onGo,
}: {
  questions: QuizQuestion[];
  at: number;
  total: number;
  onGo: (at: number) => void;
}) {
  const many = questions.length > MANY;
  const [all, setAll] = useState(false);
  const strip = many && !all;
  const list = useRef<HTMLOListElement>(null);
  // La tira sigue al alumno, sin mover la página
  useEffect(() => {
    const here = list.current?.children[at] as HTMLElement | undefined;
    if (!many || !list.current || !here) return;
    list.current.scrollLeft = here.offsetLeft - (list.current.clientWidth - here.offsetWidth) / 2;
    list.current.scrollTop = here.offsetTop - (list.current.clientHeight - here.offsetHeight) / 2;
  }, [at, many, all]);
  return (
    <nav aria-label={t.go} className="flex items-center gap-3">
      <ol
        ref={list}
        className={`relative flex min-w-0 flex-1 ${
          strip
            ? 'gap-1.5 overflow-x-auto p-1.5'
            : many
              ? 'max-h-48 flex-wrap gap-1.5 overflow-y-auto p-1.5'
              : 'flex-wrap gap-2'
        }`}
      >
        {questions.map((q, i) => {
          const state = q.problem !== null ? 'incomplete' : q.answered ? 'answered' : 'blank';
          return (
            <li key={q.id} className="shrink-0">
              <button
                type="button"
                aria-current={i === at ? 'step' : undefined}
                aria-label={`${t.question(i + 1, total)}, ${t[state]}`}
                onClick={() => onGo(i)}
                className={`aria-[current=step]:outline-brand-ink grid place-items-center rounded-full border-2 font-bold tabular-nums aria-[current=step]:outline-3 aria-[current=step]:outline-offset-2 ${many ? 'size-9 text-sm' : 'size-11'} ${dots[state]}`}
              >
                {i + 1}
              </button>
            </li>
          );
        })}
      </ol>
      {many && (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className="text-brand-ink min-h-11 shrink-0 font-semibold underline"
        >
          {all ? t.less : t.all}
        </button>
      )}
    </nav>
  );
}

function Answering({
  question,
  value,
  disabled,
  onChange,
  onMove,
}: {
  question: QuizQuestion;
  value: unknown;
  disabled: boolean;
  onChange: (next: unknown) => void;
  onMove: (move: object) => void;
}) {
  const view = kinds[question.kind] as AnyKind;
  const [start] = useState(() => view.start?.(question.prompt) ?? null);
  const { big } = useFace();
  return (
    <>
      <div className={big ? 'text-2xl leading-snug font-bold sm:text-4xl' : 'text-lg'}>
        <Stem prompt={question.prompt} />
      </div>
      {view.Play && question.board !== undefined && (
        <view.Play
          prompt={question.prompt}
          board={question.board}
          onMove={onMove}
          closed={disabled}
        />
      )}
      <view.Answer
        prompt={question.prompt}
        value={value ?? start}
        onChange={onChange}
        disabled={disabled}
        discarded={question.result?.state === 'RETRY' ? question.result.discarded : []}
        notes={
          question.result && question.result.state !== 'RETRY' ? question.result.notes : undefined
        }
      />
    </>
  );
}

/** El botón para comprobar y cómo le fue. Al llegar el resultado, el foco va ahí: se lee en voz alta. */
function Checked({
  question,
  value,
  busy,
  disabled,
  onCheck,
}: {
  question: QuizQuestion;
  value: unknown;
  busy: boolean;
  disabled: boolean;
  onCheck: () => void;
}) {
  const view = kinds[question.kind] as AnyKind;
  const result = question.result ?? null;
  const panel = useRef<HTMLDivElement>(null);
  const first = useRef(result);
  const [began] = useState(result);
  const { big } = useFace();
  useEffect(() => {
    if (result !== first.current) panel.current?.focus();
    first.current = result;
  }, [result]);
  return (
    <>
      <div ref={panel} tabIndex={-1} className="grid gap-4 outline-none empty:hidden">
        {result?.state === 'RETRY' && <Retry result={result} />}
        {result !== null && result.state !== 'RETRY' && (
          <Closed view={view} prompt={question.prompt} result={result} />
        )}
      </div>
      {big && result !== began && isClosed(result) && <Verdict state={result?.state ?? ''} />}
      {!isClosed(result) && !view.Play && (
        <Button
          look="plain"
          className="justify-self-start"
          disabled={disabled || value === null || !view.ready(question.prompt, value)}
          onClick={onCheck}
        >
          {busy ? x.checking : view.byTeacher ? x.send : result ? x.again : x.check}
        </Button>
      )}
    </>
  );
}
