import { ScanSearch, X } from 'lucide-react';
import { useRef, useState } from 'react';

import { Field } from '../../ui/Field';
import { type Media, nameOf } from '../media/clue';
import { ClueField, mediaErrorOf } from '../media/ClueField';
import { ClueView } from '../media/ClueView';
import { texts } from '../texts';
import { define, removeAt, replaceAt } from './define';
import { Rows } from './rows';
import { useRoving } from './useRoving';

const t = texts.soup;

interface Word {
  word: string;
  clue: string;
  media?: Media;
}
/** Fila y columna donde empieza, y donde termina. */
type Line = [number, number, number, number];
interface Prompt {
  grid: string[];
  clues: { id: string; text: string; length: number; shown: boolean; media?: Media }[];
}
const blank: Word = { word: '', clue: '' };

const straight = ([r, c, r2, c2]: Line) =>
  r === r2 || c === c2 || Math.abs(r - r2) === Math.abs(c - c2);
const cellsOf = ([r, c, r2, c2]: Line): [number, number][] =>
  Array.from({ length: Math.max(Math.abs(r2 - r), Math.abs(c2 - c)) + 1 }, (_, i) => [
    r + i * Math.sign(r2 - r),
    c + i * Math.sign(c2 - c),
  ]);
const letterAt = (grid: string[], r: number, c: number) => [...(grid[r] ?? '')][c] ?? '';
const read = (grid: string[], line: Line) =>
  cellsOf(line)
    .map(([r, c]) => letterAt(grid, r, c))
    .join('');
const same = (a: Line, b: Line) =>
  a.join() === b.join() || a.join() === [b[2], b[3], b[0], b[1]].join();

function Soup({
  grid,
  lines,
  total,
  onLine,
}: {
  grid: string[];
  lines: Line[];
  /** Cuántas hay que encontrar. */
  total?: number;
  /** Sin esto, solo se mira. */
  onLine?: ((line: Line) => void) | undefined;
}) {
  const side = grid.length;
  const roving = useRoving(side * side, side);
  const [start, setStart] = useState<[number, number] | null>(null);
  const dragged = useRef(false);
  const marked = new Set(lines.flatMap(cellsOf).map((cell) => cell.join()));

  const pick = (r: number, c: number) => {
    if (onLine === undefined) return;
    if (start === null) {
      setStart([r, c]);
      return;
    }
    const line: Line = [...start, r, c];
    if (start[0] === r && start[1] === c) setStart(null);
    else if (straight(line)) {
      onLine(line);
      setStart(null);
      // Si no está en línea recta, empieza de nuevo desde aquí
    } else setStart([r, c]);
  };

  return (
    <div className="grid gap-3">
      {onLine && <p className="text-muted">{t.help}</p>}
      <div
        {...roving.box}
        role="group"
        aria-label={t.grid}
        className={`grid justify-start ${onLine ? 'touch-none' : ''}`}
        style={{ gridTemplateColumns: `repeat(${String(side)}, minmax(0, 2.75rem))` }}
      >
        {grid.flatMap((text, r) =>
          [...text].map((letter, c) => {
            const isStart = start?.[0] === r && start[1] === c;
            const look = isStart
              ? 'bg-brand text-on-brand'
              : marked.has(`${String(r)},${String(c)}`)
                ? 'bg-ok-soft text-ok'
                : onLine
                  ? 'hover:bg-soft'
                  : '';
            return (
              <button
                key={`${String(r)},${String(c)}`}
                type="button"
                data-cell={`${String(r)},${String(c)}`}
                {...roving.item(r * side + c)}
                disabled={onLine === undefined}
                aria-label={t.cell(letter, r + 1, c + 1)}
                aria-pressed={isStart || marked.has(`${String(r)},${String(c)}`)}
                onPointerDown={(e) => {
                  dragged.current = false;
                  if (e.button !== 0 || start !== null) return;
                  const up = (end: globalThis.PointerEvent) => {
                    window.removeEventListener('pointerup', up);
                    window.removeEventListener('pointercancel', up);
                    if (end.type === 'pointercancel') return;
                    const at = document
                      .elementFromPoint(end.clientX, end.clientY)
                      ?.closest('[data-cell]')
                      ?.getAttribute('data-cell')
                      ?.split(',')
                      .map(Number);
                    if (at === undefined || (at[0] === r && at[1] === c)) return;
                    const line: Line = [r, c, at[0] ?? r, at[1] ?? c];
                    dragged.current = true;
                    if (straight(line)) onLine?.(line);
                  };
                  window.addEventListener('pointerup', up);
                  window.addEventListener('pointercancel', up);
                }}
                onClick={() => {
                  if (!dragged.current) pick(r, c);
                  dragged.current = false;
                }}
                className={`grid aspect-square place-items-center rounded-md font-bold select-none sm:text-xl ${look}`}
              >
                {letter}
              </button>
            );
          }),
        )}
      </div>
      {/* Debajo: si estuviera encima, la cuadrícula se movería entre un toque y el otro */}
      {total !== undefined && (
        <p role="status" className="font-semibold">
          {start ? t.helpEnd : t.count(lines.length, total)}
        </p>
      )}
    </div>
  );
}

