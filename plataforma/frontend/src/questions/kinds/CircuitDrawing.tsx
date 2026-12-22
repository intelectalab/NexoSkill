import { texts } from '../texts';

const t = texts.circuit;

export type Point = [number, number];
/** R, L, C · V, I: fuentes · VV, VI, IV, II: fuentes que dependen de otro elemento · K: interruptor · W: cable. */
export type ElementType = 'R' | 'L' | 'C' | 'V' | 'I' | 'VV' | 'VI' | 'IV' | 'II' | 'K' | 'W';
export interface Drawn {
  type: ElementType;
  name: string;
  from: Point;
  to: Point;
  label: string;
}

export const COLUMNS = 8;
export const ROWS = 6;
/** Distancia entre dos puntos vecinos. */
const CELL = 100;

/** El símbolo, acostado y centrado en 0. Va de -30 a 30; el resto es cable. */
function Symbol({ type }: { type: ElementType }) {
  switch (type) {
    case 'R':
      return <path d="M-30 0L-25 -11L-15 11L-5 -11L5 11L15 -11L25 11L30 0" />;
    case 'L':
      return (
        <path d="M-30 0A7.5 9 0 0 1 -15 0A7.5 9 0 0 1 0 0A7.5 9 0 0 1 15 0A7.5 9 0 0 1 30 0" />
      );
    case 'C':
      return <path d="M-30 0H-6M-6 -17V17M6 -17V17M6 0H30" />;
    case 'K':
      return (
        <>
          <path d="M-30 0H-20M20 0H30M-20 0L16 -18" />
          <circle cx={-20} r={3.5} className="fill-surface" />
          <circle cx={20} r={3.5} className="fill-surface" />
        </>
      );
    case 'W':
      return <path d="M-30 0H30" />;
    default: {
      // Las que dependen de otro elemento van en un rombo; las demás, en un círculo
      const isVoltage = type.startsWith('V');
      return (
        <>
          {type.length === 2 ? (
            <path d="M-30 0L0 -24L30 0L0 24Z" className="fill-surface" />
          ) : (
            <circle r={22} className="fill-surface" />
          )}
          {type.length === 1 && <path d="M-30 0H-22M22 0H30" />}
          {isVoltage ? (
            <path d="M-15 0H-5M-10 -5V5M6 -5V5" strokeWidth={3} />
          ) : (
            <path d="M-13 0H12M5 -6L13 0L5 6" strokeWidth={3} />
          )}
        </>
      );
    }
  }
}

