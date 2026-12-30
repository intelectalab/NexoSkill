import { Empty } from '../ui/Empty';
import { useState } from 'react';

import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { type LearningMap, practice, type State } from './api';
import { Parts } from './place';
import { texts } from './texts';
import { isAbout, LevelButtons, looks, TopicFacts, useStart } from './topics';

const t = texts.course;
type Source = keyof typeof t.sources;

/** «Practicar» dentro del curso: sus temas y los del banco general, cada uno con sus cinco niveles. */
export function CourseTopics({ course }: { course: string }) {
  const [map, error] = useLoad((signal) => practice.map(course, signal), course);
  return (
    <section className="grid gap-5">
      <Parts part="topics" pending={map?.errors ?? 0} />
      <Loaded value={map} error={error}>
        {(now) => <Topics map={now} />}
      </Loaded>
    </section>
  );
}

function Topics({ map }: { map: LearningMap }) {
  const { start, busy, message } = useStart();
  const [search, setSearch] = useState('');
  const own = map.topics.filter((topic) => topic.course !== null);
  const general = map.topics.filter((topic) => topic.course === null);
  const [source, setSource] = useState<Source>(own.length > 0 ? 'own' : 'general');
  // Al buscar no importa de dónde sale: se mira en todos
  const wanted = search.trim();
  const shown =
    wanted === ''
      ? source === 'own'
        ? own
        : general
      : map.topics.filter((x) => isAbout(x, wanted));
  const going = shown.some((topic) => topic.levels.some((l) => l.state === 'STARTED'));
  const legend: State[] = ['MASTERED', 'REVIEW', ...(going ? (['STARTED'] as const) : []), 'NONE'];

  if (map.topics.length === 0) return <Empty>{texts.practice.empty}</Empty>;
  return (
    <>
      <div>
        <h2 className="text-xl font-bold">{t.title}</h2>
        <p>{t.about}</p>
      </div>
      {wanted === '' && own.length > 0 && general.length > 0 && (
        <div role="group" aria-label={t.source} className="flex flex-wrap gap-2.5">
          {(Object.keys(t.sources) as Source[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={source === key}
              onClick={() => setSource(key)}
              className="bg-soft hover:brightness-95 aria-pressed:bg-hero aria-pressed:text-hero-ink rounded-button min-h-11 px-4 font-semibold"
            >
              {t.sources[key]}
            </button>
          ))}
        </div>
      )}
      <Field
        label={texts.practice.search}
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <ul aria-label={t.legend} className="flex flex-wrap gap-x-5 gap-y-2">
        {legend.map((state) => {
          const { icon: Icon, box } = looks[state];
          return (
            <li key={state} className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={`grid size-6 place-items-center rounded-md border ${box}`}
              >
                {state !== 'NONE' && <Icon className="size-3.5" />}
              </span>
              {texts.states[state]}
            </li>
          );
        })}
      </ul>
      {message && (
        <div className="sticky top-2 z-10">
          <Notice>{message}</Notice>
        </div>
      )}
      {shown.length === 0 ? (
        <p role="status" className="text-muted text-lg">
          {texts.practice.noResults}
        </p>
      ) : (
        <ul className="grid gap-2.5">
          {shown.map((topic) => (
            <li
              key={topic.id}
              className="border-line bg-surface grid items-center gap-x-6 gap-y-3 rounded-2xl border px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto_8rem]"
            >
              <div className="min-w-0 leading-tight">
                <h3 className="text-lg font-bold break-words">{topic.title}</h3>
                <p className="text-muted break-words">
                  {topic.unit} · {t.sofar(topic.mastered, topic.total)}
                </p>
                <TopicFacts topic={topic} />
              </div>
              <LevelButtons topic={topic} busy={busy} onStart={(level) => start(topic.id, level)} />
              <Button
                className="justify-self-start sm:justify-self-end"
                disabled={busy}
                onClick={() => start(topic.id, topic.next)}
              >
                {topic.state === 'NONE' ? t.start : t.go}
                <span className="sr-only">: {topic.title}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
