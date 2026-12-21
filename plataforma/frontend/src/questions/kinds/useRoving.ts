import { type KeyboardEvent, useRef, useState } from 'react';

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
};

/**
 * Muchos botones seguidos cuentan como una sola parada del tabulador: dentro se avanza con las flechas.
 * Con `columns` es una cuadrícula; sin él, una fila larga.
 */
export function useRoving(count: number, columns = count) {
  const [current, setCurrent] = useState(0);
  const box = useRef<HTMLDivElement>(null);

  const go = (to: number) => {
    setCurrent(to);
    box.current?.querySelector<HTMLElement>(`[data-at="${String(to)}"]`)?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const step = ARROWS[e.key];
    if (step === undefined) return;
    const [down, right] = step;
    const column = (current % columns) + right;
    const next = columns === count ? current + right + down : current + down * columns + right;
    e.preventDefault();
    if (next < 0 || next >= count || column < 0 || (columns !== count && column >= columns)) return;
    go(next);
  };

  return {
    box: { ref: box, onKeyDown },
    item: (at: number) => ({
      'data-at': at,
      tabIndex: at === current ? 0 : -1,
      onFocus: () => setCurrent(at),
    }),
  };
}
