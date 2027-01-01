import { CheckCircle2 } from 'lucide-react';
import { useState } from 'react';

import { asApiError } from '../http';
import { kinds } from '../questions/kinds';
import type { AnyKind } from '../questions/kinds/define';
import { Closed } from '../questions/Player';
import { FaceContext, faceOf } from '../questions/presentation';
import { Stem } from '../questions/Stem';
import { useDrawn } from '../questions/styles';
import { Verdict } from '../questions/Verdict';
import { useSay } from '../template';
import { useCourseLevel } from '../theme/level';
import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { live, type PlayerGame, type Question } from './api';
import { Clock, Podium, Table, Tiles, tilesOf } from './parts';
import { texts as t } from './texts';
import { useGame } from './useGame';

/** La partida en el teléfono del alumno. Recargar la página lo devuelve a su sitio. */
export function PlayGame({ course, id }: { course: string; id: string }) {
  const say = useSay();
  const { game, error, ahead, refresh } = useGame<PlayerGame>(
    id,
    (signal) => live.look(id, signal),
    { first: () => live.join(id) },
  );
  useCourseLevel(course, game?.level);
  const { box } = useDrawn(game?.style ?? 'INTENSE');
  const back = (
    <Link
      to={`/cursos/${course}`}
      className="text-brand-ink inline-flex min-h-11 items-center font-semibold"
    >
      {say(t.back)}
    </Link>
  );

  if (game === null)
    return (
      <main className="mx-auto grid max-w-3xl gap-4 p-5">
        {error ? <Notice>{error.message}</Notice> : <p role="status">{t.loading}</p>}
        {error && back}
      </main>
    );
  const { phase, me, question, result } = game;
  // El estilo que se eligió al abrirla, de borde a borde
  return (
    <FaceContext value={faceOf(game)}>
      <div {...box} className="min-h-dvh">
        <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-5 p-4 sm:p-6">
          <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <h1 className="min-w-0 text-lg font-bold break-words">{game.title}</h1>
            {phase === 'QUESTION' || phase === 'RESULT' ? (
              <p className="text-muted font-semibold tabular-nums">
                {t.question(game.position, game.total)}
              </p>
            ) : (
              back
            )}
          </header>
          {error && (
            <p role="status" className="bg-warn-soft text-warn rounded-xl px-4 py-2 font-semibold">
              {t.offline}
            </p>
          )}

          {phase === 'LOBBY' && (
            <div role="status" className="grid flex-1 place-content-center gap-3 py-10 text-center">
              <CheckCircle2 aria-hidden="true" className="text-ok mx-auto size-16" />
              <p className="text-3xl font-bold">{t.play.inside}</p>
              <p className="text-lg">{say(t.play.wait)}</p>
              <p className="text-muted">{t.play.others(game.players)}</p>
            </div>
          )}

          {phase === 'QUESTION' && question && (
            <Clock key={question.id} game={game} ahead={ahead}>
              {(open) => (
                <Ask
                  question={question}
                  answered={me?.answered === true}
                  open={open}
                  onSend={(response) => live.answer(game.id, question.id, response)}
                  onStale={refresh}
                />
              )}
            </Clock>
          )}

          {phase === 'RESULT' && (
            <>
              {result && me?.answered && <Verdict key={game.position} state={result.state} />}
              <div role="status" className="grid gap-1 text-center">
                {result && !me?.answered ? (
                  <>
                    <p className="text-3xl font-bold">{t.play.late}</p>
                    <p className="text-muted">{t.play.lateDetail}</p>
                  </>
                ) : (
                  result && (
                    <p className="text-brand-ink text-4xl font-bold tabular-nums">
                      {t.play.won(result.won)}
                    </p>
                  )
                )}
                {me && (
                  <p className="text-lg">
                    {t.play.total(me.points)}
                    {me.place !== null && ` · ${t.place(me.place)}`}
                  </p>
                )}
              </div>
              {question && (
                <div className="text-lg font-semibold">
                  <Stem prompt={question.prompt} />
                </div>
              )}
              {result && question && (
                <Closed
                  view={kinds[question.kind] as AnyKind}
                  prompt={question.prompt}
                  result={result}
                />
              )}
              <Table top={game.top} />
            </>
          )}

          {phase === 'FINISHED' && (
            <div className="grid flex-1 content-center gap-6 py-6 text-center">
              <div className="grid gap-1">
                <p className="text-3xl font-bold">{t.play.over}</p>
                {me && (
                  <p className="text-lg">
                    {t.play.final(me.points)}
                    {me.place !== null && ` · ${t.place(me.place)}`}
                  </p>
                )}
              </div>
              <Podium top={game.top} />
            </div>
          )}
        </main>
      </div>
    </FaceContext>
  );
}

