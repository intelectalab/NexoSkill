import { Brain, Layers, Timer, Volume2 } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { Button } from '../../ui/Button';
import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { Select } from '../../ui/Select';
import type { Image } from '../images';
import { type Media, isEmpty } from '../media/clue';
import { MediaField, mediaErrorOf } from '../media/ClueField';
import { ClipButtons, Owed } from '../media/ClueView';
import { clueTexts } from '../media/clueTexts';
import { Picture } from '../Picture';
import { texts } from '../texts';
import { defineGame, numberOrEmpty, removeAt, replaceAt } from './define';
import { type Face, faceLabel, FaceEditor, FaceText, FaceView } from './faces';
import { Rows } from './rows';

const m = texts.memory;
const c = texts.cards;
const a = texts.attack;

interface Sides {
  a: string;
  b: string;
  /** Solo si alguno de los dos lados lleva una. */
  pictures?: { a?: { image: Image }; b?: { image: Image } };
  /** Lo que suena o se mueve, por lado. */
  media?: { a?: Media; b?: Media };
}
const noSides: Sides = { a: '', b: '' };

/** Cambia un lado y, si no queda ninguna imagen, no deja su sitio vacío. */
function withFace(row: Sides, side: 'a' | 'b', face: Face): Sides {
  const other = side === 'a' ? 'b' : 'a';
  const kept = row.pictures?.[other];
  const pictures = {
    ...(kept && { [other]: kept }),
    ...(face.image && { [side]: { image: face.image } }),
  };
  return {
    a: row.a,
    b: row.b,
    [side]: face.text,
    ...(Object.keys(pictures).length > 0 ? { pictures } : {}),
    ...(row.media && { media: row.media }),
  };
}
function withClip(row: Sides, side: 'a' | 'b', next: Media | undefined): Sides {
  const { media, ...rest } = row;
  const kept = Object.fromEntries(
    Object.entries({ ...media, [side]: next }).filter(([, m]) => !isEmpty(m)),
  );
  return Object.keys(kept).length > 0 ? { ...rest, media: kept } : rest;
}
const faceOf = (row: Sides, side: 'a' | 'b'): Face => ({
  text: row[side],
  image: row.pictures?.[side]?.image,
});

/** Parejas o tarjetas: dos lados por fila, cada uno con texto, imagen o las dos cosas. */
function SidesForm({
  field,
  names,
  value,
  onChange,
  errors,
  labels,
  max,
  maxLength,
}: {
  field: string;
  /** Cómo se llama cada lado en los errores. */
  names: [string, string];
  value: Sides[];
  onChange: (next: Sides[]) => void;
  errors: Record<string, string>;
  labels: { label: string; a: (n: number) => string; b: (n: number) => string; add: string };
  max: number;
  maxLength: number;
}) {
  return (
    <Rows
      label={labels.label}
      error={errors[field]}
      count={value.length}
      min={3}
      max={max}
      add={labels.add}
      onAdd={() => onChange([...value, noSides])}
      onRemove={(i) => onChange(removeAt(value, i))}
    >
      {(i) => {
        const row = value[i] ?? noSides;
        return (
          <div className="grid gap-3 sm:grid-cols-2">
            {(['a', 'b'] as const).map((side, s) => {
              const at = `${field}.${String(i)}`;
              const name = names[s] ?? side;
              return (
                <div key={side} className="grid content-start gap-1">
                  <FaceEditor
                    label={labels[side](i + 1)}
                    value={faceOf(row, side)}
                    maxLength={maxLength}
                    onChange={(face) => onChange(replaceAt(value, i, withFace(row, side, face)))}
                    error={errors[`${at}.${name}`] ?? errors[`${at}.pictures.${name}.image`]}
                  />
                  <MediaField
                    label={labels[side](i + 1)}
                    image={false}
                    value={row.media?.[side]}
                    onChange={(next) => onChange(replaceAt(value, i, withClip(row, side, next)))}
                    error={mediaErrorOf(errors, `${at}.media.${name}`)}
                  />
                </div>
              );
            })}
          </div>
        );
      }}
    </Rows>
  );
}

