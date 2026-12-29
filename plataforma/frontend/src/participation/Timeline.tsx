import { useRef, useState } from 'react';

import { clock } from './clock';
import { texts } from './texts';

const t = texts.form.video;

interface Mark {
  at: number | null;
  kind: 'QUESTION' | 'NOTE';
}

/** Dónde se detiene el video. La barra lo adelanta; cada marca se arrastra, o se mueve con las flechas, y abre su pausa. */
export function Timeline({
  duration,
  second,
  marks,
  onSeek,
  onMove,
  onOpen,
}: {
  duration: number;
  second: number;
  marks: Mark[];
  onSeek: (second: number) => void;
  onMove: (mark: number, second: number) => void;
  onOpen: (mark: number) => void;
}) {
  const bar = useRef<HTMLDivElement>(null);
  /** La marca que se arrastra y hacia dónde va. Se guarda al soltarla. */
  const [held, setHeld] = useState<{ mark: number; from: number; to: number | null } | null>(null);
  const within = (n: number) => Math.min(duration, Math.max(0, Math.round(n)));
  const under = (x: number) => {
    const box = bar.current?.getBoundingClientRect();
    return box && box.width > 0 ? within(((x - box.left) / box.width) * duration) : 0;
  };
  const drop = () => {
    if (held?.to != null) onMove(held.mark, held.to);
    setHeld(null);
  };
  return (
    <div role="group" aria-label={t.timeline} className="grid gap-1">
      <div className="flex items-center justify-between gap-3">
        <span className="font-semibold">{t.timeline}</span>
        <span className="text-muted tabular-nums">
          {clock(second)} / {clock(duration)}
        </span>
      </div>
      <div ref={bar} className="relative mx-3 h-11">
        {marks.map((m, i) => {
          if (m.at === null || m.at > duration) return null;
          const at = held?.mark === i && held.to !== null ? held.to : m.at;
          return (
            <button
              key={i}
              type="button"
              aria-label={t.mark(t.kinds[m.kind], clock(at))}
              title={clock(at)}
              style={{ left: `${String((at / duration) * 100)}%` }}
              className="absolute top-0 grid h-11 w-6 -translate-x-1/2 cursor-grab touch-none place-items-center active:cursor-grabbing"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setHeld({ mark: i, from: e.clientX, to: null });
              }}
              onPointerMove={(e) => {
                // Unos píxeles son un toque, no un arrastre
                if (held?.mark !== i || (held.to === null && Math.abs(e.clientX - held.from) < 5))
                  return;
                setHeld({ ...held, to: under(e.clientX) });
              }}
              onPointerUp={() => {
                if (held?.to == null) onOpen(i);
                drop();
              }}
              onPointerCancel={() => setHeld(null)}
              onKeyDown={(e) => {
                const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
                if (step !== undefined) {
                  e.preventDefault();
                  onMove(i, within(at + step * (e.shiftKey ? 10 : 1)));
                } else if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpen(i);
                }
              }}
            >
              <span
                className={`border-surface block h-7 w-4 rounded-full border-2 ${m.kind === 'NOTE' ? 'bg-muted' : 'bg-brand-ink'}`}
              />
            </button>
          );
        })}
      </div>
      <input
        type="range"
        min={0}
        max={duration}
        step={1}
        value={Math.min(second, duration)}
        aria-label={t.position}
        aria-valuetext={clock(second)}
        onChange={(e) => onSeek(Number(e.target.value))}
        className="accent-brand-ink h-6 w-full"
      />
      <p className="text-muted text-[0.9375rem]">{t.timelineHint}</p>
    </div>
  );
}
