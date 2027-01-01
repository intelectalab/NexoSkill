import { MonitorUp } from 'lucide-react';
import { useState } from 'react';

import type { Chip } from '../questions/kinds/define';
import { FaceContext, faceOf } from '../questions/presentation';
import { Stem } from '../questions/Stem';
import { useDrawn } from '../questions/styles';
import { texts as questionTexts } from '../questions/texts';
import { hrefOf } from '../router';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { WithFormulas } from '../ui/RichText';
import { useSubmit } from '../ui/useSubmit';
import { type HostedGame, live, type Question, screenOf } from './api';
import { Clock, Podium, rightOf, Table, Tiles, tilesOf } from './parts';
import { Statement } from './PlayGame';
import { texts as t } from './texts';
import { useGame } from './useGame';

const spaced = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`;

/**
 * La partida en grande. Con los botones la lleva el docente; con `screen` es la que se proyecta en otra ventana, sin
 * botones. Las dos muestran lo mismo: ninguna tiene la respuesta antes de que la pregunta cierre.
 */
export function HostGame({
  course,
  id,
  screen = false,
}: {
  course: string;
  id: string;
  screen?: boolean;
}) {
  const say = useSay();
  const { game, error, ahead, act } = useGame<HostedGame>(id, (signal) => live.host(id, signal), {
    counts: true,
  });
  const { box, tone } = useDrawn(game?.style ?? 'INTENSE');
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
  const { phase, question } = game;
  return (
    <FaceContext value={faceOf(game)}>
      <main {...box} className="flex min-h-dvh flex-col gap-5 p-4 sm:p-8">
        <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
          <h1 className="min-w-0 text-xl font-bold break-words sm:text-2xl">{game.title}</h1>
          <p className="text-muted flex flex-wrap gap-x-5 text-lg font-semibold tabular-nums">
            {(phase === 'QUESTION' || phase === 'RESULT') && (
              <>
                <span>{t.question(game.position, game.total)}</span>
                {/* Quien llega tarde también puede entrar */}
                <span>{spaced(game.code)}</span>
              </>
            )}
          </p>
        </header>
        {error && (
          <p role="status" className="bg-warn-soft text-warn rounded-xl px-4 py-2 font-semibold">
            {t.offline}
          </p>
        )}

        <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6">
          {phase === 'LOBBY' && (
            <div className="grid flex-1 content-center justify-items-center gap-4 text-center">
              <p className="text-2xl font-bold sm:text-3xl">{t.host.enter}</p>
              <p className="bg-hero text-hero-ink rounded-2xl px-6 py-4 text-6xl font-bold tracking-wider whitespace-nowrap tabular-nums sm:px-12 sm:py-8 sm:text-9xl">
                {spaced(game.code)}
              </p>
              <p className="text-lg sm:text-2xl">{say(t.host.how)}</p>
              <p role="status" className="mt-4 text-2xl font-bold tabular-nums">
                {say(t.host.joined(game.players))}
              </p>
              <ul className="flex max-w-5xl flex-wrap justify-center gap-2">
                {game.names.map((name, i) => (
                  <li
                    key={`${name}-${String(game.names.length - i)}`}
                    className="bg-soft rounded-full px-4 py-1.5 text-lg font-semibold"
                  >
                    {name}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {phase === 'QUESTION' && question && (
            <Clock key={question.id} game={game} ahead={ahead} big>
              {() => (
                <>
                  <Asked question={question} />
                  <p role="status" className="text-center text-2xl font-bold tabular-nums">
                    {t.host.answered(game.answered, game.players)}
                  </p>
                </>
              )}
            </Clock>
          )}

          {phase === 'RESULT' && (
            <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <div className="grid content-start gap-5">
                {question ? (
                  <Asked question={question} game={game} />
                ) : (
                  <p className="text-lg">{t.gone}</p>
                )}
              </div>
              <Table top={game.top} big />
            </div>
          )}

          {phase === 'FINISHED' && (
            <div className="grid flex-1 content-center gap-8 text-center">
              <p className="text-4xl font-bold sm:text-5xl">{t.podium}</p>
              <Podium top={game.top} big />
            </div>
          )}
        </div>

        {!screen &&
          (phase === 'FINISHED' ? (
            <div>{back}</div>
          ) : (
            <Controls
              game={game}
              act={act}
              back={tone === 'PLAIN' || tone === 'VIVID' ? 'bg-page' : 'bg-show'}
            />
          ))}
      </main>
    </FaceContext>
  );
}

/** La pregunta en grande. Con la partida, ya cerrada: cuál era y cuántos eligieron cada una. */
function Asked({ question, game }: { question: Question; game?: HostedGame }) {
  const tiles = tilesOf(question);
  const right = game && rightOf(game.solution);
  const { statements } = question.prompt as unknown as { statements: Chip[] };
  const tf = questionTexts.tf;
  return (
    <>
      <div
        className={`leading-tight font-bold ${game ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-5xl'}`}
      >
        <Stem prompt={question.prompt} />
        {question.kind === 'tf' && tiles && <Statement prompt={question.prompt} />}
      </div>
      {tiles ? (
        <Tiles tiles={tiles} right={right} counts={game?.counts ?? null} big />
      ) : (
        <ol className="grid gap-3">
          {statements.map((s, i) => (
            <li
              key={s.id}
              className="border-line bg-surface flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border p-4 text-2xl"
            >
              <span className="min-w-0 flex-1 basis-60 break-words">
                {i + 1}. <WithFormulas text={s.text} />
              </span>
              {right && (
                <strong className="text-ok">
                  {right.includes(`${s.id}:1`) ? tf.true : tf.false}
                </strong>
              )}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

function Controls({
  game,
  act,
  back,
}: {
  game: HostedGame;
  /** El fondo de la pantalla: la barra va encima de lo que se desplaza. */
  back: string;
  act: (work: () => Promise<HostedGame>) => Promise<void>;
}) {
  const { phase, position } = game;
  const [ending, setEnding] = useState(false);
  const step = useSubmit(() =>
    act(() => live.move(game.id, phase === 'QUESTION' ? 'close' : 'next', position)),
  );
  const nobody = phase === 'LOBBY' && game.players === 0;
  return (
    <footer
      className={`border-line sticky bottom-0 -mx-4 grid gap-3 border-t px-4 py-3 sm:-mx-8 sm:px-8 ${back}`}
    >
      {step.message && <Notice>{step.message}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          className="min-h-13 px-8 text-lg"
          disabled={step.busy || nobody}
          reason={nobody && t.host.empty}
          onClick={step.run}
        >
          {phase === 'LOBBY'
            ? t.host.begin
            : phase === 'QUESTION'
              ? t.host.close
              : position >= game.total
                ? t.host.last
                : t.host.next}
        </Button>
        <Button look="plain" onClick={() => setEnding(true)}>
          {t.host.end}
        </Button>
        <a
          href={hrefOf(screenOf(game.course_id, game.id))}
          target="_blank"
          rel="noopener"
          className="text-brand-ink ml-auto inline-flex min-h-11 items-center gap-2 font-semibold"
        >
          <MonitorUp aria-hidden="true" className="size-5" />
          {t.host.project}
        </a>
      </div>
      {ending && (
        <Confirm
          title={t.host.endTitle}
          detail={t.host.endDetail}
          action={t.host.end}
          cancel={t.host.keep}
          onConfirm={() => act(() => live.move(game.id, 'finish', position))}
          onClose={() => setEnding(false)}
        />
      )}
    </footer>
  );
}
