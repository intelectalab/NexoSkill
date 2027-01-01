import { Puzzle as PuzzleIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Check } from '../../ui/Check';
import { Select } from '../../ui/Select';
import { gameTexts } from '../gameTexts';
import { ImageField } from '../ImageField';
import { type Image, lookOf, sampleImage } from '../images';
import { Credit, Picture } from '../Picture';
import { texts } from '../texts';
import { Arena, ArenaButton, timeFrom, TimeLeft, timeOptions, timeValue } from './arena';
import { defineGame } from './define';
import { useChips } from './useChips';
import { useRoving } from './useRoving';

const t = gameTexts.puzzle;

interface Content {
  image: Image | null;
  size: number;
  show: boolean;
  seconds: number | null;
}
interface PuzzleBoard {
  turn: number;
  waits: boolean;
  placed: number;
  misses: number;
  last: { piece: number; slot: number; right: boolean } | null;
  left: number | null;
  /** En el orden en que se reparten. Qué parte de la imagen muestra cada una. */
  pieces: { row: number; col: number; placed: boolean }[];
}

/** Un pedazo de la imagen, del tamaño de su casilla. */
function Bit({ url, size, row, col }: { url: string; size: number; row: number; col: number }) {
  return (
    <span className="relative block size-full overflow-hidden">
      <img
        src={url}
        alt=""
        draggable={false}
        className="absolute max-w-none object-fill select-none"
        style={{
          width: `${String(size * 100)}%`,
          height: `${String(size * 100)}%`,
          left: `${String(-col * 100)}%`,
          top: `${String(-row * 100)}%`,
        }}
      />
    </span>
  );
}