function Element({ element }: { element: Drawn }) {
  const [x1, y1, x2, y2] = [...element.from, ...element.to].map((n) => n * CELL) as [
    number,
    number,
    number,
    number,
  ];
  const [dx, dy] = [x2 - x1, y2 - y1];
  const length = Math.hypot(dx, dy) || 1;
  const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  // La etiqueta va a la derecha de lo vertical y encima de lo horizontal
  const isUpright = Math.abs(dy) > Math.abs(dx);
  const lines = [element.name, element.label].filter(Boolean);
  return (
    <g>
      <g
        fill="none"
        className="stroke-ink"
        strokeWidth={3.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        transform={`translate(${String(mx)} ${String(my)}) rotate(${String(angle)})`}
      >
        <path d={`M${String(-length / 2)} 0H-30M30 0H${String(length / 2)}`} />
        <Symbol type={element.type} />
      </g>
      {element.type !== 'W' &&
        lines.map((line, i) => (
          <text
            key={i}
            x={isUpright ? mx + 30 : mx}
            y={
              isUpright
                ? my + 7 + (i - (lines.length - 1) / 2) * 23
                : my - 28 - (lines.length - 1 - i) * 23
            }
            textAnchor={isUpright ? 'start' : 'middle'}
            fontSize={21}
            strokeWidth={5}
            paintOrder="stroke"
            className={`stroke-surface ${i === 0 && element.name ? 'fill-ink font-bold' : 'fill-ink'}`}
          >
            {line}
          </text>
        ))}
    </g>
  );
}

/** En palabras: qué hay entre qué puntos. */
const inWords = (elements: Drawn[]) =>
  elements
    .filter((e) => e.type !== 'W')
    .map((e) => `${t.types[e.type]} ${e.name}${e.label ? `, ${e.label}` : ''}`)
    .join('. ');

export function CircuitDrawing({
  elements,
  terminals,
  picked = null,
  onPoint,
}: {
  elements: Drawn[];
  terminals: Point[] | null;
  /** El primer punto ya elegido, mientras se dibuja. */
  picked?: Point | null;
  onPoint?: (point: Point) => void;
}) {
  const points = [...elements.flatMap((e) => [e.from, e.to]), ...(terminals ?? [])];
  // Al alumno se le muestra solo el circuito; al docente, toda la cuadrícula
  const [x0, x1, y0, y1] =
    onPoint || points.length === 0
      ? [0, COLUMNS - 1, 0, ROWS - 1]
      : [
          Math.min(...points.map((p) => p[0])),
          Math.max(...points.map((p) => p[0])),
          Math.min(...points.map((p) => p[1])),
          Math.max(...points.map((p) => p[1])),
        ];
  const [width, height] = [(x1 - x0) * CELL + 200, (y1 - y0) * CELL + 130];
  // Tres elementos en un mismo punto llevan una marca: ahí se unen
  const joints = new Map<string, number>();
  for (const [x, y] of elements.flatMap((e) => [e.from, e.to])) {
    const key = `${String(x)},${String(y)}`;
    joints.set(key, (joints.get(key) ?? 0) + 1);
  }
  return (
    <div className="border-line bg-surface overflow-x-auto rounded-xl border">
      <svg
        viewBox={`${String(x0 * CELL - 60)} ${String(y0 * CELL - 75)} ${String(width)} ${String(height)}`}
        className="mx-auto block w-full"
        style={{ minWidth: `${String(width * 0.55)}px`, maxWidth: `${String(width)}px` }}
        {...(onPoint ? {} : { role: 'img', 'aria-label': t.drawing(inWords(elements)) })}
      >
        {/* Los puntos van detrás: no tapan los símbolos */}
        {onPoint &&
          Array.from({ length: COLUMNS * ROWS }, (_, i) => (
            <circle
              key={i}
              cx={(i % COLUMNS) * CELL}
              cy={Math.floor(i / COLUMNS) * CELL}
              r={5}
              className="fill-muted"
            />
          ))}
        {elements.map((e, i) => (
          <Element key={i} element={e} />
        ))}
        {[...joints].map(([key, count]) => {
          const [x = 0, y = 0] = key.split(',').map(Number);
          return count > 2 ? (
            <circle key={key} cx={x * CELL} cy={y * CELL} r={6} className="fill-ink" />
          ) : null;
        })}
        {terminals?.map(([x, y], i) => (
          <g key={i}>
            <circle
              cx={x * CELL}
              cy={y * CELL}
              r={8}
              className="fill-surface stroke-brand-ink"
              strokeWidth={4}
            />
            <text
              x={x * CELL - 14}
              y={y * CELL - 12}
              textAnchor="end"
              fontSize={26}
              className="fill-brand-ink font-bold"
            >
              {i === 0 ? 'a' : 'b'}
            </text>
          </g>
        ))}
        {onPoint &&
          Array.from({ length: COLUMNS * ROWS }, (_, i) => {
            const point: Point = [i % COLUMNS, Math.floor(i / COLUMNS)];
            const isPicked = picked?.[0] === point[0] && picked[1] === point[1];
            const press = () => onPoint(point);
            return (
              <g
                key={i}
                role="button"
                tabIndex={0}
                aria-label={t.point(point[0] + 1, point[1] + 1)}
                aria-pressed={isPicked}
                onClick={press}
                onKeyDown={(e) => {
                  if (e.key !== ' ' && e.key !== 'Enter') return;
                  e.preventDefault();
                  press();
                }}
                className="cursor-pointer outline-offset-[-20px]"
              >
                <circle cx={point[0] * CELL} cy={point[1] * CELL} r={48} fill="transparent" />
                {isPicked && (
                  <circle cx={point[0] * CELL} cy={point[1] * CELL} r={13} className="fill-brand" />
                )}
              </g>
            );
          })}
      </svg>
    </div>
  );
}
