import { PartyPopper } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { scanned } from '../files';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import { activity, type ActivityState, type Result } from './api';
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

/** Las preguntas de una actividad, de una en una. */
export function Activity({
  courseId,
  itemId,
  initial,
}: {
  courseId: string;
  itemId: string;
  initial: ActivityState;
}) {
  const [state, setState] = useState(initial);
  const isOpen = (result: Result | null) => result === null || result.state === 'RETRY';
  const firstOpen = (s: ActivityState) => s.questions.findIndex((q) => isOpen(q.result));
  // -1: la pantalla del resultado
  const [at, setAt] = useState(() => (initial.finished ? -1 : Math.max(0, firstOpen(initial))));
  // Si la red falla, el reintento lleva la misma clave: la respuesta no cuenta dos veces
  const pending = useRef<{ body: string; key: string } | null>(null);

  const again = useSubmit(async () => {
    const next = await activity.again(courseId, itemId);
    setState(next);
    setAt(Math.max(0, firstOpen(next)));
  });

  const check = async (id: string, response: unknown) => {
    const body = JSON.stringify([id, response]);
    if (pending.current?.body !== body) pending.current = { body, key: crypto.randomUUID() };
    const outcome = await activity.answer(courseId, itemId, id, pending.current.key, response);
    pending.current = null;
    setState((s) => ({
      ...s,
      finished: outcome.finished,
      percent: outcome.percent,
      questions: s.questions.map((q) =>
        q.id === id ? { ...q, response, result: outcome.result } : q,
      ),
    }));
    return outcome.result;
  };

  const move = async (id: string, turn: number, next: object) => {
    const played = await activity.move(courseId, itemId, id, turn, next);
    setState((s) => ({
      ...s,
      finished: played.finished,
      percent: played.percent,
      questions: s.questions.map((q) =>
        q.id === id ? { ...q, board: played.board, result: played.result } : q,
      ),
    }));
    return played;
  };
  const stage = (id: string): Stage => ({
    record: async (audio) => {
      const file = await activity.record(courseId, itemId, id, audio);
      // Si sigue en revisión, el servidor lo dice al enviar
      await scanned(file);
      return file;
    },
    renewAudio: async () => {
      const fresh = await activity.open(courseId, itemId);
      return String(fresh.questions.find((q) => q.id === id)?.prompt.audio);
    },
    voice: '',
  });

  // Al pasar de pregunta, quien usa teclado o lector de pantalla empieza por ella
  const view = useRef<HTMLElement>(null);
  const shown = useRef(at);
  useEffect(() => {
    if (shown.current !== at) view.current?.focus();
    shown.current = at;
  }, [at]);

  const question = state.questions[at];
  const total = state.questions.length;

  return (
    <div className="grid gap-6">
      <nav aria-label={t.go}>
        <ol className="flex flex-wrap gap-2">
          {state.questions.map((q, i) => {
            const status = q.result?.state ?? 'NONE';
            return (
              <li key={q.id}>
                <button
                  type="button"
                  aria-current={i === at ? 'step' : undefined}
                  aria-label={`${t.question(i + 1, total)}, ${t.states[status]}`}
                  onClick={() => setAt(i)}
                  className={`aria-[current=step]:outline-brand-ink grid size-11 place-items-center rounded-full border-2 font-bold tabular-nums aria-[current=step]:outline-3 aria-[current=step]:outline-offset-2 ${dots[status]}`}
                >
                  {i + 1}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {question ? (
        <section
          ref={view}
          tabIndex={-1}
          className="outline-none border-line bg-surface grid gap-4 rounded-2xl border p-5 sm:p-8"
        >
          <p className="text-muted">{t.question(at + 1, total)}</p>
          <StageContext value={stage(question.id)}>
            <Player
              key={question.id}
              kind={question.kind}
              prompt={question.prompt}
              response={question.response}
              result={question.result}
              review={question.review}
              board={question.board}
              onMove={(turn, next) => move(question.id, turn, next)}
              onCheck={(response) => check(question.id, response)}
            >
              <Button
                className="justify-self-start"
                onClick={() => setAt(state.finished && at === total - 1 ? -1 : nextOf(state, at))}
              >
                {state.finished && at === total - 1 ? t.finish : t.next}
              </Button>
            </Player>
          </StageContext>
        </section>
      ) : (
        <section
          ref={view}
          tabIndex={-1}
          className="outline-none border-line bg-surface grid justify-items-start gap-4 rounded-2xl border p-5 sm:p-8"
        >
          <PartyPopper aria-hidden="true" className="text-brand-ink size-10" />
          <h2 className="text-3xl font-bold">{t.done}</h2>
          {state.percent === null ? (
            <p className="text-lg">{t.pending}</p>
          ) : (
            <p className="text-ok text-4xl font-bold tabular-nums">{t.percent(state.percent)}</p>
          )}
          <p className="text-muted">{t.attempt(state.attempt)}</p>
          {again.message && <Notice>{again.message}</Notice>}
          <div className="flex flex-wrap gap-3">
            <Button onClick={again.run} disabled={again.busy}>
              {t.again}
            </Button>
            <Button look="plain" onClick={() => setAt(0)}>
              {t.review}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}

/** La siguiente sin responder; si ya no queda ninguna, la que sigue en orden. */
function nextOf(state: ActivityState, at: number): number {
  if (state.finished) return at + 1 < state.questions.length ? at + 1 : -1;
  const open = (i: number) => {
    const result = state.questions[i]?.result ?? null;
    return result === null || result.state === 'RETRY';
  };
  const order = state.questions.map((_, i) => (at + 1 + i) % state.questions.length);
  return order.find(open) ?? -1;
}