function PairList({ rows }: { rows: Sides[] }) {
  return (
    <ul className="grid gap-1">
      {rows.map((row, i) => (
        <li key={i} className="flex flex-wrap items-center gap-x-2">
          <FaceText face={faceOf(row, 'a')} />
          <ClipButtons media={row.media?.a} label={row.a || clueTexts.soundOf(2 * i + 1)} />
          <span>→</span>
          <strong>
            <FaceText face={faceOf(row, 'b')} />
          </strong>
          <ClipButtons media={row.media?.b} label={row.b || clueTexts.soundOf(2 * i + 2)} />
        </li>
      ))}
    </ul>
  );
}

const Stop = ({ onStop, children }: { onStop: () => void; children: ReactNode }) => (
  <button
    type="button"
    onClick={onStop}
    className="text-muted min-h-11 justify-self-start font-semibold underline"
  >
    {children}
  </button>
);

export const memoryPairs = defineGame<
  { pairs: Sides[] },
  { total: number; pictures?: true },
  { pairs: Sides[] },
  {
    tries: number;
    found: number;
    /** Tapada, solo llega que está tapada. */
    cards: { found: boolean; text: string | null; image?: Image; media?: Media }[];
  }
>({
  name: 'Memoria',
  detail: 'Voltear cartas y juntar parejas',
  icon: Brain,
  empty: { pairs: [noSides, noSides, noSides, noSides] },
  stemHint: 'Por ejemplo: «Junta cada palabra con su significado».',
  sample: {
    stem: 'Junta cada animal con su cría.',
    hint: '',
    explanation: 'Muchas crías tienen un nombre propio: el cordero, el potro, el ternero.',
    content: {
      pairs: [
        { a: 'Vaca', b: 'Ternero' },
        { a: 'Oveja', b: 'Cordero' },
        { a: 'Caballo', b: 'Potro' },
        { a: 'Gallina', b: 'Pollito' },
      ],
    },
  },
  Form: ({ value, onChange, errors }) => (
    <SidesForm
      field="pairs"
      names={['a', 'b']}
      value={value.pairs}
      onChange={(pairs) => onChange({ pairs })}
      errors={errors}
      labels={m}
      max={8}
      maxLength={80}
    />
  ),
  Play: ({ prompt, board, onMove, closed }) => (
    <div className="grid gap-4">
      {!closed && <p className="text-muted">{m.help}</p>}
      <ul
        className={
          prompt.pictures
            ? `grid w-full max-w-lg gap-2 sm:grid-cols-4 sm:gap-3 ${board.cards.length > 12 ? 'grid-cols-4' : 'grid-cols-3'}`
            : 'grid auto-rows-fr grid-cols-2 gap-2 min-[340px]:grid-cols-3 sm:grid-cols-4 sm:gap-3'
        }
      >
        {board.cards.map((card, i) => (
          // Con imágenes, la carta mide lo mismo tapada que abierta, lleve lo que lleve
          <li key={i} className={prompt.pictures ? 'relative aspect-[4/5]' : ''}>
            <button
              type="button"
              // Sin «disabled»: quien usa teclado perdería el lugar al voltearla
              aria-disabled={closed || card.text !== null}
              aria-label={`${m.card(i + 1, card.text === null ? null : faceLabel(card.text, card.image) || clueTexts.soundOf(i + 1))}${card.found ? `, ${m.found}` : ''}`}
              onClick={() => {
                if (!closed && card.text === null) onMove({ card: i });
              }}
              className={`grid w-full place-items-center rounded-2xl border-2 text-center font-semibold break-words hyphens-auto ${
                prompt.pictures
                  ? 'absolute inset-0 overflow-hidden p-1'
                  : 'h-full min-h-24 p-2 text-[0.9375rem] sm:min-h-28 sm:text-base'
              } ${
                card.found
                  ? 'border-ok bg-ok-soft text-ok'
                  : card.text === null
                    ? 'bg-brand text-on-brand border-transparent hover:brightness-110'
                    : 'border-brand-ink bg-surface'
              }`}
            >
              {card.text === null ? (
                <span className="text-3xl">?</span>
              ) : prompt.pictures ? (
                <FaceView text={card.text} image={card.image} />
              ) : (
                card.text || <Volume2 aria-hidden="true" className="size-9" />
              )}
            </button>
          </li>
        ))}
      </ul>
      <p role="status" className="font-semibold">
        {m.progress(board.found, prompt.total, board.tries)}
      </p>
      {/* Lo que suena va aparte: la carta ya es un botón */}
      {board.cards.some((card) => card.media) && (
        <div className="bg-soft grid gap-2 rounded-xl p-3">
          <p className="font-semibold">{clueTexts.onOpenCards}</p>
          <ul className="flex flex-wrap gap-3">
            {board.cards.map(
              (card, i) =>
                card.media && (
                  <li key={i} className="flex items-center gap-2">
                    <span className="text-muted">{m.place(i + 1)}</span>
                    <ClipButtons media={card.media} label={m.place(i + 1)} />
                  </li>
                ),
            )}
          </ul>
        </div>
      )}
      <Owed images={board.cards.flatMap((card) => card.image ?? [])} />
      {!closed && <Stop onStop={() => onMove({ stop: true })}>{m.stop}</Stop>}
    </div>
  ),
  Solution: ({ solution }) => <PairList rows={solution.pairs} />,
});

