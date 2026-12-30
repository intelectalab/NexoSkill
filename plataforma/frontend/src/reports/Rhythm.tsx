import { useState } from 'react';

import { TrendChart } from '../panel/Chart';
import { HeatMap } from '../panel/Heat';
import { Loaded } from '../ui/Loaded';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSay } from '../template';
import { reports } from './api';
import { texts } from './texts';

const t = texts.rhythm;

/** Cuánto terminan por semana y a qué hora entran. */
export function Rhythm({ courseId }: { courseId: string }) {
  const [days, setDays] = useState('90');
  const [data, error] = useLoad(
    (signal) => reports.grades(courseId, '', Number(days), signal),
    days,
  );
  const say = useSay();
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-2xl font-bold">{t.title}</h2>
        <Select
          label={t.period}
          options={t.periods}
          value={days}
          onChange={(e) => setDays(e.target.value)}
        />
      </header>
      <Loaded value={data} error={error}>
        {({ finished, visits }) => (
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <div className="border-line bg-surface grid min-w-0 gap-3 rounded-2xl border p-4">
              <h3 className="text-lg font-bold">{t.finished}</h3>
              <TrendChart name={t.finished} trend={finished} show={String} />
            </div>
            <div className="border-line bg-surface grid min-w-0 gap-3 rounded-2xl border p-4">
              <h3 className="text-lg font-bold">{say(t.visits)}</h3>
              <HeatMap visits={visits} />
            </div>
          </div>
        )}
      </Loaded>
    </section>
  );
}