export const wordSearch = define<
  { words: Word[] },
  Prompt,
  { found: Line[] },
  { words: Record<string, { word: string; line: Line }> }
>({
  name: 'Sopa de letras',
  detail: 'Buscar palabras escondidas, con o sin pista',
  icon: ScanSearch,
  empty: { words: [blank, blank, blank] },
  stemHint: 'Por ejemplo: «Encuentra los animales escondidos».',
  sample: {
    stem: 'Encuentra los animales del Perú.',
    hint: 'También pueden estar en diagonal.',
    explanation:
      'La vicuña está en el escudo del Perú, y el gallito de las rocas es su ave nacional.',
    content: {
      words: [
        { word: 'puma', clue: 'Felino de los Andes' },
        { word: 'vicuña', clue: 'Está en el escudo nacional' },
        { word: 'cóndor', clue: '' },
        { word: 'llama', clue: '' },
      ],
    },
  },
  Form: ({ value, onChange, errors }) => (
    <Rows
      label={t.label}
      hint={t.hint}
      error={errors.words}
      count={value.words.length}
      min={2}
      max={8}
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
              value={row.word}
              maxLength={20}
              onChange={(e) => set({ ...row, word: e.target.value })}
              error={errors[`words.${String(i)}.word`]}
            />
            <ClueField
              label={t.clue(i + 1)}
              value={{ text: row.clue, media: row.media }}
              answer={row.word}
              maxLength={200}
              onChange={({ text, media }) =>
                set({ word: row.word, clue: text, ...(media && { media }) })
              }
              error={errors[`words.${String(i)}.clue`]}
              mediaError={mediaErrorOf(errors, `words.${String(i)}.media`)}
            />
          </div>
        );
      }}
    </Rows>
  ),
  Answer: ({ prompt, value, onChange, disabled }) => {
    const found = value?.found ?? [];
    const total = prompt.clues.length;
    return (
      <div className="grid gap-5">
        <div>
          <p className="font-semibold">{t.find}</p>
          <ul className={`list-disc pl-6 ${prompt.clues.some((c) => c.media) ? 'grid gap-3' : ''}`}>
            {prompt.clues.map((c, i) => (
              <li key={c.id}>
                <ClueView clue={c} label={nameOf(c, i)}>
                  {!c.shown && (
                    <span className="text-muted"> ({texts.crossword.letters(c.length)})</span>
                  )}
                </ClueView>
              </li>
            ))}
          </ul>
        </div>
        <Soup
          grid={prompt.grid}
          lines={found}
          total={total}
          onLine={
            disabled
              ? undefined
              : (line) => {
                  if (found.length < total && !found.some((f) => same(f, line)))
                    onChange({ found: [...found, line] });
                }
          }
        />
        <div className="grid gap-2">
          <ul className="flex flex-wrap gap-2 empty:hidden">
            {found.map((line) => (
              <li key={line.join()}>
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={t.remove(read(prompt.grid, line))}
                  onClick={() => onChange({ found: found.filter((f) => f !== line) })}
                  className="bg-ok-soft text-ok flex min-h-11 items-center gap-2 rounded-full px-4 font-semibold"
                >
                  {read(prompt.grid, line)}
                  {!disabled && <X aria-hidden="true" className="size-4" />}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  },
  ready: (_, value) => value.found.length > 0,
  Solution: ({ prompt, solution }) => (
    <div className="grid gap-3">
      <p className="font-semibold">
        {Object.values(solution.words)
          .map((w) => w.word)
          .join(' · ')}
      </p>
      <Soup grid={prompt.grid} lines={Object.values(solution.words).map((w) => w.line)} />
    </div>
  ),
});
