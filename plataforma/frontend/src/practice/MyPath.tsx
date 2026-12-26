import type { CSSProperties } from 'react';

import { Button } from '../ui/Button';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { practice, type Topic } from './api';
import { Parts } from './place';
import { texts } from './texts';
import { byPlace, FEW, looks, UnitBox, useStart } from './topics';

const t = texts.path;
const COLUMNS = 3;

export function MyPath({ title }: { title: string }) {
  const [map, error] = useLoad((signal) => practice.map(null, signal), 'map');
  const { start, busy, message } = useStart();
  const mine = map?.topics.filter((topic) => topic.mine) ?? [];
  const current = mine.find((topic) => topic.id === map?.current);

  return (
    <section className="grid gap-8">
      <header className="grid gap-1">
        <h1 className="text-4xl font-bold">{title}</h1>
        {mine.length > 0 && <p className="text-muted text-lg">{t.about}</p>}
      </header>
      <Parts part="topics" pending={map?.errors ?? 0} />
      {error && <Notice>{error}</Notice>}
      {message && <Notice>{message}</Notice>}
      {map === null && !error && <p role="status">{texts.loading}</p>}

      {map !== null && mine.length === 0 && (
        <div className="grid gap-2">
          <p className="text-lg font-semibold">{t.empty}</p>
          <p className="text-muted">{t.emptyDetail}</p>
        </div>
      )}
      {mine.length > 0 && !current && <p className="text-ok text-lg font-semibold">{t.done}</p>}
      {current && (
        <section
          aria-label={t.here}
          className="border-line bg-surface flex flex-wrap items-center justify-between gap-6 rounded-2xl border p-6 sm:p-8"
        >
          <div>
            <p>{t.here}</p>
            <p className="font-display text-4xl leading-tight font-bold break-words">
              {current.title}
            </p>
            <p className="text-muted">{current.unit}</p>
          </div>
          <Button disabled={busy} onClick={() => start(current.id, current.next)}>
            {t.go(current.next)}
          </Button>
        </section>
      )}

      {byPlace(mine).map((place) => (
        <section key={place.units[0]?.key} className="grid gap-3">
          <h2 className="text-2xl font-bold break-words">{place.title}</h2>
          {place.units.map((unit) => (
            <UnitBox
              key={unit.key}
              unit={unit}
              open={mine.length <= FEW || unit.topics.some((topic) => topic.id === current?.id)}
            >
              <ol className="grid gap-6 px-2 pt-2 pb-6 md:grid-cols-3 md:gap-8">
                {unit.topics.map((topic, i) => (
                  <Step
                    key={topic.id}
                    topic={topic}
                    at={i}
                    last={i === unit.topics.length - 1}
                    current={topic.id === current?.id}
                    onGo={() => start(topic.id, topic.next)}
                  />
                ))}
              </ol>
            </UnitBox>
          ))}
        </section>
      ))}
      {map !== null && (
        <Link to="/mi-ruta/temas" className="text-brand-ink justify-self-start py-2 font-semibold">
          {t.addMore}
        </Link>
      )}
    </section>
  );
}

/** Un tema del camino. En pantallas anchas va en zigzag: una fila a la derecha y la otra de vuelta. */
function Step({
  topic,
  at,
  last,
  current,
  onGo,
}: {
  topic: Topic;
  at: number;
  last: boolean;
  current: boolean;
  onGo: () => void;
}) {
  const { icon: Icon, ink, box } = looks[topic.state];
  const row = Math.floor(at / COLUMNS);
  const back = row % 2 === 1;
  const place = at % COLUMNS;
  const turn = place === COLUMNS - 1;
  const across = `md:top-1/2 md:h-1.5 md:w-8 md:translate-x-0 md:-translate-y-1/2 ${back ? 'md:right-full md:left-auto' : 'md:left-full'}`;

  return (
    <li
      className="relative grid md:[grid-column:var(--column)] md:[grid-row:var(--row)]"
      style={{ '--column': back ? COLUMNS - place : place + 1, '--row': row + 1 } as CSSProperties}
    >
      <button
        type="button"
        onClick={onGo}
        aria-current={current ? 'step' : undefined}
        className={`aria-[current=step]:outline-brand-ink grid justify-items-center gap-1 rounded-2xl border-2 p-4 text-center hover:brightness-95 aria-[current=step]:outline-3 aria-[current=step]:outline-offset-2 ${box}`}
      >
        <Icon aria-hidden="true" className="size-7" />
        <span className="text-ink font-bold break-words hyphens-auto">{topic.title}</span>{' '}
        <span className={`font-semibold ${ink}`}>{texts.states[topic.state]}</span>{' '}
        <span className="text-ink text-[15px] tabular-nums">
          {t.levels(topic.mastered, topic.total)}
        </span>
        <span className="sr-only">. {t.go(topic.next)}</span>
      </button>
      {!last && (
        <span
          aria-hidden="true"
          className={`absolute top-full left-1/2 h-6 w-1.5 -translate-x-1/2 ${turn ? 'md:h-8' : across} ${topic.state === 'MASTERED' ? 'bg-ok' : 'bg-line'}`}
        />
      )}
    </li>
  );
}
