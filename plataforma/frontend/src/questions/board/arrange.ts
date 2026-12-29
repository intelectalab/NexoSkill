import type { Piece } from './draft';

/** Lo que mide algo en la lámina, de 0 a 100 en los dos sentidos. */
export interface Extent {
  key: string;
  x: number;
  y: number;
  /** La mitad de su ancho y de su alto. */
  w: number;
  h: number;
}
export type Align = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'across' | 'down';

const one = (n: number) => Math.min(100, Math.max(0, Math.round(n * 10) / 10));

/** Dónde queda cada cosa elegida al acomodarlas. */
export function aligned(
  how: Align,
  all: Extent[],
): Record<string, Partial<Pick<Piece, 'x' | 'y'>>> {
  const wide = how === 'left' || how === 'center' || how === 'right' || how === 'across';
  const at = wide ? 'x' : 'y';
  const half = wide ? 'w' : 'h';
  const low = Math.min(...all.map((e) => e[at] - e[half]));
  const high = Math.max(...all.map((e) => e[at] + e[half]));
  if (how === 'across' || how === 'down') {
    const order = [...all].sort((a, b) => a[at] - b[at]);
    const [first, last] = [order[0], order.at(-1)];
    if (!first || !last || order.length < 3) return {};
    const step = (last[at] - first[at]) / (order.length - 1);
    return Object.fromEntries(order.map((e, i) => [e.key, { [at]: one(first[at] + step * i) }]));
  }
  return Object.fromEntries(
    all.map((e) => [
      e.key,
      {
        [at]: one(
          how === 'left' || how === 'top'
            ? low + e[half]
            : how === 'right' || how === 'bottom'
              ? high - e[half]
              : (low + high) / 2,
        ),
      },
    ]),
  );
}

export interface Guide {
  /** «x»: una línea de arriba abajo. */
  axis: 'x' | 'y';
  at: number;
}
const NEAR = 1.2;

/** Cuánto correrse para quedar a la par de otra cosa o del centro de la lámina, y la línea que lo muestra. */
export function snapped(
  moving: Extent[],
  others: Extent[],
): { dx: number; dy: number; guides: Guide[] } {
  const find = (at: 'x' | 'y', half: 'w' | 'h') => {
    const low = Math.min(...moving.map((e) => e[at] - e[half]));
    const high = Math.max(...moving.map((e) => e[at] + e[half]));
    const mine = [(low + high) / 2, low, high];
    const lines = [50, ...others.flatMap((e) => [e[at], e[at] - e[half], e[at] + e[half]])];
    let best: { by: number; at: number } | null = null;
    for (const line of lines)
      for (const edge of mine) {
        const by = line - edge;
        if (Math.abs(by) < NEAR && (best === null || Math.abs(by) < Math.abs(best.by) - 0.01))
          best = { by, at: line };
      }
    return best;
  };
  const [x, y] = [find('x', 'w'), find('y', 'h')];
  return {
    dx: x?.by ?? 0,
    dy: y?.by ?? 0,
    guides: [
      ...(x ? [{ axis: 'x' as const, at: x.at }] : []),
      ...(y ? [{ axis: 'y' as const, at: y.at }] : []),
    ],
  };
}
