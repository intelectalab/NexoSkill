import { Check } from 'lucide-react';
import { useContext, useEffect, useState } from 'react';

import { asApiError } from '../http';
import { allows, Permissions } from '../permissions';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { RichText } from '../ui/RichText';
import { Status } from '../ui/Status';
import { useLoad } from '../ui/useLoad';
import { type GameItemState, live, pathOf } from './api';
import { RunFacts, RunItem, Standing } from './RunGame';
import { StartButton } from './StartGame';
import { texts } from './texts';

const t = texts.item;
const EVERY = 5000;
const card = 'border-line bg-surface grid gap-4 rounded-2xl border p-5';
const link =
  'bg-brand text-on-brand rounded-button inline-flex min-h-12 items-center justify-self-start px-6 font-bold no-underline hover:brightness-110';

/** La partida como actividad de un módulo: el alumno entra cuando su docente la abre. Queda hecha al responder. */
export function GameItem({
  courseId,
  itemId,
  sample,
}: {
  courseId: string;
  itemId: string;
  /** La vista previa de un formulario: no pide nada. */
  sample?: GameItemState;
}) {
  const say = useSay();
  const [turn, setTurn] = useState(0);
  const [shown, error, setShown] = useLoad(
    (signal) => (sample ? Promise.resolve(sample) : live.item(courseId, itemId, signal)),
    `${courseId} ${itemId} ${String(turn)}`,
  );
  // El botón aparece solo cuando se abre la partida, y la lista se pone al día
  const scheduled = shown?.mode === 'SCHEDULED';
  const still = sample !== undefined || (shown?.closed === true && !scheduled);
  useEffect(() => {
    if (still) return;
    const look = () => {
      if (!document.hidden) setTurn((n) => n + 1);
    };
    // En la programada no se espera a nadie: basta con mirarla al volver
    const timer = scheduled ? undefined : setInterval(look, EVERY);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [still, scheduled]);

  if (shown === null)
    return error ? <Notice>{error}</Notice> : <p role="status">{texts.loading}</p>;
  if (scheduled && !shown.staff)
    return (
      <RunItem
        courseId={courseId}
        itemId={itemId}
        shown={shown}
        sample={sample !== undefined}
        onOver={() => setTurn((n) => n + 1)}
      />
    );
  return (
    <div className="grid gap-5">
      <section className={card}>
        {scheduled && <RunFacts shown={shown} />}
        {shown.text && <RichText text={shown.text} />}
        {shown.done && (
          <p className="text-ok flex items-center gap-2 text-lg font-semibold">
            <Check aria-hidden="true" className="size-6" /> {t.done}
          </p>
        )}
        {shown.games.map((game) => (
          <Link key={game.id} to={pathOf(courseId, game.id)} className={link}>
            {shown.staff ? t.resume : t.enter}
            {game.code && <span className="ml-2 tabular-nums">· {game.code}</span>}
          </Link>
        ))}
        {shown.closed ? (
          <p className="text-lg font-semibold">{t.closed}</p>
        ) : scheduled ? null : shown.staff ? (
          <Opening course={courseId} item={itemId} />
        ) : (
          shown.games.length === 0 &&
          !shown.done && (
            <p role="status" className="text-lg font-semibold">
              {say(t.wait)}
            </p>
          )
        )}
      </section>
      {scheduled && <Standing shown={shown} />}
      {shown.people && (
        <People
          people={shown.people}
          onMark={async (student) => setShown(await live.mark(courseId, itemId, [student]))}
        />
      )}
    </div>
  );
}

/** A quién se le puede dar por hecha: no participó. */
const lacking = (state: string) => state === 'MISSING' || state === 'LEFT';

function Opening({ course, item }: { course: string; item: string }) {
  return allows(useContext(Permissions), 'attendance.take') ? (
    <div>
      <StartButton course={course} item={item} />
    </div>
  ) : null;
}

/** Quién jugó. A quien faltó, se la marca su docente. */
function People({
  people,
  onMark,
}: {
  people: NonNullable<GameItemState['people']>;
  onMark: (student: string) => Promise<void>;
}) {
  const say = useSay();
  const marks = allows(useContext(Permissions), 'attendance.take');
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const mark = async (student: string) => {
    setBusy(student);
    setProblem(null);
    try {
      await onMark(student);
    } catch (e) {
      setProblem(asApiError(e).message);
    }
    setBusy(null);
  };
  return (
    <section className={card}>
      <div>
        <h2 className="text-xl font-bold">{t.people}</h2>
        {marks && <p className="text-muted">{t.peopleNote}</p>}
      </div>
      {problem && <Notice>{problem}</Notice>}
      {people.length === 0 ? (
        <p>{say(t.nobody)}</p>
      ) : (
        <ul className="divide-line divide-y">
          {people.map((p) => (
            <li
              key={p.id}
              className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2"
            >
              <span className="min-w-0 flex-1 basis-40 font-semibold break-words">
                {p.name}
                {p.points !== undefined && (
                  <span className="text-muted block font-normal">
                    {texts.run.score(p.points, p.hits ?? 0, p.total ?? 0)}
                  </span>
                )}
              </span>
              <Status tone={lacking(p.state) ? 'warn' : 'ok'}>{say(t.states[p.state])}</Status>
              {marks && lacking(p.state) && (
                <Button look="plain" disabled={busy !== null} onClick={() => void mark(p.id)}>
                  {t.mark}
                  <span className="sr-only">: {p.name}</span>
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
