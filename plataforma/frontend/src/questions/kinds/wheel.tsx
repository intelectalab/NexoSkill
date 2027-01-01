import { CircleDashed } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Field } from '../../ui/Field';
import { Select } from '../../ui/Select';
import { gameTexts } from '../gameTexts';
import { sampleImage } from '../images';
import { bare, type Media } from '../media/clue';
import { ClueField, mediaErrorOf } from '../media/ClueField';
import { ClueView } from '../media/ClueView';
import { Arena, ArenaButton, Score, timeFrom, TimeLeft, timeOptions, timeValue } from './arena';
import { defineGame, removeAt, replaceAt } from './define';
import { Rows } from './rows';

const t = gameTexts.wheel;

interface Word {
  word: string;
  /** Vacío: empieza por su primera letra. Si no, la letra que contiene. */
  has: string;
  clue: string;
  media?: Media;
}
const blank: Word = { word: '', has: '', clue: '' };

type State = keyof typeof t.states;
interface WheelBoard {
  turn: number;
  letters: { letter: string; state: State }[];
  /** Con tiempo, hasta que toca «Empezar». */
  waits: boolean;
  clue: { letter: string; has: boolean; text: string; media?: Media } | null;
  hits: number;
  misses: number;
  pending: number;
  last: { letter: string; word: string; right: boolean } | null;
  left: number | null;
}

const lettersOf = (word: string) => [
  ...new Set([...bare(word.trim()).toLocaleUpperCase('es')].filter((x) => /\p{L}/u.test(x))),
];
/** De una palabra, por qué letra puede jugarse: así no hay que escribirla. */
const waysOf = (word: string): Record<string, string> => {
  const [first, ...rest] = lettersOf(word);
  return {
    '': first === undefined ? t.first : t.of(first, false),
    ...Object.fromEntries(rest.map((x) => [x, t.of(x, true)])),
  };
};

const looks: Record<State, string> = {
  left: 'bg-label/20 border-transparent',
  now: 'bg-spark text-label-ink border-label scale-125',
  right: 'bg-world-4 border-label',
  wrong: 'bg-world-1 border-label line-through',
};

/** El rosco. Las letras se acomodan solas, sean tres o veintisiete. */
function Wheel({ letters, middle }: { letters: WheelBoard['letters']; middle: React.ReactNode }) {
  const reach = 43;
  const size = Math.min(15, 1.7 * reach * Math.sin(Math.PI / letters.length));
  return (
    <div className="@container relative mx-auto aspect-square w-full max-w-80">
      <ol aria-label={t.board}>
        {letters.map(({ letter, state }, i) => {
          const turn = (2 * Math.PI * i) / letters.length - Math.PI / 2;
          return (
            <li
              key={letter}
              className={`absolute grid -translate-1/2 place-items-center rounded-full border-2 font-bold transition-transform ${looks[state]}`}
              style={{
                left: `${String(50 + reach * Math.cos(turn))}%`,
                top: `${String(50 + reach * Math.sin(turn))}%`,
                width: `${String(size)}%`,
                height: `${String(size)}%`,
                fontSize: `${String(size * 0.5)}cqw`,
              }}
            >
              <span>
                {letter}
                <span className="sr-only">: {t.states[state]}</span>
              </span>
            </li>
          );
        })}
      </ol>
      <div className="absolute inset-[22%] grid place-content-center justify-items-center gap-1 text-center">
        {middle}
      </div>
    </div>
  );
}

export const wordWheel = defineGame<
  { words: Word[]; seconds: number | null },
  { total: number; seconds: number | null },
  { words: { letter: string; word: string; clue: string }[] },
  WheelBoard