interface Card {
  front: string;
  back: string;
  pictures?: { front?: { image: Image }; back?: { image: Image } };
  media?: { front?: Media; back?: Media };
}
const noCard: Card = { front: '', back: '' };
const asSides = ({ front, back, pictures: p, media: x }: Card): Sides => ({
  a: front,
  b: back,
  ...(p && {
    pictures: { ...(p.front && { a: p.front }), ...(p.back && { b: p.back }) },
  }),
  ...(x && { media: { ...(x.front && { a: x.front }), ...(x.back && { b: x.back }) } }),
});
const asCard = ({ a: front, b: back, pictures: p, media: x }: Sides): Card => ({
  front,
  back,
  ...(p && { pictures: { ...(p.a && { front: p.a }), ...(p.b && { back: p.b }) } }),
  ...(x && { media: { ...(x.a && { front: x.a }), ...(x.b && { back: x.b }) } }),
});

/** La imagen de un lado: entera, y baja para que las dos quepan en un teléfono. */
const CardSide = ({ image }: { image: Image | undefined }) =>
  image ? (
    <div className="grid w-full max-w-72 justify-items-center [&>figure]:justify-items-center">
      <Picture key={image.id} image={image} tall="11rem" />
    </div>
  ) : null;

export const recallCards = defineGame<
  { cards: Card[] },
  { total: number; pictures?: true },
  { cards: Card[] },
  {
    turn: number;
    known: number;
    front: string | null;
    back: string | null;
    pictures?: Card['pictures'];
    media?: Card['media'];
  }
