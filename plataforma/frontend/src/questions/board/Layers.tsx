import { ArrowDown, ArrowUp, Copy, type LucideIcon, Trash2 } from 'lucide-react';

import { texts } from '../texts';
import type { Piece } from './draft';

const t = texts.board.layers;

/** Todo lo que lleva la lámina, de lo que está adelante a lo que está atrás: se ve de un vistazo qué tapa a qué. */
export function Layers({
  pieces,
  chosen,
  nameOf,
  open,
  onChoose,
  onStep,
  onCopy,
  onRemove,
}: {
  pieces: Piece[];
  chosen: string[];
  nameOf: (piece: Piece) => string;
  /** Empieza abierta. */
  open: boolean;
  onChoose: (piece: Piece) => void;
  /** Un lugar hacia adelante (1) o hacia atrás (-1). */
  onStep: (piece: Piece, by: 1 | -1) => void;
  onCopy: (piece: Piece) => void;
  onRemove: (piece: Piece) => void;
}) {
  if (pieces.length === 0) return null;
  return (
    <details open={open} className="border-line rounded-2xl border px-4 py-1">
      <summary className="min-h-11 cursor-pointer content-center font-semibold">
        {t.title(pieces.length)}
      </summary>
      <p className="text-muted pb-2 text-[0.9375rem]">{t.hint}</p>
      <ol aria-label={t.title(pieces.length)} className="grid max-h-96 gap-1 overflow-y-auto pb-3">
        {pieces.toReversed().map((piece, i) => {
          const name = nameOf(piece);
          return (
            <li
              key={piece.key}
              className={`flex items-center rounded-lg ${chosen.includes(piece.key) ? 'bg-soft' : ''}`}
            >
              <button
                type="button"
                aria-pressed={chosen.includes(piece.key)}
                onClick={() => onChoose(piece)}
                className="min-h-11 min-w-0 flex-1 truncate px-2 text-left"
              >
                {name}
              </button>
              <Act label={t.up(name)} icon={ArrowUp} off={i === 0} run={() => onStep(piece, 1)} />
              <Act
                label={t.down(name)}
                icon={ArrowDown}
                off={i === pieces.length - 1}
                run={() => onStep(piece, -1)}
              />
              {/* Un dato va una sola vez */}
              {piece.type !== 'field' && (
                <Act label={t.copy(name)} icon={Copy} run={() => onCopy(piece)} />
              )}
              <Act label={t.remove(name)} icon={Trash2} run={() => onRemove(piece)} />
            </li>
          );
        })}
      </ol>
    </details>
  );
}

const Act = ({
  label,
  icon: Icon,
  off = false,
  run,
}: {
  label: string;
  icon: LucideIcon;
  off?: boolean;
  run: () => void;
}) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    disabled={off}
    onClick={run}
    className="hover:bg-soft grid h-11 w-9 shrink-0 place-items-center rounded-lg disabled:opacity-30"
  >
    <Icon aria-hidden="true" className="size-4.5" />
  </button>
);
