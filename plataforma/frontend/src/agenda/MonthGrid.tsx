import { useState } from 'react';

import { plainDay } from '../dates';
import type { Entry } from './api';
import { dayKey } from './days';
import { EntryChip } from './EntryChip';
import { paint } from './look';
import { texts } from './texts';

const t = texts.calendar;
const FIT = 3;

/** El mes, o una semana, en siete columnas. En el teléfono quedan los puntos y lo del día se lee debajo. */
export function MonthGrid({
  cells,
  month,
  days,
  day,
  today,
  onDay,
  onCreate,
  onOpen,
  onMove,
}: {
  cells: Date[];
  /** Los días de otro mes no se muestran. Null: es una semana. */
  month: number | null;
  days: Map<string, Entry[]>;
  day: string | null;
  today: string;
  onDay: (day: string) => void;
  /** Null si no puede crear. */
  onCreate: ((day: string) => void) | null;
  onOpen: (entry: Entry) => void;
  onMove: (entry: Entry, day: string) => void;
}) {
  const [dragged, setDragged] = useState<Entry | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const fit = month === null ? Infinity : FIT;
  return (
    <div className="border-line bg-line grid grid-cols-7 gap-px overflow-hidden rounded-2xl border">
      {t.days.map((d) => (
        <span
          key={d}
          aria-hidden="true"
          className="bg-soft text-muted px-1 py-2 text-center text-[0.8125rem] font-semibold md:px-2 md:text-left"
        >
          {d}
        </span>
      ))}
      {cells.map((d) => {
        const k = dayKey(d);
        const list = days.get(k) ?? [];
        if (month !== null && d.getMonth() !== month) return <span key={k} className="bg-page" />;
        return (
          // Tocar el espacio vacío crea ahí; con el teclado se llega por el número del día
          <div
            key={k}
            onClick={() => onCreate?.(k)}
            onDragOver={(e) => {
              if (dragged === null) return;
              e.preventDefault();
              setOver(k);
            }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => {
              e.preventDefault();
              if (dragged !== null && dayKey(new Date(dragged.at)) !== k) onMove(dragged, k);
              setDragged(null);
              setOver(null);
            }}
            className={`relative grid min-h-14 min-w-0 content-start gap-1 p-1 md:p-1.5 ${
              month === null ? 'md:min-h-80' : 'md:min-h-28'
            } ${over === k ? 'bg-soft' : 'bg-surface'} ${onCreate ? 'md:cursor-pointer' : ''}`}
          >
            <button
              type="button"
              aria-pressed={day === k}
              aria-current={k === today ? 'date' : undefined}
              aria-label={t.dayLabel(plainDay(k), list.length)}
              onClick={(e) => {
                e.stopPropagation();
                onDay(k);
              }}
              className={`grid place-items-center content-center gap-1 rounded-lg font-semibold tabular-nums max-md:absolute max-md:inset-0 md:size-8 md:justify-self-start ${
                day === k
                  ? 'bg-brand text-on-brand'
                  : k === today
                    ? 'border-brand-ink border-2'
                    : 'hover:bg-soft'
              }`}
            >
              {d.getDate()}
              <span aria-hidden="true" className="flex h-1.5 gap-0.5 md:hidden">
                {[...new Set(list.map((e) => e.group))].slice(0, 4).map((g) => (
                  <span key={g} className={`ring-muted size-1.5 rounded-full ring-1 ${paint[g]}`} />
                ))}
              </span>
            </button>
            <ul className="hidden min-w-0 gap-1 md:grid">
              {list.slice(0, list.length > fit ? fit - 1 : fit).map((e) => (
                <li key={e.id} className="grid min-w-0">
                  <EntryChip entry={e} onOpen={() => onOpen(e)} onDrag={setDragged} />
                </li>
              ))}
              {list.length > fit && (
                <li>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDay(k);
                    }}
                    className="text-brand-ink hover:bg-soft w-full rounded-md px-1.5 py-1 text-left text-[0.8125rem] font-semibold"
                  >
                    {t.more(list.length - fit + 1)}
                  </button>
                </li>
              )}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
