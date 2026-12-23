import { type ReactNode, useContext, useEffect, useRef, useState } from 'react';

import { ChildContext } from '../theme/child';
import { Button } from '../ui/Button';
import { Tick } from '../ui/Pen';
import type { ActivityQuestion, Played, Result } from './api';
import { Player } from './Player';
import { type Stage, StageContext } from './stage';
import { texts } from './texts';

const t = texts.activity;

const dots: Record<Result['state'] | 'NONE', string> = {
  CORRECT: 'bg-ok-soft text-ok border-ok',
  PARTIAL: 'bg-warn-soft text-warn border-warn',
  WRONG: 'bg-bad-soft text-bad border-bad',
  SENT: 'bg-soft text-ink border-muted',
  RETRY: 'text-ink border-muted',
  NONE: 'text-ink border-muted',
};

const isOpen = (q: ActivityQuestion | undefined) => !q?.result || q.result.state === 'RETRY';
const firstOpen = (questions: ActivityQuestion[]) => Math.max(0, questions.findIndex(isOpen));

/** Varias preguntas, de una en una, y al final su resultado. La usan la actividad de un curso y la práctica. */
export function QuestionRun({
  questions,
  finished,
  stage,
  onAnswer,
  onMove,
  note,
  children,
}: {
  questions: ActivityQuestion[];
  finished: boolean;
  stage: (id: string) => Stage;
  /** Repetir la petición con la misma clave no cuenta dos veces. */
  onAnswer: (id: string, key: string, response: unknown) => Promise<Result>;
  onMove?: (id: string, turn: number, move: object) => Promise<Played>;
  /** Algo más que decir cuando la pregunta se cierra. */
  note?: (id: string) => ReactNode;
  /** La pantalla del resultado. Recibe cómo ir a una pregunta. */
  children: (go: (at: number) => void) => ReactNode;
}) {
  // -1: la pantalla del resultado
  const [at, setAt] = useState(() => (finished ? -1 : firstOpen(questions)));
  // Si la red falla, el reintento lleva la misma clave: la respuesta no cuenta dos veces
  const pending = useRef<{ body: string; key: string } | null>(null);

  const check = async (id: string, response: unknown) => {
    const body = JSON.stringify([id, response]);
    if (pending.current?.body !== body) pending.current = { body, key: crypto.randomUUID() };
    const result = await onAnswer(id, pending.current.key, response);
    pending.current = null;
    return result;
  };

  // Al pasar de pregunta, quien usa teclado o lector de pantalla empieza por ella
  const view = useRef<HTMLElement>(null);
  const shown = useRef(at);
  useEffect(() => {
    if (shown.current !== at) view.current?.focus();
    shown.current = at;
  }, [at]);

  const child = useContext(ChildContext);
  const question = questions[at];
  const total = questions.length;
  const last = finished && at === total - 1;

  return (
    <div className="grid gap-6">
      <nav aria-label={t.go}>
        <ol className="flex flex-wrap gap-2">
          {questions.map((q, i) => {
            const state = q.result?.state ?? 'NONE';
            const status = child && state === 'WRONG' ? 'PARTIAL' : state;
            const marked = !child && (state === 'CORRECT' || state === 'WRONG');
            return (
              <li key={q.id}>
                <button
                  type="button"
                  aria-current={i === at ? 'step' : undefined}
                  aria-label={`${t.question(i + 1, total)}, ${t.states[status]}`}
                  onClick={() => setAt(i)}
                  className={`aria-[current=step]:outline-brand-ink relative grid size-11 place-items-center border-2 font-bold tabular-nums aria-[current=step]:outline-3 aria-[current=step]:outline-offset-2 ${child ? 'rounded-full' : 'rounded-lg'} ${dots[marked ? 'NONE' : status]}`}
                >
                  {i + 1}
                  {marked && (
                    <span className="absolute -top-2 -right-1.5">
                      <Tick wrong={state === 'WRONG'} className="size-5" />
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <section
        key={at}
        ref={view}
        tabIndex={-1}
        className={`outline-none border-line bg-surface grid gap-4 rounded-2xl border p-5 sm:p-8 ${question ? '' : 'justify-items-start'}`}
      >
        {question ? (
          <>
            {!child && <p className="text-muted">{t.question(at + 1, total)}</p>}
            <StageContext value={stage(question.id)}>
              <Player
                kind={question.kind}
                prompt={question.prompt}
                response={question.response}
                result={question.result}
                review={question.review}
                board={question.board}
                {...(onMove && {
                  onMove: (turn: number, next: object) => onMove(question.id, turn, next),
                })}
                onCheck={(response) => check(question.id, response)}
              >
                {note?.(question.id)}
                <Button
                  className="justify-self-start"
                  onClick={() => setAt(last ? -1 : nextOf(questions, finished, at))}
                >
                  {last ? t.finish : t.next}
                </Button>
              </Player>
            </StageContext>
          </>
        ) : (
          children(setAt)
        )}
      </section>
    </div>
  );
}

/** La siguiente sin responder; si ya no queda ninguna, la que sigue en orden. */
function nextOf(questions: ActivityQuestion[], finished: boolean, at: number): number {
  if (finished) return at + 1 < questions.length ? at + 1 : -1;
  const order = questions.map((_, i) => (at + 1 + i) % questions.length);
  return order.find((i) => isOpen(questions[i])) ?? -1;
}