>({
  name: 'Ruleta de palabras',
  detail: 'El rosco: una pista por letra para adivinar la palabra, con «Pasapalabra»',
  icon: CircleDashed,
  empty: { words: [blank, blank, blank], seconds: 180 },
  stemHint: 'Por ejemplo: «Completa el rosco de la célula».',
  sample: {
    stem: 'Completa el rosco del agua.',
    hint: '',
    explanation:
      'El agua del mar se evapora, forma nubes y vuelve como lluvia: es el ciclo del agua.',
    content: {
      words: [
        { word: 'condensación', has: '', clue: 'El vapor se enfría y se vuelve gotas' },
        {
          word: 'evaporación',
          has: '',
          clue: '¿Qué le pasa al agua del mar?',
          media: { image: sampleImage('05') },
        },
        { word: 'nube', has: '', clue: 'Flota en el cielo y trae la lluvia' },
        { word: 'montaña', has: 'Ñ', clue: 'Lugar alto donde nacen muchos ríos' },
        { word: 'río', has: '', clue: 'Lleva el agua de la sierra al mar' },
      ],
      seconds: 180,
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <Rows
        label={t.label}
        hint={t.hint}
        error={errors.words}
        count={value.words.length}
        min={3}
        max={27}
        add={t.add}
        onAdd={() => onChange({ ...value, words: [...value.words, blank] })}
        onRemove={(i) => onChange({ ...value, words: removeAt(value.words, i) })}
      >
        {(i) => {
          const row = value.words[i] ?? blank;
          const at = `words.${String(i)}`;
          const set = (next: Word) =>
            onChange({ ...value, words: replaceAt(value.words, i, next) });
          const ways = waysOf(row.word);
          return (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label={t.word(i + 1)}
                  value={row.word}
                  maxLength={30}
                  onChange={(e) => {
                    const word = e.target.value;
                    set({ ...row, word, has: row.has in waysOf(word) ? row.has : '' });
                  }}
                  error={errors[`${at}.word`]}
                />
                <Select
                  label={t.how(i + 1)}
                  options={ways}
                  value={row.has in ways ? row.has : ''}
                  onChange={(e) => set({ ...row, has: e.target.value })}
                  error={errors[`${at}.has`]}
                />
              </div>
              <ClueField
                label={t.clue(i + 1)}
                value={{ text: row.clue, media: row.media }}
                answer={row.word}
                maxLength={200}
                onChange={({ text, media }) =>
                  set({ word: row.word, has: row.has, clue: text, ...(media && { media }) })
                }
                error={errors[`${at}.clue`]}
                mediaError={mediaErrorOf(errors, `${at}.media`)}
              />
            </>
          );
        }}
      </Rows>
      <Select
        label={gameTexts.time}
        options={timeOptions}
        value={timeValue(value.seconds)}
        onChange={(e) => onChange({ ...value, seconds: timeFrom(e.target.value) })}
        error={errors.seconds}
      />
    </>
  ),
  Play: function Play({ prompt, board, onMove, closed }) {
    const [text, setText] = useState('');
    const input = useRef<HTMLInputElement>(null);
    // Al pasar de letra se sigue escribiendo donde estaba
    const turn = useRef(board.turn);
    useEffect(() => {
      if (turn.current === board.turn) return;
      turn.current = board.turn;
      setText('');
      input.current?.focus({ preventScroll: true });
    }, [board.turn]);
    const { clue } = board;
    const send = () => {
      if (text.trim() !== '') onMove({ say: text });
    };
    const name = clue ? t.clueOf(clue.letter) : '';
    return (
      <Arena tone="bg-world-5" label={t.board}>
        {board.left !== null && !closed && (
          <TimeLeft left={board.left} onEnd={() => onMove({ stop: true })} />
        )}
        <div className="grid items-center gap-5 md:grid-cols-2">
          <Wheel
            letters={board.letters}
            middle={
              clue ? (
                <>
                  <span className="text-6xl leading-none font-bold">{clue.letter}</span>
                  <span className="font-semibold">{t.of(clue.letter, clue.has)}</span>
                </>
              ) : closed ? (
                <span className="text-xl font-bold">{t.over}</span>
              ) : null
            }
          />
          <div className="grid gap-4">
            {board.waits && !closed && (
              <>
                <p className="text-lg">{t.rules(prompt.total, prompt.seconds)}</p>
                <ArenaButton className="justify-self-start" onClick={() => onMove({ start: true })}>
                  {gameTexts.start}
                </ArenaButton>
              </>
            )}
            {clue && !closed && (
              <>
                {prompt.seconds === null && board.hits + board.misses === 0 && <p>{t.help}</p>}
                <div
                  key={clue.letter}
                  aria-live="polite"
                  className="bg-label text-label-ink rounded-2xl p-4 text-lg font-semibold"
                >
                  <span className="sr-only">{t.of(clue.letter, clue.has)}. </span>
                  <ClueView clue={clue} label={name} />
                </div>
                <label className="grid gap-1 font-semibold">
                  {t.answer}
                  <input
                    ref={input}
                    value={text}
                    maxLength={40}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter') return;
                      e.preventDefault();
                      send();
                    }}
                    className="bg-label text-label-ink min-h-12 w-full rounded-xl px-4 text-xl font-bold"
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <ArenaButton onClick={send} disabled={text.trim() === ''}>
                    {t.send}
                  </ArenaButton>
                  <ArenaButton quiet onClick={() => onMove({ pass: true })}>
                    {t.pass}
                  </ArenaButton>
                  <ArenaButton
                    quiet
                    aria-label={t.enye}
                    onClick={() => {
                      setText((x) => `${x}ñ`);
                      input.current?.focus();
                    }}
                  >
                    ñ
                  </ArenaButton>
                </div>
              </>
            )}
            <p role="status" className="text-lg font-bold empty:hidden">
              {board.last &&
                (board.last.right
                  ? t.right(board.last.word)
                  : t.wrong(board.last.letter, board.last.word))}
            </p>
          </div>
        </div>
        <Score
          of={[
            [t.hits, board.hits],
            [t.misses, board.misses],
            [t.pending, board.pending],
          ]}
        />
        {!closed && !board.waits && (
          <button
            type="button"
            onClick={() => onMove({ stop: true })}
            className="min-h-11 justify-self-start font-semibold underline"
          >
            {gameTexts.stop}
          </button>
        )}
      </Arena>
    );
  },
  Solution: ({ solution }) => (
    <ul className="grid gap-1">
      {solution.words.map((w) => (
        <li key={w.letter}>
          <strong>
            {w.letter}: {w.word}
          </strong>
          {w.clue !== '' && ` · ${w.clue}`}
        </li>
      ))}
    </ul>
  ),
});
