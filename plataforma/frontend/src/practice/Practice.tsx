import { CalendarCheck, ChevronRight, Flame, History, RotateCcw } from 'lucide-react';
import { useState } from 'react';

import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { asApiError } from '../http';
import type { Level } from '../questions/api';
import { practice, type Topic } from './api';
import { texts } from './texts';
import { byPlace, FEW, looks, UnitBox, useStart } from './topics';

const t = texts.practice;
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function Practice() {
  const [map, error] = useLoad((signal) => practice.map(signal), 'map');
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
  const wanted = plain(search.trim());
  const shown = all.filter((x) => plain(`${x.title} ${x.unit}`).includes(wanted));

  return (
    <section className="grid gap-6">
      <header className="grid gap-1">
        <h1 className="text-4xl font-bold">{t.title}</h1>
        <p className="text-muted text-lg">{t.about}</p>
      </header>
      {error && <Notice>{error}</Notice>}
      {map === null && !error && <p role="status">{texts.loading}</p>}
      {map !== null && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <p className="border-line bg-surface flex items-center gap-3 rounded-2xl border px-4 py-3 font-semibold sm:px-5 sm:py-4">
              <Flame aria-hidden="true" className="text-brand-ink size-6 shrink-0" />
              {map.streak > 0 ? t.streak(map.streak) : t.noStreak}
            </p>
            <p className="border-line bg-surface flex items-center gap-3 rounded-2xl border px-4 py-3 font-semibold sm:px-5 sm:py-4">
              <CalendarCheck aria-hidden="true" className="text-brand-ink size-6 shrink-0" />
              {t.today(map.today)}
            </p>
            <Link
              to="/practicar/errores"
              className={`hover:border-brand-ink col-span-2 flex items-center sm:col-span-1 gap-3 rounded-2xl border px-4 py-3 font-semibold sm:px-5 sm:py-4 no-underline ${map.errors > 0 ? 'border-warn bg-warn-soft' : 'border-line bg-surface'}`}
            >
              <RotateCcw aria-hidden="true" className="text-warn size-6 shrink-0" />
              <span className="flex-1">{map.errors > 0 ? t.errors(map.errors) : t.noErrors}</span>
              <ChevronRight aria-hidden="true" className="text-muted size-5 shrink-0" />
            </Link>
          </div>
          <Link
            to="/practicar/historial"
            className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
          >
            <History aria-hidden="true" className="size-5" /> {t.history}
          </Link>
          {all.length === 0 && <p className="text-muted text-lg">{t.empty}</p>}
          {all.length > FEW && (
            <Field
              label={t.search}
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
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
      <div className="min-w-0 flex-1 basis-56">
        <h3 className="text-lg font-semibold break-words">{topic.title}</h3>
        <p className={`flex items-center gap-2 font-semibold ${ink}`}>
          <Icon aria-hidden="true" className="size-4 shrink-0" />
          {texts.states[topic.state]}
        </p>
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
      <ul className="flex gap-2">
        {topic.levels.map(({ level, state }) => {
          if (state === 'EMPTY')
            return (
              <li
                key={level}
                className="border-line text-muted grid size-12 place-items-center rounded-xl border-2 border-dashed tabular-nums"
              >
                <span aria-hidden="true">{level}</span>
                <span className="sr-only">
                  {texts.level(level)}: {t.noQuestions}
                </span>
              </li>
            );
          const { icon: LevelIcon, box } = looks[state];
          return (
            <li key={level}>
              <button
                type="button"
                disabled={busy}
                aria-label={`${topic.title}, ${texts.level(level).toLowerCase()}: ${texts.states[state].toLowerCase()}`}
                onClick={() => onStart(level)}
                className={`hover:border-ink grid size-12 content-center justify-items-center rounded-xl border-2 leading-none font-bold tabular-nums ${box}`}
              >
                {level}
                {state !== 'NONE' && <LevelIcon aria-hidden="true" className="mt-1 size-3.5" />}
              </button>
            </li>
          );
        })}
      </ul>
    </li>
  );
}
