import { Flame } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { when } from '../dates';
import { kinds } from '../questions/kinds';
import type { AnyKind } from '../questions/kinds/define';
import { Closed } from '../questions/Player';
import { FaceContext, faceOf } from '../questions/presentation';
import { Stem } from '../questions/Stem';
import { useDrawn } from '../questions/styles';
import { Verdict } from '../questions/Verdict';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { useSubmit } from '../ui/useSubmit';
import { type GameItemState, live, type Reviewed, type Run } from './api';
import { Clock, Podium, Table } from './parts';
import { Ask, Statement } from './PlayGame';
import { texts } from './texts';
import { useSay } from '../template';

const t = texts.run;
const card = 'border-line bg-surface grid gap-4 rounded-2xl border p-5';

/** Lo que dura y hasta cuándo se puede jugar. */
export function RunFacts({ shown }: { shown: GameItemState }) {
  return (
    <p className="text-lg font-semibold">
      {(shown.total ?? 0) > 0 && t.facts(shown.total ?? 0, texts.start.each(shown.seconds ?? 0))}
      {shown.closes_at && !shown.closed && ` ${t.until(when(shown.closes_at))}`}
    </p>
  );
}

/** La partida programada, para el alumno: la juega solo, una vez, cuando puede. */
export function RunItem({
  courseId,
  itemId,
  shown,
  sample = false,
  onOver,
}: {
  courseId: string;
  itemId: string;
  shown: GameItemState;
  /** La vista previa: no pide nada. */
  sample?: boolean;
  /** Terminó: la actividad se vuelve a mirar, con su puesto en el podio. */
  onOver: () => void;
}) {
  const [run, setRun] = useState<Run | null>(shown.run ?? null);
  const [asked, setAsked] = useState(0);
  const take = useCallback((next: Run, at: number) => {
    setAsked(at);
    setRun(next);
  }, []);
  const begin = useSubmit(async () => {
    const at = Date.now();
    take(await live.play(courseId, itemId), at);
  });
  const now = shown.run?.phase === 'FINISHED' ? shown.run : run;
  if (now !== null && now.phase !== 'FINISHED')
    return (
      <Playing
        run={now}
        asked={asked}
        course={courseId}
        item={itemId}
        onRun={(next, at) => {
          take(next, at);
          if (next.phase === 'FINISHED') onOver();
        }}
      />
    );
  return (
    <div className="grid gap-5">
      <section className={card}>
        {shown.text && <RichText text={shown.text} />}
        {now === null && !shown.closed && (
          <>
            <RunFacts shown={shown} />
            <p>{t.rules}</p>
            {begin.message && <Notice>{begin.message}</Notice>}
            <Button
              className="min-h-14 justify-self-start px-8 text-lg"
              disabled={begin.busy || sample}
              onClick={begin.run}
            >
              {t.start}
            </Button>
          </>
        )}
        {now === null && shown.closed && (
          <p className="text-lg font-semibold">{shown.done ? texts.item.done : t.missed}</p>
        )}
        {now !== null && (
          <div role="status" className="grid gap-1 text-center">
            <p className="text-3xl font-bold">{t.over}</p>
            <p className="text-lg">
              {texts.play.final(now.points)} · {t.hits(now.hits, now.total)}
              {shown.place != null && ` · ${texts.place(shown.place)}`}
            </p>
          </div>
        )}
      </section>
      <Standing shown={shown} />
      {shown.review ? (
        <Answers list={shown.review} />
      ) : (
        now !== null && <p className="text-muted">{shown.closes_at ? t.later : t.never}</p>
      )}
    </div>
  );
}

/** El podio se arma solo, a medida que terminan. */
export function Standing({ shown: { top = [], players = 0 } }: { shown: GameItemState }) {
  const say = useSay();
  return (
    <section className={card}>
      <div>
        <h2 className="text-xl font-bold">{texts.podium}</h2>
        <p className="text-muted">{say(t.played(players))}</p>
      </div>
      {players > 0 && <Podium top={top} />}
      {top.length > 3 && <Table top={top} />}
    </section>
  );
}