/** La pregunta: con una sola correcta, tocar es responder. */
export function Ask({
  question,
  answered: before = false,
  open,
  onSend,
  onStale,
}: {
  question: Question;
  answered?: boolean;
  open: boolean;
  onSend: (response: unknown) => Promise<void>;
  onStale: () => void;
}) {
  const [value, setValue] = useState<unknown>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const view = kinds[question.kind] as AnyKind;
  const tiles = tilesOf(question);
  const many = question.kind === 'multi';
  const answered = sent || before;

  const send = async (response: unknown) => {
    if (busy || answered) return;
    setBusy(true);
    setError(null);
    setValue(response);
    try {
      await onSend(response);
      // No hace falta preguntar nada: con cien alumnos respondiendo juntos sería el doble de peticiones
      setSent(true);
    } catch (e) {
      const problem = asApiError(e);
      // Ya estaba guardada, quizá desde otra pestaña; o llegó tarde: el servidor dice en qué va
      if (problem.code === 'ALREADY_ANSWERED' || problem.code === 'QUESTION_CLOSED') onStale();
      else setError(problem.fields.response ?? problem.message);
    }
    setBusy(false);
  };

  if (answered)
    return (
      <div role="status" className="grid flex-1 place-content-center gap-3 py-10 text-center">
        <CheckCircle2 aria-hidden="true" className="text-brand-ink mx-auto size-16" />
        <p className="text-3xl font-bold">{t.play.sent}</p>
        <p className="text-muted text-lg">{t.play.sentDetail}</p>
      </div>
    );

  const statement = question.kind === 'tf' && tiles !== null;
  const chosen =
    (value as { selected?: string | string[] } | null)?.selected ??
    Object.entries((value as { values?: Record<string, boolean> } | null)?.values ?? {}).map(
      ([key, yes]) => `${key}:${yes ? '1' : '0'}`,
    );
  const list = Array.isArray(chosen) ? chosen : [chosen];
  const pick = (id: string) => {
    if (many)
      return setValue({
        selected: list.includes(id) ? list.filter((other) => other !== id) : [...list, id],
      });
    if (statement) {
      const [key = '', yes] = id.split(':');
      return void send({ values: { [key]: yes === '1' } });
    }
    void send({ selected: id });
  };
  return (
    <div className="grid gap-5">
      <div className="text-xl leading-snug font-bold sm:text-2xl">
        <Stem prompt={question.prompt} />
        {statement && <Statement prompt={question.prompt} />}
      </div>
      {many && <p className="text-muted">{t.play.many}</p>}
      {tiles ? (
        <Tiles tiles={tiles} chosen={list} many={many} disabled={busy || !open} onPick={pick} />
      ) : (
        <view.Answer
          prompt={question.prompt}
          value={value}
          onChange={setValue}
          disabled={busy || !open}
          discarded={[]}
        />
      )}
      {error && <Notice>{error}</Notice>}
      {(many || tiles === null) && (
        <Button
          className="min-h-14 text-lg"
          disabled={busy || !open || value === null || !view.ready(question.prompt, value)}
          onClick={() => void send(value)}
        >
          {t.play.send}
        </Button>
      )}
    </div>
  );
}

/** La única afirmación de un verdadero o falso. */
export function Statement({ prompt }: { prompt: object }) {
  const [only] = (prompt as { statements: { text: string }[] }).statements;
  return only ? <Stem prompt={{ stem: only.text }} /> : null;
}
