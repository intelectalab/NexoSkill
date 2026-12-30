import type { CSSProperties } from 'react';

import { useLoad } from '../ui/useLoad';
import { Loaded } from '../ui/Loaded';
import { panel, type Visit } from './api';
import { texts } from './texts';

const t = texts.visits;
const HOURS = [7, 9, 11, 13, 15, 17, 19, 21];

/** A qué hora entran sus alumnos: cada casilla son dos horas de un día de la semana. */
export function Heat({ days }: { days: number }) {
  const [list, error] = useLoad((signal) => panel.visits(days, signal), String(days));
  return (
    <Loaded value={list} error={error}>
      {(visits) => <HeatMap visits={visits} />}
    </Loaded>
  );
}

/** El dibujo, con las entradas que se le den. */
export function HeatMap({ visits }: { visits: Visit[] }) {
  const night = visits.filter((v) => v.slot < 0).reduce((sum, v) => sum + v.visits, 0);
  const shown = visits.filter((v) => v.slot >= 0);
  if (visits.length === 0) return <p className="text-muted">{t.empty}</p>;
  const peak = shown.reduce<Visit | null>((a, b) => (a && a.visits >= b.visits ? a : b), null);
  const top = peak?.visits ?? 1;
  const at = (weekday: number, slot: number) =>
    shown.find((v) => v.weekday === weekday && v.slot === slot)?.visits ?? 0;
  // El tramo con más gente en toda la semana, que es antes del que conviene avisar
  const totals = HOURS.map((_, slot) =>
    shown.filter((v) => v.slot === slot).reduce((sum, v) => sum + v.visits, 0),
  );
  const best = HOURS[totals.indexOf(Math.max(...totals))] ?? 7;
  return (
    <>
      {peak && (
        <div
          role="img"
          aria-label={t.peak(t.fullDays[peak.weekday - 1] ?? '', HOURS[peak.slot] ?? 7)}
          className="text-muted grid grid-cols-[2.125rem_repeat(8,minmax(0,1fr))] items-center gap-[3px] text-xs"
        >
          <span />
          {HOURS.map((h) => (
            <span key={h}>{h} h</span>
          ))}
          {t.days.map((day, i) => (
            <div key={day} className="contents">
              <span>{day}</span>
              {HOURS.map((h, slot) => {
                const n = at(i + 1, slot);
                return (
                  <span
                    key={h}
                    title={t.cell(day, h, n)}
                    className="heat h-[25px] rounded-[4px]"
                    style={{ '--heat': `${String(Math.round((100 * n) / top))}%` } as CSSProperties}
                  />
                );
              })}
            </div>
          ))}
        </div>
      )}
      <p className="text-muted text-[0.9375rem]">
        {peak && t.note(best)} {night > 0 && t.night(night)}
      </p>
    </>
  );
}
