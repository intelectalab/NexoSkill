import { CircleCheck, CircleDashed, CircleX, Lightbulb, Send } from 'lucide-react';
import { type ReactNode, useContext, useEffect, useRef, useState } from 'react';

import { asApiError } from '../http';
import { SayButton } from '../kids/parts';
import { say } from '../kids/say';
import { texts as kidsTexts } from '../kids/texts';
import { ChildContext } from '../theme/child';
import { Button } from '../ui/Button';
import { Dock, DockContext } from '../ui/Dock';
import { Notice } from '../ui/Notice';
import { Tick } from '../ui/Pen';
import { plain } from '../ui/plain';
import { RichText } from '../ui/RichText';
import type { Board, Played, Prompt, Result, Review } from './api';
import { ReviewNote } from '../grades/ReviewNote';
import { kinds } from './kinds';
import type { AnyKind } from './kinds/define';
import { Owed } from './media/ClueView';
import { useFace } from './presentation';
import { SaidText } from './media/SaidText';
import { ring } from './sounding';
import { StageContext } from './stage';
import { Stem } from './Stem';
import { texts } from './texts';
import { Verdict } from './Verdict';

const t = texts.player;

const looks = {
  CORRECT: { icon: CircleCheck, box: 'bg-ok-soft', ink: 'text-ok' },
  PARTIAL: { icon: CircleDashed, box: 'bg-warn-soft', ink: 'text-warn' },
  WRONG: { icon: CircleX, box: 'bg-bad-soft', ink: 'text-bad' },
  SENT: { icon: Send, box: 'bg-soft', ink: 'text-brand-ink' },
};

const percent = (fraction: number) => Math.round(fraction * 100);

/**
 * Una pregunta con su botón Comprobar. No sabe si acertó hasta que lo dice el servidor.
 * La usan el alumno y la vista previa del docente.
 */
export function Player({
  kind,
  prompt,
  response,
  result: initial,
  board: firstBoard,
  onCheck,
  onMove,
  review = null,
  still = false,
  said,
  children,
}: {
  review?: Review | null | undefined;
  kind: string;
  prompt: Prompt;
  response: unknown;
  result: Result | null;
  /** Solo en los juegos. */
  board?: Board | undefined;
  onCheck: (response: unknown) => Promise<Result>;
  onMove?: (turn: number, move: object) => Promise<Played>;
  /** Solo se mira: sin botón. */
  still?: boolean;
  /** Algo más que decir cuando la pregunta ya se cerró. */
  said?: ReactNode;
  /** Qué sigue, cuando la pregunta ya se cerró. */
  children?: ReactNode;
}) {
  const view = kinds[kind] as AnyKind;
  const [value, setValue] = useState<unknown>(response ?? view.start?.(prompt) ?? null);
  const [result, setResult] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Al comprobar, el foco va al resultado: se lee en voz alta, queda a la vista y Tab sigue desde ahí
  const panel = useRef<HTMLDivElement>(null);
  const [checks, setChecks] = useState(0);
  useEffect(() => {
    if (checks > 0) panel.current?.focus();
  }, [checks]);
  const child = useContext(ChildContext);
  const { kept, big: intense } = useFace();
  const read = plain(prompt.case ? `${prompt.case}\n\n${prompt.stem}` : prompt.stem);
  const closed = result !== null && result.state !== 'RETRY';
  // A un niño la pregunta se le lee al llegar, y después cómo le fue
  const spoken = useRef(-1);
  useEffect(() => {
    if (!child || spoken.current === checks) return;
    spoken.current = checks;
    if (result === null) say(read);
    else if (checks > 0) say(spokenResult(result));
  }, [child, checks, result, read]);
  const discarded = result?.state === 'RETRY' ? result.discarded : [];

  const stage = useContext(StageContext);
  const [board, setBoard] = useState(firstBoard);
  const moving = useRef(false);
  const move = async (next: object) => {
    if (moving.current || closed || board === undefined || onMove === undefined) return;
    moving.current = true;
    try {
      const played = await onMove(board.turn, next);
      setBoard(played.board);
      setError(null);
      if (played.result !== null) {
        setResult(played.result);
        setChecks((n) => n + 1);
      }
    } catch (e) {
      const problem = asApiError(e);
      setError(problem.fields.response ?? problem.message);
    }
    moving.current = false;
  };

  const check = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await onCheck(view.prepare ? await view.prepare(value, stage) : value);
      setResult(next);
      setChecks((n) => n + 1);
      if (view.sounds)
        ring(next.state === 'CORRECT' ? 'won' : 'almost', (prompt as { silent?: true }).silent);
      // La opción descartada ya no se puede volver a enviar
      if (next.state === 'RETRY' && next.discarded.length > 0) setValue(null);
    } catch (e) {
      const problem = asApiError(e);
      setError(problem.fields.response ?? problem.message);
    }
    setBusy(false);
  };

  return (
    <form
      className="grid gap-6"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && !closed && value !== null && view.ready(prompt, value)) void check();
      }}
    >
      <div
        className={
          child
            ? 'flex items-center gap-3 text-xl leading-snug font-bold sm:text-2xl'
            : kept
              ? 'text-lg'
              : `leading-snug [&_strong]:underline [&_strong]:underline-offset-4 ${intense ? 'text-2xl font-bold sm:text-4xl' : 'text-xl font-semibold'}`
        }
      >
        {child && <SayButton text={read} />}
        <Stem prompt={prompt} />
      </div>
      {view.Play && board !== undefined && (
        <view.Play
          prompt={prompt}
          board={board}
          onMove={(next) => void move(next)}
          closed={closed}
        />
      )}
      <view.Answer
        prompt={prompt}
        value={discarded.length > 0 && value === null ? null : value}
        onChange={(next) => {
          setValue(next);
          setError(null);
        }}
        disabled={closed || busy}
        discarded={discarded}
        notes={result === null || result.state === 'RETRY' ? undefined : result.notes}
      />

      <div ref={panel} tabIndex={-1} className="grid scroll-mb-28 gap-4 outline-none empty:hidden">
        {result?.state === 'RETRY' && <Retry result={result} />}
        {result !== null && result.state !== 'RETRY' && (
          <Closed view={view} prompt={prompt} result={result} reviewed={review !== null} />
        )}
      </div>
      {review && <ReviewNote review={review} />}
      {intense && closed && checks > 0 && <Verdict key={checks} state={result.state} />}
      {closed && said}
      {error && <Notice>{error}</Notice>}

      {closed ? (
        children && <Dock>{children}</Dock>
      ) : view.Play || still ? null : (
        <Dock>
          <Button
            type="submit"
            className="justify-self-start"
            disabled={busy || value === null || !view.ready(prompt, value)}
          >
            {busy
              ? t.checking
              : view.byTeacher
                ? t.send
                : result?.state === 'RETRY'
                  ? t.again
                  : t.check}
          </Button>
        </Dock>
      )}
    </form>
  );
}