export const puzzle = defineGame<Content, Content & { image: Image }, object, PuzzleBoard>({
  name: 'Rompecabezas',
  detail: 'Puzzle: armar una imagen partida en piezas. No pone nota',
  icon: PuzzleIcon,
  empty: { image: null, size: 3, show: true, seconds: null },
  stemHint: 'Por ejemplo: «Arma el esquema del corazón».',
  sample: {
    stem: 'Arma el paisaje.',
    hint: '',
    explanation: 'Conviene empezar por las esquinas y los bordes.',
    content: { image: sampleImage('01'), size: 3, show: true, seconds: null },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <ImageField
        label={t.image}
        value={value.image}
        onChange={(image) => onChange({ ...value, image })}
        error={errors.image ?? errors['image.id']}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label={t.size}
          options={Object.fromEntries(Object.entries(t.sizes))}
          value={String(value.size)}
          onChange={(e) => onChange({ ...value, size: Number(e.target.value) })}
          error={errors.size}
        />
        <Select
          label={gameTexts.time}
          options={timeOptions}
          value={timeValue(value.seconds)}
          onChange={(e) => onChange({ ...value, seconds: timeFrom(e.target.value) })}
          error={errors.seconds}
        />
      </div>
      <Check checked={value.show} onChange={(e) => onChange({ ...value, show: e.target.checked })}>
        {t.show}
      </Check>
      <p className="text-muted">{t.note}</p>
    </>
  ),
  Play: function Play({ prompt, board, onMove, closed }) {
    const { image, size } = prompt;
    const { url } = lookOf(image);
    const total = size * size;
    const [seen, setSeen] = useState(false);
    const tray = useRef<HTMLUListElement>(null);
    // Arrastrar, o tocar la pieza y después la casilla: las dos hacen la misma jugada
    const chips = useChips({}, (next) => {
      const [put] = Object.entries(next);
      if (put) onMove({ piece: Number(put[1]), slot: Number(put[0]) });
    });
    const roving = useRoving(total, size);
    // La pieza que se puso ya no está en la bandeja: quien usa el teclado sigue por la siguiente
    const turn = useRef(board.turn);
    useEffect(() => {
      if (turn.current === board.turn) return;
      turn.current = board.turn;
      if (board.last?.right) tray.current?.querySelector('button')?.focus({ preventScroll: true });
    }, [board.turn, board.last]);

    if (url === null) return <Picture image={image} />;
    if (board.waits && !closed)
      return (
        <Arena tone="bg-world-2" label={t.board}>
          <p className="text-lg">{t.rules(total, prompt.seconds)}</p>
          <ArenaButton className="justify-self-start" onClick={() => onMove({ start: true })}>
            {gameTexts.start}
          </ArenaButton>
        </Arena>
      );
    const at = (slot: number) =>
      board.pieces.findIndex((p) => p.placed && p.row * size + p.col === slot);
    const missing = board.pieces.map((p, i) => ({ ...p, i })).filter((p) => !p.placed);
    const { last } = board;
    const ratio = { aspectRatio: String(image.ratio) };
    return (
      <Arena tone="bg-world-2" label={t.board}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-lg font-bold">
            {t.progress(board.placed, total)}
            {board.misses > 0 && <span className="font-normal"> · {t.misses(board.misses)}</span>}
          </p>
          {board.left !== null && !closed && (
            <TimeLeft left={board.left} onEnd={() => onMove({ stop: true })} />
          )}
        </div>
        {!closed && <p>{chips.held === null ? t.help : t.placeIt}</p>}
        <p role="status" className="min-h-7 text-lg font-bold">
          {closed && board.placed === total ? t.over : last && (last.right ? t.right : t.wrong)}
        </p>
        <div className="grid items-start gap-5 md:grid-cols-2">
          <div
            {...roving.box}
            role="group"
            aria-label={t.board}
            className={`bg-label/15 mx-auto grid w-full overflow-hidden rounded-xl ${closed ? 'md:col-span-2' : ''}`}
            style={{
              ...ratio,
              maxWidth: `min(34rem, calc(52dvh * ${String(image.ratio)}))`,
              gridTemplateColumns: `repeat(${String(size)}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${String(size)}, minmax(0, 1fr))`,
            }}
          >
            {Array.from({ length: total }, (_, slot) => {
              const piece = at(slot);
              const row = Math.floor(slot / size);
              const col = slot % size;
              const missed = last !== null && !last.right && last.slot === slot;
              return (
                <button
                  key={slot}
                  type="button"
                  data-slot={piece === -1 && !closed ? slot : undefined}
                  {...roving.item(slot)}
                  aria-disabled={piece !== -1 || closed}
                  aria-label={`${t.slot(row + 1, col + 1)}: ${piece === -1 ? t.empty : t.full}`}
                  onClick={() => {
                    if (piece === -1 && !closed) chips.tapSlot(String(slot));
                  }}
                  className={`focus-visible:relative focus-visible:z-10 ${
                    piece !== -1
                      ? ''
                      : `border-label/60 border border-dashed ${chips.held === null ? '' : 'hover:bg-spark/50 border-spark'}`
                  }`}
                >
                  <span
                    key={missed ? board.turn : 'quieta'}
                    className={`block size-full ${missed ? 'bg-world-1/70 animate-kid-shake' : ''}`}
                  >
                    {piece !== -1 && <Bit url={url} size={size} row={row} col={col} />}
                  </span>
                </button>
              );
            })}
          </div>
          {!closed && (
            <ul
              ref={tray}
              aria-label={t.tray}
              className="mx-auto grid w-full gap-2"
              style={{
                maxWidth: `min(34rem, calc(52dvh * ${String(image.ratio)}))`,
                gridTemplateColumns: `repeat(${String(size)}, minmax(0, 1fr))`,
              }}
            >
              {missing.map(({ i, row, col }) => (
                <li key={i} style={ratio}>
                  <button
                    type="button"
                    aria-label={t.piece(i + 1)}
                    aria-pressed={chips.held === String(i)}
                    onClick={() => chips.pick(String(i))}
                    {...chips.chipProps(String(i))}
                    className={`relative block size-full cursor-grab touch-none overflow-hidden rounded-md shadow-md ${chips.held === String(i) ? 'ring-spark ring-4' : 'ring-label ring-2'}`}
                  >
                    <Bit url={url} size={size} row={row} col={col} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {prompt.show && !closed && (
          <div className="grid justify-items-start gap-3">
            <ArenaButton quiet aria-expanded={seen} onClick={() => setSeen(!seen)}>
              {seen ? t.hide : t.see}
            </ArenaButton>
            {seen && (
              <div className="w-full max-w-72">
                <Picture image={image} credit={false} />
              </div>
            )}
          </div>
        )}
        {image.author && image.license !== 'OWN' && (
          <div className="bg-surface text-ink justify-self-start rounded-lg px-3 py-1">
            <Credit image={image} />
          </div>
        )}
        {!closed && (
          <button
            type="button"
            onClick={() => onMove({ stop: true })}
            className="min-h-11 justify-self-start font-semibold underline"
          >
            {texts.memory.stop}
          </button>
        )}
      </Arena>
    );
  },
});
