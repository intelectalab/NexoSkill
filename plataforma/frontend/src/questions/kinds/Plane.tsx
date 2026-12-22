import type { ReactNode, SVGProps } from 'react';

/** Un plano con sus ejes, de -size a size. Lo de dentro se dibuja en esas mismas unidades, con y hacia arriba. */
export function Plane({
  size,
  children,
  numbers = true,
  ...props
}: Omit<SVGProps<SVGSVGElement>, 'children'> & {
  size: number;
  children: ReactNode;
  numbers?: boolean;
}) {
  const lines = Array.from({ length: 2 * size + 1 }, (_, i) => i - size);
  const s = String(size);
  const every = size > 6 ? 5 : 2;
  return (
    <svg
      viewBox={`-${s} -${s} ${String(2 * size)} ${String(2 * size)}`}
      className="border-line bg-surface w-full rounded-xl border"
      {...props}
    >
      <g transform="scale(1 -1)">
        <path
          d={lines.map((n) => `M${String(n)} -${s}V${s}M-${s} ${String(n)}H${s}`).join('')}
          className="stroke-line"
          strokeWidth={size / 250}
        />
        <path d={`M-${s} 0H${s}M0 -${s}V${s}`} className="stroke-muted" strokeWidth={size / 80} />
        {children}
      </g>
      {numbers && (
        <g className="fill-muted" fontSize={size / 11}>
          {lines
            .filter((n) => n !== 0 && n % every === 0 && Math.abs(n) < size)
            .map((n) => (
              <g key={n}>
                <text x={n} y={size / 11} textAnchor="middle">
                  {String(n).replace('-', '−')}
                </text>
                <text x={-size / 40} y={-n + size / 32} textAnchor="end">
                  {String(n).replace('-', '−')}
                </text>
              </g>
            ))}
        </g>
      )}
    </svg>
  );
}

/** Une los puntos. Donde la curva no existe, se corta. */
export const lineThrough = (points: { x: number; y: number | null }[]) => {
  let pen = 'M';
  return points
    .map(({ x, y }) => {
      if (y === null || !Number.isFinite(y)) {
        pen = 'M';
        return '';
      }
      const piece = `${pen}${x.toFixed(3)} ${y.toFixed(3)}`;
      pen = 'L';
      return piece;
    })
    .join('');
};