/** Lo mismo que se ve al comprobar, dicho. */
const spokenResult = (result: Result) =>
  [
    kidsTexts.answers[result.state],
    ...result.feedback.map(plain),
    ...(result.state === 'RETRY' ? [] : Object.values(result.notes ?? {}).map(plain)),
    plain(result.state === 'RETRY' ? (result.hint ?? '') : result.explanation),
  ].join(' ');

function Feedback({ items }: { items: string[] }) {
  return items.map((text) => <SaidText key={text} text={text} />);
}

/** No era, y puede volver a probar. */
export function Retry({ result }: { result: Extract<Result, { state: 'RETRY' }> }) {
  return (
    <div
      className={`bg-warn-soft grid gap-2 p-5 ${useContext(DockContext) ? '-mx-5 sm:-mx-8 sm:px-8' : 'rounded-2xl'}`}
    >
      <p className="text-warn font-bold">
        {useContext(ChildContext)
          ? kidsTexts.answers.RETRY
          : result.fraction > 0
            ? t.almost(percent(result.fraction))
            : t.retry}
      </p>
      <Feedback items={result.feedback} />
      {result.hint && (
        <div className="flex items-start gap-2">
          <Lightbulb aria-hidden="true" className="text-warn mt-1 size-5 shrink-0" />
          <div>
            <p className="font-semibold">{t.hint}</p>
            <RichText text={result.hint} />
          </div>
        </div>
      )}
    </div>
  );
}

/** Cómo le fue y cuál era la respuesta. */
export function Closed({
  view,
  prompt,
  result,
  reviewed = false,
}: {
  /** Ya la calificó el docente. */
  reviewed?: boolean;
  view: AnyKind;
  prompt: Prompt;
  result: Exclude<Result, { state: 'RETRY' }>;
}) {
  const child = useContext(ChildContext);
  // Para un niño, una respuesta que no era no es un error: va como «casi»
  const {
    icon: Icon,
    box,
    ink,
  } = looks[child && result.state === 'WRONG' ? 'PARTIAL' : result.state];
  const sent = result.state === 'SENT';
  // El lapicero marca lo que ya se corrigió; a un niño no se le tacha nada
  const marked = !child && !sent;
  const hasModel =
    view.Solution !== undefined && (!sent || Boolean((result.solution as { text?: string }).text));
  return (
    <div
      className={`grid gap-3 ${marked ? 'border-line border-t pt-4' : `rounded-2xl p-5 ${box}`}`}
    >
      <p
        className={`flex items-center gap-3 text-xl ${marked ? 'font-pen text-pen leading-loose' : `font-bold ${ink}`}`}
      >
        {!marked ? (
          <Icon aria-hidden="true" className="size-7 shrink-0" />
        ) : (
          result.state !== 'PARTIAL' && <Tick wrong={result.state === 'WRONG'} />
        )}
        {(child ? kidsTexts.answers : t.states)[result.state]}
        {!child && result.state === 'PARTIAL' && ` · ${t.partial(percent(result.fraction ?? 0))}`}
      </p>
      {sent && !reviewed && !child && <p>{t.sent}</p>}
      <Feedback items={result.feedback} />
      {result.state !== 'CORRECT' && hasModel && view.Solution && (
        <div>
          <p className="font-semibold">{sent ? t.model : t.solution}</p>
          <view.Solution prompt={prompt} solution={result.solution} />
        </div>
      )}
      {view.Extra && <view.Extra solution={result.solution} />}
      {result.explanation !== '' && (
        <div>
          {!child && <p className="font-semibold">{t.explanation}</p>}
          <RichText text={result.explanation} />
        </div>
      )}
      {result.owed && <Owed images={result.owed.map((o) => o.image)} />}
    </div>
  );
}
