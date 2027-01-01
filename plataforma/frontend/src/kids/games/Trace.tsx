import { type PointerEvent, useRef, useState } from 'react';

import { sounds } from '../../ui/sound';
import type { Question } from './generators';
import { BigButton, type Moves } from './parts';
import { texts } from './texts';
import { follow, type Point, traces } from './traces';

type Written = Extract<Question, { kind: 'trace' }>;
const path = (points: Point[]) =>
  `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`;
/** Cuánto avanza «Ayúdame». */
const HELP = 4;

/** Escribir siguiendo los puntos. También se completa tocando «Ayúdame», sin arrastrar. */
export function Trace({ question, onRight }: { question: Written } & Pick<Moves, 'onRight'>) {
  const strokes: Point[][] = traces[question.glyph];
  const [at, setAt] = useState({ stroke: 0, point: 0 });
  // El dedo avisa más rápido de lo que se dibuja: lo último va aquí
  const now = useRef(at);
  const drawing = useRef(false);
  const finished = at.stroke >= strokes.length;

  const advance = (point: number) => {
    const { stroke } = now.current;
    const current = strokes[stroke];
    if (!current || point === now.current.point) return;
    const ended = point >= current.length;
    now.current = ended ? { stroke: stroke + 1, point: 0 } : { stroke, point };
    setAt(now.current);
    if (!ended) return;
    if (stroke + 1 >= strokes.length) onRight();
    else sounds.pop();
  };
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const current = strokes[now.current.stroke];
    if (!drawing.current || !current) return;
    const box = e.currentTarget.getBoundingClientRect();
    advance(
      follow(current, now.current.point, [
        ((e.clientX - box.left) / box.width) * 100,
        ((e.clientY - box.top) / box.height) * 100,
      ]),
    );
  };
  const here = strokes[at.stroke]?.[at.point];

  return (
    <div className="grid justify-items-center gap-5">
      <svg
        viewBox="0 0 100 100"
        role="img"
        aria-label={texts.drawing(question.glyph)}
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          drawing.current = true;
          move(e);
        }}
        onPointerMove={move}
        onPointerUp={() => (drawing.current = false)}
        onPointerCancel={() => (drawing.current = false)}
        className="w-[min(88vw,46vh,430px)] cursor-crosshair touch-none rounded-[36px] bg-white shadow-[0_8px_0_var(--color-kid-sand)]"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {strokes.map((points, i) => {
          const done = i < at.stroke ? points : i === at.stroke ? points.slice(0, at.point) : [];
          return (
            <g key={i}>
              <path d={path(points)} strokeWidth="15" className="stroke-kid-trail" />
              <path
                d={path(points)}
                strokeWidth="1.6"
                strokeDasharray=".1 5"
                className="stroke-kid-dots"
              />
              {done.length > 1 && (
                <path d={path(done)} strokeWidth="12" className="stroke-(--kid)" />
              )}
            </g>
          );
        })}
        {here && (
          <circle
            cx={here[0]}
            cy={here[1]}
            r="6.5"
            strokeWidth="1.5"
            className="fill-kid-gold stroke-kid-ink animate-kid-beat origin-center [transform-box:fill-box]"
          />
        )}
      </svg>
      {!finished && (
        <BigButton
          onClick={() =>
            advance(Math.min(strokes[at.stroke]?.length ?? 0, now.current.point + HELP))
          }
        >
          {texts.help}
        </BigButton>
      )}
    </div>
  );
}
