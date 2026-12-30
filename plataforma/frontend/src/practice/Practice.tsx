import { Empty } from '../ui/Empty';
import { ChevronRight } from 'lucide-react';
import { PageNote, PageTitle } from '../ui/PageTitle';
import { useState } from 'react';

import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { asApiError } from '../http';
import type { Level } from '../questions/api';
import { practice, type Topic } from './api';
import { texts } from './texts';
import { Back } from './place';
import {
  byPlace,
  FEW,
  isAbout,
  LevelButtons,
  looks,
  TopicFacts,
  UnitBox,
  useStart,
} from './topics';

const t = texts.practice;

export function Practice() {
  const [map, error] = useLoad((signal) => practice.map(null, signal), 'map');
  const { start, busy, message } = useStart();
  const [search, setSearch] = useState('');
  // Lo que agregó o quitó aquí. El tema no cambia de lugar en la lista hasta volver a entrar
  const [added, setAdded] = useState<Record<string, boolean>>({});
  const [problem, setProblem] = useState<string | null>(null);

  const toggle = async (topic: Topic, add: boolean) => {
    setProblem(null);
    try {
      await (add ? practice.add(topic.id) : practice.remove(topic.id));
      setAdded((a) => ({ ...a, [topic.id]: add }));
    } catch (e) {
      setProblem(asApiError(e).message);
    }
  };

  const all = map?.topics ?? [];
  const wanted = search.trim();
  const shown = all.filter((x) => isAbout(x, wanted));

  return (
    <section className="grid gap-6">
      <Back to="/mi-ruta">{texts.session.toPath}</Back>
      <header className="grid gap-1">
        <PageTitle>{t.all}</PageTitle>
        <PageNote>{t.about}</PageNote>
      </header>
      {error && <Notice>{error}</Notice>}
      {map === null && !error && <p role="status">{texts.loading}</p>}
      {map !== null && (
        <>
          <div className="sheet divide-line divide-y">
            <p className="flex flex-wrap gap-x-8 gap-y-1 py-3 text-lg">
              <span className={map.streak.weeks + map.streak.days > 0 ? 'font-bold' : 'text-muted'}>
                {t.streak(map.streak)}
              </span>
              <span>{t.today(map.today)}</span>
            </p>
            <Link
              to="/mi-ruta/errores"
              className={`hover:bg-soft flex min-h-14 items-center gap-3 py-2 text-lg no-underline ${map.errors > 0 ? 'text-warn font-bold' : 'text-muted'}`}
            >
              <span className="flex-1">{map.errors > 0 ? t.errors(map.errors) : t.noErrors}</span>
              <ChevronRight aria-hidden="true" className="text-muted size-5 shrink-0" />
            </Link>
            <Link
              to="/mi-ruta/historial"
              className="hover:bg-soft flex min-h-14 items-center gap-3 py-2 text-lg no-underline"
            >
              <span className="flex-1">{t.history}</span>
              <ChevronRight aria-hidden="true" className="text-muted size-5 shrink-0" />
            </Link>
          </div>
          {all.length === 0 && <Empty>{t.empty}</Empty>}
          {all.length > 0 && (
            <Field
              label={t.search}
              hint={t.searchHint}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          )}
          {all.length > 0 && shown.length === 0 && (
            <p role="status" className="text-muted text-lg">
              {t.noResults}
            </p>
          )}
        </>
      )}
      {(message ?? problem) && (
        <div className="sticky top-2 z-10">
          <Notice>{message ?? problem}</Notice>
        </div>
      )}

      {byPlace(shown).map((place) => (
        <section key={place.units[0]?.key} className="grid gap-3">
          <h2 className="text-2xl font-bold break-words">{place.title}</h2>
          {place.units.map((unit) => (
            <UnitBox
              key={unit.key}
              unit={unit}
              open={
                all.length <= FEW ||
                wanted !== '' ||
                unit.topics.some((topic) => topic.id === map?.current)
              }
            >
              <ul className="divide-line border-line divide-y border-t">
                {unit.topics.map((topic) => (
                  <Row
                    key={topic.id}
                    topic={topic}
                    added={added[topic.id] ?? topic.added}
                    busy={busy}
                    onStart={(level) => start(topic.id, level)}
                    onToggle={(add) => void toggle(topic, add)}
                  />
                ))}
              </ul>
            </UnitBox>
          ))}
        </section>
      ))}
    </section>
  );
}

function Row({
  topic,
  added,
  busy,
  onStart,
  onToggle,
}: {
  topic: Topic;
  added: boolean;
  busy: boolean;
  onStart: (level: Level) => void;
  onToggle: (add: boolean) => void;
}) {
  const { icon: Icon, ink } = looks[topic.state];
  const action = added ? t.remove : t.add;
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-2 py-4">
      <div className="min-w-0 flex-1 basis-56">
        <h3 className="text-lg font-semibold break-words">{topic.title}</h3>
        <p className={`flex items-center gap-2 font-semibold ${ink}`}>
          <Icon aria-hidden="true" className="size-4 shrink-0" />
          {texts.states[topic.state]}
        </p>
        <TopicFacts topic={topic} added={added} />
        {(topic.added || !topic.mine) && (
          <button
            type="button"
            aria-label={t.of(action, topic.title)}
            onClick={() => onToggle(!added)}
            className="text-brand-ink min-h-11 font-semibold underline"
          >
            {action}
          </button>
        )}
      </div>
      <LevelButtons topic={topic} busy={busy} onStart={onStart} />
    </li>
  );
}
