import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { plainDay, shortDay } from '../dates';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { agenda } from './api';
import { byDay } from './days';
import { EntryRow } from './EntryRow';
import { texts } from './texts';

const t = texts.soon;
const WEEK = 7 * 24 * 60 * 60 * 1000;

/** Lo de esta semana que todavía falta, para el inicio. */
export function ComingUp() {
  const [now] = useState(() => new Date());
  const [entries, error] = useLoad(
    (signal) => agenda.between(now, new Date(now.getTime() + WEEK), signal),
    'soon',
  );
  return (
    <section className="grid content-start gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-2xl font-bold">{t.title}</h2>
        <Link to="/calendario" className="text-brand-ink font-semibold">
          {t.more}
        </Link>
      </div>
      <Loaded value={entries} error={error}>
        {(all) => {
          const days = [...byDay(all.filter((e) => !e.done && !e.cancelled))];
          if (days.length === 0) return <Empty>{t.empty}</Empty>;
          return (
            <div className="divide-line border-line divide-y border-t">
              {days.map(([key, list]) => (
                <section key={key} className="grid grid-cols-[5.25rem_1fr] gap-x-3 py-3">
                  <h3 className="text-lg leading-snug font-bold">
                    <span aria-hidden="true">{shortDay(key, now)}</span>
                    <span className="sr-only">{plainDay(key)}</span>
                  </h3>
                  <ul className="grid gap-3">
                    {list.map((e) => (
                      <EntryRow key={e.id} entry={e} plain />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          );
        }}
      </Loaded>
    </section>
  );
}