>({
  name: 'Tarjetas',
  detail: 'Recordar, voltear y repasar lo que falta',
  icon: Layers,
  empty: { cards: [noCard, noCard, noCard] },
  stemHint: 'Por ejemplo: «Repasa el vocabulario de la unidad».',
  sample: {
    stem: 'Repasa los símbolos químicos.',
    hint: '',
    explanation: 'Algunos símbolos vienen del latín: Na de «natrium», Fe de «ferrum».',
    content: {
      cards: [
        { front: 'Na', back: 'Sodio' },
        { front: 'Fe', back: 'Hierro' },
        { front: 'K', back: 'Potasio' },
        { front: 'Au', back: 'Oro' },
      ],
    },
  },
  Form: ({ value, onChange, errors }) => (
    <SidesForm
      field="cards"
      names={['front', 'back']}
      value={value.cards.map(asSides)}
      onChange={(rows) => onChange({ cards: rows.map(asCard) })}
      errors={errors}
      labels={{ ...c, a: c.front, b: c.back }}
      max={20}
      maxLength={300}
    />
  ),
  Play: function Play({ prompt, board, onMove, closed }) {
    // El botón que se tocó desaparece: el foco pasa a la tarjeta, que además se lee en voz alta
    const card = useRef<HTMLDivElement>(null);
    const turn = useRef(board.turn);
    useEffect(() => {
      if (turn.current !== board.turn) card.current?.focus();
      turn.current = board.turn;
    }, [board.turn]);
    return (
      <div className="grid gap-4">
        {!closed && board.front !== null && (
          <>
            <p className="text-muted">{c.help}</p>
            <div
              ref={card}
              tabIndex={-1}
              className={`border-brand-ink bg-soft grid justify-items-center gap-4 rounded-3xl border-2 text-center break-words ${
                prompt.pictures
                  ? 'min-h-72 content-center p-4'
                  : 'min-h-48 place-content-center p-6'
              }`}
            >
              <CardSide image={board.pictures?.front?.image} />
              {board.front !== '' && <p className="text-3xl font-bold">{board.front}</p>}
              <ClipButtons
                key={`f${String(board.turn)}`}
                media={board.media?.front}
                label={c.sideFront}
              />
              {board.back !== null && (
                <div className="border-line grid w-full justify-items-center gap-4 border-t-2 pt-4">
                  <CardSide image={board.pictures?.back?.image} />
                  {board.back !== '' && <p className="text-2xl">{board.back}</p>}
                  <ClipButtons media={board.media?.back} label={c.sideBack} />
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-3">
              {board.back === null ? (
                <Button onClick={() => onMove({ flip: true })}>{c.flip}</Button>
              ) : (
                <>
                  <Button onClick={() => onMove({ known: true })}>{c.known}</Button>
                  <Button look="plain" onClick={() => onMove({ known: false })}>
                    {c.unknown}
                  </Button>
                </>
              )}
            </div>
          </>
        )}
        <p role="status" className="font-semibold">
          {c.progress(board.known, prompt.total)}
        </p>
        {!closed && <Stop onStop={() => onMove({ stop: true })}>{c.stop}</Stop>}
      </div>
    );
  },
  Solution: ({ solution }) => <PairList rows={solution.cards.map(asSides)} />,
});

type Operation = keyof typeof a.names;

interface AttackBoard {
  turn: number;
  hits: number;
  misses: number;
  operation: string | null;
  left: number | null;
  last: { text: string; answer: number; right: boolean } | null;
}

/** Lo que falta, contado aquí para mostrarlo. El tiempo que vale es el del servidor. */
function Clock({ left, total, onEnd }: { left: number; total: number; onEnd: () => void }) {
  const [end] = useState(() => Date.now() + left);
  const [now, setNow] = useState(left);
  const finish = useRef(onEnd);
  useEffect(() => {
    finish.current = onEnd;
  });
  useEffect(() => {
    const timer = setInterval(() => {
      const rest = Math.max(0, end - Date.now());
      setNow(rest);
      if (rest === 0) finish.current();
    }, 250);
    return () => clearInterval(timer);
  }, [end]);
  const seconds = Math.ceil(now / 1000);
  return (
    <div className="grid gap-1">
      <p className={`text-xl font-bold tabular-nums ${seconds <= 10 ? 'text-bad' : ''}`}>
        {a.left(seconds)}
      </p>
      <div aria-hidden="true" className="bg-soft h-3 overflow-hidden rounded-full">
        <div
          className={`h-full rounded-full ${seconds <= 10 ? 'bg-bad' : 'bg-brand'}`}
          style={{ width: `${String((100 * now) / (1000 * total))}%` }}
        />
      </div>
    </div>
  );
}

export const timeAttack = defineGame<
  {
    operations: Operation[];
    level: number;
    seconds: number | '';
    goal: number | '';
  },
  { seconds: number; goal: number },
  object,
  AttackBoard
>({
  name: 'Contrarreloj',
  detail: 'Cálculo rápido que se adapta al alumno',
  icon: Timer,
  empty: { operations: ['add', 'subtract'], level: 1, seconds: 60, goal: 10 },
  stemHint: 'Por ejemplo: «Resuelve todas las que puedas».',
  sample: {
    stem: 'Resuelve todas las que puedas antes de que se acabe el tiempo.',
    hint: '',
    explanation: 'Practicar un minuto al día ayuda a calcular más rápido.',
    content: { operations: ['add', 'multiply'], level: 1, seconds: 60, goal: 8 },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <fieldset className="grid gap-1">
        <legend className="mb-1 font-semibold">{a.operations}</legend>
        {errors.operations && (
          <p className="text-bad font-semibold" aria-invalid="true">
            {errors.operations}
          </p>
        )}
        <div className="grid gap-x-6 sm:grid-cols-2">
          {(Object.keys(a.names) as Operation[]).map((name) => (
            <Check
              key={name}
              checked={value.operations.includes(name)}
              onChange={(e) =>
                onChange({
                  ...value,
                  operations: e.target.checked
                    ? [...value.operations, name]
                    : value.operations.filter((x) => x !== name),
                })
              }
            >
              {a.names[name]}
            </Check>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3">
        <Select
          label={a.level}
          options={Object.fromEntries(Object.entries(a.levels))}
          value={String(value.level)}
          onChange={(e) => onChange({ ...value, level: Number(e.target.value) })}
          error={errors.level}
        />
        <Field
          label={a.seconds}
          type="number"
          min={20}
          max={300}
          value={value.seconds}
          onChange={(e) => onChange({ ...value, seconds: numberOrEmpty(e.target.value) })}
          error={errors.seconds}
        />
        <Field
          label={a.goal}
          type="number"
          min={3}
          max={60}
          value={value.goal}
          onChange={(e) => onChange({ ...value, goal: numberOrEmpty(e.target.value) })}
          error={errors.goal}
        />
      </div>
      <p className="text-muted">{a.adapts}</p>
    </>
  ),
  Play: function Play({ prompt, board, onMove, closed }) {
    const [text, setText] = useState('');
    const number = /^\d{1,6}$/.test(text.trim()) ? Number(text) : null;
    const send = () => {
      if (number === null) return;
      onMove({ value: number });
      setText('');
    };
    if (closed) return <p className="text-2xl font-bold">{a.hits(board.hits, prompt.goal)}</p>;
    if (board.operation === null || board.left === null)
      return (
        <div className="grid gap-4">
          <p className="text-lg">{a.rules(prompt.goal, prompt.seconds)}</p>
          <Button
            className="justify-self-start"
            onClick={(e) => {
              // El campo aparece en el mismo lugar: que no se quede con el foco este botón
              e.currentTarget.blur();
              onMove({ start: true });
            }}
          >
            {a.start}
          </Button>
        </div>
      );
    return (
      <div className="grid gap-5">
        <Clock left={board.left} total={prompt.seconds} onEnd={() => onMove({ stop: true })} />
        <p aria-hidden="true" className="text-5xl font-bold tabular-nums">
          {board.operation}
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <Field
            label={a.answer(board.operation)}
            value={text}
            autoFocus
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              send();
            }}
            className="max-w-40 text-2xl font-bold tabular-nums"
          />
          <Button onClick={send} disabled={number === null}>
            {a.send}
          </Button>
        </div>
        <div role="status" className="grid gap-1">
          <p className="font-semibold">{a.hits(board.hits, prompt.goal)}</p>
          {board.last && (
            <p className={board.last.right ? 'text-ok' : 'text-bad'}>
              {(board.last.right ? a.right : a.wrong)(board.last.text, board.last.answer)}
            </p>
          )}
        </div>
        <Stop onStop={() => onMove({ stop: true })}>{a.stop}</Stop>
      </div>
    );
  },
});
