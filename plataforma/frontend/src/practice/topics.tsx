import { Check, Circle, type LucideIcon, Play, RotateCcw } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { asApiError } from '../http';
import type { Level } from '../questions/api';
import { navigate } from '../router';
import { finds } from '../ui/finds';
import { Link } from '../ui/Link';
import { practice, type State, type Topic } from './api';
import { usePlace } from './place';
import { texts } from './texts';

/** Cómo se ve cada estado. El color nunca va solo: lo acompañan su icono y su nombre. */
export const looks: Record<State, { icon: LucideIcon; ink: string; box: string }> = {
  NONE: { icon: Circle, ink: 'text-muted', box: 'border-muted bg-surface text-muted' },
  STARTED: {
    icon: Play,
    ink: 'text-brand-ink',
    box: 'border-brand-ink bg-surface text-brand-ink',
  },
  REVIEW: { icon: RotateCcw, ink: 'text-warn', box: 'border-warn bg-warn-soft text-warn' },
  MASTERED: { icon: Check, ink: 'text-ok', box: 'border-ok bg-ok-soft text-ok' },
};

export interface Unit {
  key: string;
  title: string;
  topics: Topic[];
}
export interface Place {
  title: string;
  units: Unit[];
}

/** Junta los temas por curso y unidad, sin cambiar el orden que manda el servidor. */
export function byPlace(topics: Topic[]): Place[] {
  const places: Place[] = [];
  for (const topic of topics) {
    const title = topic.course ?? (topic.mine ? texts.places.added : texts.places.other);
    let place = places.at(-1);
    if (place?.title !== title) places.push((place = { title, units: [] }));
    let unit = place.units.at(-1);
    if (unit?.title !== topic.unit)
      place.units.push((unit = { key: topic.id, title: topic.unit, topics: [] }));
    unit.topics.push(topic);
  }
  return places;
}

/** Con pocos temas se ve todo; con muchos, cada unidad se abre al tocarla. */
export const FEW = 12;

export function UnitBox({
  unit,
  open,
  children,
}: {
  unit: Unit;
  open: boolean;
  children: ReactNode;
}) {
  const done = unit.topics.filter((t) => t.state === 'MASTERED').length;
  return (
    <details open={open} className="border-line border-t last:border-b">
      <summary className="hover:bg-soft min-h-14 cursor-pointer px-2 py-4">
        <span className="text-lg font-bold break-words">{unit.title}</span>{' '}
        <span className="text-muted tabular-nums">
          · {texts.mastered(done, unit.topics.length)}
        </span>
      </summary>
      {children}
    </details>
  );
}

/** El tema tiene esa palabra, sin importar tildes, mayúsculas ni una letra cambiada. */
export const isAbout = (topic: Topic, search: string) =>
  finds(`${topic.title} ${topic.unit}`, search);

/** Cuántas preguntas tiene, en qué niveles y de dónde sale; y, si no sabe por dónde empezar, su prueba de nivel. */
export function TopicFacts({ topic, added = topic.added }: { topic: Topic; added?: boolean }) {
  const { base } = usePlace();
  const t = texts.practice;
  const levels = topic.levels.filter((l) => l.state !== 'EMPTY').map((l) => l.level);
  const from =
    topic.course !== null ? t.from.course(topic.course) : added ? t.from.added : t.from.general;
  return (
    <>
      <p className="text-muted text-[0.9375rem] break-words">
        {topic.questions !== undefined && `${t.has(topic.questions, levels)} · `}
        {from}
      </p>
      {topic.proposed && <p className="text-[0.9375rem]">{t.proposed(topic.proposed)}</p>}
      {topic.test && (
        <Link
          to={`${base}/nivel/${topic.id}`}
          aria-label={t.testOf(topic.title)}
          className="text-brand-ink mr-5 inline-flex min-h-11 items-center font-semibold underline"
        >
          {t.test}
        </Link>
      )}
    </>
  );
}

/** Los cinco niveles de un tema. El que no tiene preguntas se ve, pero no se toca. */
export function LevelButtons({
  topic,
  busy,
  onStart,
}: {
  topic: Topic;
  busy: boolean;
  onStart: (level: Level) => void;
}) {
  return (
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
                {texts.level(level)}: {texts.practice.noQuestions}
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
  );
}

/** Empieza una práctica, o sigue la que quedó a medias, y la abre. */
export function useStart() {
  const { base, course } = usePlace();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const open = async (begin: () => Promise<{ id: string }>) => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      navigate(`${base}/sesion/${(await begin()).id}`);
    } catch (e) {
      setMessage(asApiError(e).message);
    }
    setBusy(false);
  };
  return {
    busy,
    message,
    start: (topic: string, level: Level) => void open(() => practice.start(topic, level)),
    drill: () => void open(() => practice.drill(course)),
  };
}