function Playing({
  run,
  asked,
  course,
  item,
  onRun,
}: {
  run: Run;
  /** Cuándo se pidió lo que se muestra: con eso se sabe cuánto se adelanta el reloj del servidor. */
  asked: number;
  course: string;
  item: string;
  onRun: (next: Run, asked: number) => void;
}) {
  const { box } = useDrawn('INTENSE');
  const { phase, question, position, opens, closes, now } = run;
  const waiting = phase === 'QUESTION' && question === null;
  const [ahead, setAhead] = useState(0);
  const best = useRef(Infinity);
  const took = useRef(onRun);
  useEffect(() => {
    took.current = onRun;
  });
  useEffect(() => {
    const at = Date.now();
    const trip = asked === 0 ? 0 : at - asked;
    // La medida más rápida es la que menos se equivoca
    if (trip > best.current) return;
    best.current = asked === 0 ? Infinity : trip;
    setAhead(now + trip / 2 - at);
  }, [now, asked]);

  const refresh = useCallback(async () => {
    const at = Date.now();
    took.current(await live.play(course, item), at);
  }, [course, item]);
  const [cut, setCut] = useState(false);
  // Al terminar la cuenta se pide la pregunta, y su tiempo corre desde que se entrega.
  // Si se acaba sin responder, el servidor dice en qué quedó
  useEffect(() => {
    const due = waiting ? opens : closes;
    if (phase !== 'QUESTION' || due === null) return;
    let timer: ReturnType<typeof setTimeout>;
    const ask = (wait: number) => {
      timer = setTimeout(() => {
        refresh().then(
          () => setCut(false),
          () => {
            setCut(true);
            ask(waiting ? 800 : 2500);
          },
        );
      }, wait);
    };
    const left = due - (Date.now() + ahead);
    ask(waiting ? Math.max(50, left) : Math.max(300, left + 250));
    return () => clearTimeout(timer);
    // «now» cambia con cada respuesta: si se pidió un instante antes, se vuelve a pedir
  }, [phase, waiting, opens, closes, now, ahead, refresh]);

  const onward = useSubmit(async () => {
    const at = Date.now();
    onRun(await live.onward(course, item, position), at);
  });
  return (
    <FaceContext value={faceOf({ style: 'INTENSE' })}>
      <section
        {...box}
        aria-label={texts.question(position, run.total)}
        className="text-ink flex min-h-96 flex-col gap-5 rounded-2xl p-4 sm:p-6"
      >
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 font-semibold tabular-nums">
          <p>{texts.question(position, run.total)}</p>
          <p className="flex items-center gap-4">
            {run.streak > 1 && (
              <span className="inline-flex items-center gap-1">
                <Flame aria-hidden="true" className="size-5" /> {t.streak(run.streak)}
              </span>
            )}
            {texts.points(run.points)}
          </p>
        </header>
        {cut && (
          <p role="status" className="bg-warn-soft text-warn rounded-xl px-4 py-2 font-semibold">
            {texts.offline}
          </p>
        )}
        {waiting && (
          <Clock game={run} ahead={ahead} ready={t.ready} waiting>
            {() => null}
          </Clock>
        )}
        {phase === 'QUESTION' && question && (
          <Clock key={question.id} game={run} ahead={ahead} ready={t.ready}>
            {(open) => (
              <Ask
                question={question}
                open={open}
                onSend={async (response) => {
                  const at = Date.now();
                  onRun(await live.reply(course, item, question.id, response), at);
                }}
                onStale={() => void refresh().catch(() => setCut(true))}
              />
            )}
          </Clock>
        )}
        {phase === 'RESULT' && (
          <div className="grid flex-1 content-center gap-6 py-4 text-center">
            {run.result && <Verdict key={position} state={run.result.state} />}
            <div role="status" className="grid gap-1">
              <p className="text-3xl font-bold">
                {run.result ? t.states[run.result.state] : texts.play.late}
              </p>
              <p className="text-lg">
                {run.result ? texts.play.won(run.result.won) : texts.play.lateDetail}
              </p>
            </div>
            {onward.message && <Notice>{onward.message}</Notice>}
            <Button
              autoFocus
              className="min-h-14 justify-self-center px-8 text-lg"
              disabled={onward.busy}
              onClick={onward.run}
            >
              {position < run.total ? texts.host.next : texts.host.last}
            </Button>
          </div>
        )}
      </section>
    </FaceContext>
  );
}

/** Sus preguntas con la correcta: solo cuando ya nadie puede jugarla. */
function Answers({ list }: { list: Reviewed[] }) {
  return (
    <section className={card}>
      <h2 className="text-xl font-bold">{t.answers}</h2>
      <ol className="grid gap-6">
        {list.map((q, i) => (
          <li
            key={q.id}
            className="border-line grid gap-3 border-t pt-4 first:border-t-0 first:pt-0"
          >
            <div className="text-lg font-semibold">
              <p className="text-muted text-base">{texts.question(i + 1, list.length)}</p>
              <Stem prompt={q.prompt} />
              {q.kind === 'tf' && <Statement prompt={q.prompt} />}
            </div>
            {!q.answered && <p className="text-muted">{texts.play.lateDetail}</p>}
            <Closed view={kinds[q.kind] as AnyKind} prompt={q.prompt} result={q.result} />
          </li>
        ))}
      </ol>
    </section>
  );
}
