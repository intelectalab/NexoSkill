import { type KeyboardEvent, type MouseEvent, useState } from 'react';

import type { Image } from '../images';
import { Picture } from '../Picture';
import { texts } from '../texts';

const t = texts.spots;

export type Point = [x: number, y: number];
export interface Zone {
  x: number;
  y: number;
  r: number;
}
interface Mark extends Partial<Zone> {
  x: number;
  y: number;
  text: string;
  look?: 'mine' | 'right' | 'chosen';
}

const STEPS: Record<string, Point> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
const within = (n: number) => Math.min(100, Math.max(0, Math.round(n * 10) / 10));
const looks = {
  mine: 'bg-brand text-on-brand',
  chosen: 'bg-brand text-on-brand outline-3 outline-offset-2 outline-surface',
  right: 'bg-ok text-surface',
};

/**
 * Una imagen donde se señalan lugares. Se toca, o con el teclado se mueve la cruz con las flechas
 * y se marca con Enter. Las medidas van de 0 a 100, así que no dependen del tamaño de la pantalla.
 */
export function SpotBoard({
  image,
  marks,
  label,
  onPoint,
}: {
  image: Image;
  marks: Mark[];
  label?: string;
  /** Sin esto solo se mira. */
  onPoint?: ((point: Point) => void) | undefined;
}) {
  const [cursor, setCursor] = useState<Point>([50, 50]);
  const [keys, setKeys] = useState(false);

  const onClick = (e: MouseEvent<HTMLButtonElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    // Enter y la barra espaciadora también llegan como un clic, pero sin lugar
    if (e.detail === 0 || box.width === 0) return onPoint?.(cursor);
    const point: Point = [
      within(((e.clientX - box.left) / box.width) * 100),
      within(((e.clientY - box.top) / box.height) * 100),
    ];
    setKeys(false);
    setCursor(point);
    onPoint?.(point);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const step = STEPS[e.key];
    if (step === undefined) return;
    e.preventDefault();
    // Con Mayúsculas, de a poco
    const size = e.shiftKey ? 0.5 : 4;
    setKeys(true);
    setCursor(([x, y]) => [within(x + step[0] * size), within(y + step[1] * size)]);
  };

  return (
    <div className="grid gap-1">
      <Picture image={image}>
        {marks.map(({ x, y, r, text, look = 'mine' }, i) => (
          <span key={i} aria-hidden="true">
            {r !== undefined && (
              <span
                className={`absolute rounded-full border-4 ${look === 'right' ? 'border-ok' : 'border-brand'} bg-white/25`}
                style={{
                  left: `${String(x - r)}%`,
                  top: `${String(y - r * image.ratio)}%`,
                  width: `${String(2 * r)}%`,
                  height: `${String(2 * r * image.ratio)}%`,
                }}
              />
            )}
            <span
              className={`absolute grid -translate-1/2 place-items-center rounded-full font-bold shadow-md ${r === undefined ? 'size-8' : 'size-6 text-[0.9375rem]'} ${looks[look]}`}
              style={{ left: `${String(x)}%`, top: `${String(y)}%` }}
            >
              {text}
            </span>
          </span>
        ))}
        {onPoint && (
          <button
            type="button"
            aria-label={label ?? t.board}
            onClick={onClick}
            onKeyDown={onKeyDown}
            onBlur={() => setKeys(false)}
            className="absolute inset-0 size-full cursor-crosshair touch-manipulation rounded-xl focus-visible:-outline-offset-4"
          >
            {keys && (
              <span
                className="border-surface bg-ink/50 absolute size-10 -translate-1/2 rounded-full border-4"
                style={{ left: `${String(cursor[0])}%`, top: `${String(cursor[1])}%` }}
              >
                <span className="bg-surface absolute top-1/2 left-1/2 size-2 -translate-1/2 rounded-full" />
              </span>
            )}
          </button>
        )}
      </Picture>
      {onPoint && (
        <p role="status" className="sr-only">
          {keys && t.at(cursor[0], cursor[1])}
        </p>
      )}
    </div>
  );
}
