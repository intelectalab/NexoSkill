import { Grid3x3 } from 'lucide-react';
import { type KeyboardEvent, useRef, useState } from 'react';

import { Field } from '../../ui/Field';
import { type Media, nameOf } from '../media/clue';
import { ClueField, mediaErrorOf } from '../media/ClueField';
import { ClueView } from '../media/ClueView';
import { texts } from '../texts';
import { define, removeAt, replaceAt } from './define';
import { Rows } from './rows';

const t = texts.crossword;

interface Word {
  answer: string;
  clue: string;
  media?: Media;
}
interface Entry {
  id: string;
  number: number;
  row: number;
  col: number;
  down: boolean;
  length: number;
  text: string;
  media?: Media;
}
interface Prompt {
  rows: number;
  cols: number;
  entries: Entry[];
}
const blank: Word = { answer: '', clue: '' };

/** Las casillas de una palabra, como «fila,columna». */
const cellsOf = (e: Entry) =>
  Array.from({ length: e.length }, (_, i) =>
    e.down ? `${String(e.row + i)},${String(e.col)}` : `${String(e.row)},${String(e.col + i)}`,
  );
const MOVES: Record<string, [number, number]> = {
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
};

function Board({
  prompt,
  cells,
  onChange,
  disabled,
}: {
  prompt: Prompt;
  cells: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  disabled: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const first = prompt.entries[0];
  const [entry, setEntry] = useState(first);
  const [cell, setCell] = useState(first ? (cellsOf(first)[0] ?? '') : '');
  const active = entry ? cellsOf(entry) : [];
  const through = (key: string) => prompt.entries.filter((e) => cellsOf(e).includes(key));

  const focus = (key: string | undefined) => {
    if (key === undefined) return;
    setCell(key);
    box.current?.querySelector<HTMLInputElement>(`[data-cell="${key}"]`)?.focus();
  };
  const choose = (next: Entry) => {
    setEntry(next);
    focus(cellsOf(next)[0]);
  };
  const type = (key: string, text: string) => {
    // En un teléfono no llega la tecla, solo el texto: la letra que había más la nueva, o la palabra entera
    const before = cells[key] ?? '';
    const typed = [...text.toLocaleUpperCase('es')].filter((x) => /\p{L}/u.test(x));
    if (typed.length === 2 && typed[0] === before) typed.shift();
    if (typed.length === 0) {
      if (text === '') onChange({ ...cells, [key]: '' });
      return;
    }
    const at = active.indexOf(key);
    const into = active.slice(at, at + typed.length);
    onChange({ ...cells, ...Object.fromEntries(into.map((cell, i) => [cell, typed[i] ?? ''])) });
    focus(active[Math.min(at + typed.length, active.length - 1)]);
  };
  const onKeyDown = (key: string) => (e: KeyboardEvent) => {
    const move = MOVES[e.key];
    if (move) {
      e.preventDefault();
      const [row = 0, col = 0] = key.split(',').map(Number);
      const next = `${String(row + move[0])},${String(col + move[1])}`;
      const options = through(next);
      if (options.length === 0) return;
      // La palabra que va en esa dirección, si la hay
      setEntry(options.find((o) => o.down === (move[0] !== 0)) ?? options[0]);
      focus(next);
    } else if (e.key === 'Backspace' && !cells[key]) {
      e.preventDefault();
      const previous = active[active.indexOf(key) - 1];
      if (previous !== undefined) onChange({ ...cells, [previous]: '' });
      focus(previous);
    }
  };

  const said = (e: Entry) => nameOf(e, e.number - 1);

  const clues = (down: boolean, title: string) => {
    const list = prompt.entries.filter((e) => e.down === down);
    if (list.length === 0) return null;
    return (
      <div>
        <p className="mb-1 font-semibold">{title}</p>
        <ul className="grid gap-1">
          {list.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                disabled={disabled}
                aria-pressed={entry?.id === e.id}
                onClick={() => choose(e)}
                className="aria-pressed:bg-soft enabled:hover:bg-soft min-h-11 w-full rounded-lg px-3 py-1.5 text-left"
              >
                <strong className="tabular-nums">{e.number}.</strong> {e.text || said(e)}{' '}
                <span className="text-muted">({t.letters(e.length)})</span>
              </button>
              {/* Debajo del botón que la elige: verla o oírla no cambia de palabra */}
              {e.media && (
                <div className="px-3 pb-2">
                  <ClueView clue={{ text: '', media: e.media }} label={said(e)} />
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    );
  };

  return (
    <div className="grid gap-5">
      {!disabled && <p className="text-muted">{t.help}</p>}
      <div
        ref={box}
        className="grid justify-start gap-0.5"
        style={{ gridTemplateColumns: `repeat(${String(prompt.cols)}, minmax(0, 2.75rem))` }}
      >
        {Array.from({ length: prompt.rows * prompt.cols }, (_, i) => {
          const key = `${String(Math.floor(i / prompt.cols))},${String(i % prompt.cols)}`;
          const here = through(key);
          if (here.length === 0) return <span key={key} />;
          const own = here.find((e) => e.id === entry?.id) ?? here[0];
          const starts = here.find((e) => cellsOf(e)[0] === key);
          return (
            <span key={key} className="relative block aspect-square">
              {starts && (
                <span
                  aria-hidden="true"
                  className="text-muted pointer-events-none absolute top-0 left-0.5 text-[10px] leading-tight font-semibold sm:text-xs"
                >
                  {starts.number}
                </span>
              )}
              <input
                data-cell={key}
                tabIndex={key === cell ? 0 : -1}
                disabled={disabled}
                inputMode="text"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                aria-label={
                  own &&
                  `${String(own.number)} ${t.direction(own.down)}: ${said(own)}, ${t.cell(cellsOf(own).indexOf(key) + 1, own.length)}`
                }
                value={cells[key] ?? ''}
                onChange={(e) => type(key, e.target.value)}
                onKeyDown={onKeyDown(key)}
                onFocus={(e) => {
                  e.target.select();
                  setCell(key);
                  // Con la función: al elegir una pista, la palabra ya cambió pero aquí se ve la de antes
                  setEntry((now) => (now && cellsOf(now).includes(key) ? now : here[0]));
                }}
                onPointerDown={(e) => {
                  // Otro toque en un cruce cambia de palabra
                  const other = here.find((x) => x.id !== entry?.id);
                  if (other && document.activeElement === e.currentTarget) setEntry(other);
                }}
                className={`size-full rounded-md border p-0 pt-1 text-center text-base font-bold uppercase caret-transparent sm:text-xl ${active.includes(key) && !disabled ? 'border-brand-ink bg-soft' : 'border-muted bg-surface'}`}
              />
            </span>
          );
        })}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {clues(false, t.across)}
        {clues(true, t.down)}
      </div>
    </div>
  );
}

export const crossword = define<
  { words: Word[] },
  Prompt,
  { cells: Record<string, string> },
  { answers: Record<string, string> }
>({
  name: 'Crucigrama',
  detail: 'Se arma solo con tus palabras y pistas',
  icon: Grid3x3,
  empty: { words: [blank, blank, blank, blank] },
  stemHint: 'Por ejemplo: «Resuelve el crucigrama».',
  sample: {
    stem: 'Resuelve el crucigrama del cuerpo humano.',
    hint: 'Empieza por la pista que te parezca más fácil: sus letras ayudan con las demás.',
    explanation: 'El corazón, los pulmones y los riñones trabajan juntos para limpiar la sangre.',
    content: {
      words: [
        { answer: 'corazón', clue: 'Bombea la sangre' },
        { answer: 'pulmón', clue: 'Toma el oxígeno del aire' },
        { answer: 'riñón', clue: 'Filtra la sangre' },
        { answer: 'piel', clue: 'Cubre todo el cuerpo' },
        { answer: 'hueso', clue: 'Forma el esqueleto' },
      ],
    },
  },
  Form: ({ value, onChange, errors }) => (
    <Rows
      label={t.label}
      hint={t.hint}
      error={errors.words}
      count={value.words.length}
      min={3}
      max={10}
      add={t.add}
      onAdd={() => onChange({ words: [...value.words, blank] })}
      onRemove={(i) => onChange({ words: removeAt(value.words, i) })}
    >
      {(i) => {
        const row = value.words[i] ?? blank;
        const set = (next: Word) => onChange({ words: replaceAt(value.words, i, next) });
        return (
          <div className="grid gap-3 sm:grid-cols-[2fr_3fr]">
            <Field
              label={t.word(i + 1)}
              value={row.answer}
              maxLength={20}
              onChange={(e) => set({ ...row, answer: e.target.value })}
              error={errors[`words.${String(i)}.answer`]}
            />
            <ClueField
              label={t.clue(i + 1)}
              value={{ text: row.clue, media: row.media }}
              answer={row.answer}
              maxLength={200}
              onChange={({ text, media }) =>
                set({ answer: row.answer, clue: text, ...(media && { media }) })
              }
              error={errors[`words.${String(i)}.clue`]}
              mediaError={mediaErrorOf(errors, `words.${String(i)}.media`)}
            />
          </div>
        );
      }}
    </Rows>
  ),
  Answer: ({ prompt, value, onChange, disabled }) => (
    <Board
      prompt={prompt}
      cells={value?.cells ?? {}}
      onChange={(cells) => onChange({ cells })}
      disabled={disabled}
    />
  ),
  ready: (_, value) => Object.values(value.cells).some((letter) => letter !== ''),
  Solution: ({ prompt, solution }) => (
    <ul className="grid gap-1">
      {prompt.entries.map((e) => (
        <li key={e.id}>
          {e.number} {t.direction(e.down)}: <strong>{solution.answers[e.id]}</strong>
        </li>
      ))}
    </ul>
  ),
});
