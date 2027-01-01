import { ArrowLeft } from 'lucide-react';
import { PageTitle } from '../ui/PageTitle';
import { type ReactNode, useState } from 'react';

import { learn } from '../courses/api';
import type { Difficulty, MyCourse } from '../courses/api';
import { within } from '../courses/areas';
import { CourseArt } from '../courses/CourseArt';
import { cardGrid } from '../courses/facts';
import { texts as courseTexts } from '../courses/texts';
import { useSay } from '../template';
import { Bar } from '../ui/Bar';
import { Field } from '../ui/Field';
import { finds } from '../ui/finds';
import { Link } from '../ui/Link';
import { useLoad } from '../ui/useLoad';
import { type Catalog, type CatalogCourse, type LevelState, levelTest } from './api';
import { texts } from './texts';

const t = texts.explore;
const LEVELS: Difficulty[] = ['BASIC', 'MIDDLE', 'ADVANCED'];
/** Con pocos cursos se ve todo de una vez. */
const FEW = 4;

export const areaPath = (category: string) => `/catalogo/area/${encodeURIComponent(category)}`;
export const testPath = (category: string) => `/catalogo/nivel/${encodeURIComponent(category)}`;

/** Los cursos de una categoría y de las que tiene dentro. */
const coursesIn = (courses: CatalogCourse[], order: Area[], name: string) => {
  const names = within(order, name);
  return courses.filter((c) => c.category != null && names.includes(c.category));
};

/** Las principales que tienen algún curso, suyo o de las de adentro, en el orden que eligió la institución. */
const areasOf = (courses: CatalogCourse[], order: Area[]) => {
  const at = (name: string) => {
    const i = order.findIndex((a) => a.name === name);
    return i === -1 ? order.length : i;
  };
  const main = (name: string) => order.find((a) => a.name === name)?.parent ?? name;
  return [...new Set(courses.flatMap((c) => (c.category == null ? [] : [main(c.category)])))].sort(
    (a, b) => at(a) - at(b),
  );
};
type Area = NonNullable<Catalog['areas']>[number];

/** Los cursos en venta: primero por categoría, con su dibujo; dentro, por nivel. */
export function Explore({
  courses,
  area,
  order,
  card,
}: {
  courses: CatalogCourse[];
  order: Area[];
  /** La categoría abierta. */
  area: string | null;
  card: (course: CatalogCourse) => ReactNode;
}) {
  const say = useSay();
  const [search, setSearch] = useState('');
  const areas = areasOf(courses, order);
  // Con una sola categoría no hay nada que elegir
  const byArea = area === null && areas.length > 1 && search.trim() === '';
  const inside = area === null ? courses : coursesIn(courses, order, area);
  /** Las de adentro que tienen algo, para ir derecho a una. */
  const subs = order.filter(
    (a) => area !== null && a.parent === area && inside.some((c) => c.category === a.name),
  );
  const mother = order.find((a) => a.name === area)?.parent;
  const found = inside.filter((c) =>
    finds([c.title, c.category ?? '', c.summary ?? '', c.goals ?? ''].join(' '), search),
  );
  const loose = courses.filter((c) => c.category == null);
  return (
    <>
      {area !== null && (
        <div className="grid gap-2">
          <Link
            to={mother ? areaPath(mother) : '/catalogo'}
            className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
          >
            <ArrowLeft aria-hidden="true" className="size-5" /> {mother ?? t.back}
          </Link>
          <PageTitle>{area}</PageTitle>
          {subs.length > 0 && (
            <ul className="flex flex-wrap gap-2.5">
              {subs.map((a) => (
                <li key={a.name}>
                  <Link
                    to={areaPath(a.name)}
                    className="bg-soft rounded-button inline-flex min-h-11 items-center px-4 font-semibold no-underline hover:brightness-95"
                  >
                    {a.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {courses.length > FEW && (
        <div className="max-w-xl">
          <Field
            label={say(t.search)}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      )}
      {byArea ? (
        <>
          <Areas courses={courses} areas={areas} order={order} />
          {loose.length > 0 && (
            <section className="grid gap-3">
              <h2 className="text-2xl font-bold">{say(t.loose)}</h2>
              <ul className="grid gap-4 sm:grid-cols-2">{loose.map(card)}</ul>
            </section>
          )}
        </>
      ) : found.length === 0 ? (
        <p role="status" className="text-lg">
          {say(t.nothing(search.trim()))}
        </p>
      ) : (
        <ByLevel
          key={area ?? ''}
          courses={found}
          area={area ?? (areas.length === 1 && loose.length === 0 ? (areas[0] ?? null) : null)}
          card={card}
        />
      )}
    </>
  );
}

function Areas({
  courses,
  areas,
  order,
}: {
  courses: CatalogCourse[];
  areas: string[];
  order: Area[];
}) {
  const say = useSay();
  // Sin su avance las categorías igual se muestran
  const [mine] = useLoad(learn.list, 'mis-cursos');
  return (
    <section className="grid gap-3">
      <h2 className="text-2xl font-bold">{t.areas}</h2>
      <ul className={cardGrid}>
        {areas.map((name) => {
          const list = coursesIn(courses, order, name);
          const first = list[0];
          const drawing = order.find((a) => a.name === name)?.drawing;
          const taking = (mine ?? []).filter((c: MyCourse) => list.some((x) => x.id === c.id));
          const progress = Math.round(
            taking.reduce((sum, c) => sum + c.progress, 0) / Math.max(1, taking.length),
          );
          return (
            <li key={name}>
              <Link
                to={areaPath(name)}
                className="border-line bg-surface hover:border-brand grid h-full content-start gap-2 overflow-hidden rounded-2xl border-2 no-underline"
              >
                {first && (
                  <CourseArt course={drawing ? { ...first, cover: null, drawing } : first} />
                )}
                <span className="grid gap-1.5 px-5 pt-2 pb-5">
                  <span className="text-xl font-bold break-words">{name}</span>
                  <span className="text-muted">{say(t.count(list.length))}</span>
                  {taking.length > 0 && (
                    <>
                      <Bar label={t.progress(name)} value={progress} max={100} />
                      <span className="text-[0.9375rem]">{t.sofar(progress, taking.length)}</span>
                    </>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ByLevel({
  courses,
  area,
  card,
}: {
  courses: CatalogCourse[];
  /** Si todos son de una categoría, se puede medir en ella por dónde empezar. */
  area: string | null;
  card: (course: CatalogCourse) => ReactNode;
}) {
  const say = useSay();
  const [test] = useLoad(
    (signal) =>
      area === null ? Promise.resolve<LevelState | null>(null) : levelTest.state(area, signal),
    area ?? '',
  );
  const [picked, setPicked] = useState<Difficulty | '' | null>(null);
  const levels = LEVELS.filter((level) => courses.some((c) => c.difficulty === level));
  const proposed = test?.last && levels.includes(test.last.difficulty) ? test.last.difficulty : '';
  const wanted = picked ?? proposed;
  const level = wanted !== '' && levels.includes(wanted) ? wanted : '';
  const shown = level === '' ? courses : courses.filter((c) => c.difficulty === level);
  const order = (c: CatalogCourse) => (c.difficulty ? LEVELS.indexOf(c.difficulty) : LEVELS.length);
  return (
    <>
      {area !== null && test && (test.ready || test.last) && (
        <div className="bg-soft flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-2xl p-5">
          <div className="min-w-0 flex-1 basis-64">
            <p className="text-lg font-bold">
              {test.last ? t.result(courseTexts.card.difficulties[test.last.difficulty]) : t.unsure}
            </p>
            <p>{say(test.last ? t.guide : t.fiveQuestions)}</p>
          </div>
          {test.ready && test.again_on === null && (
            <Link
              to={testPath(area)}
              className="rounded-button border-line bg-surface hover:bg-chip inline-flex min-h-11 items-center border px-5 font-semibold no-underline"
            >
              {test.last ? t.repeat : t.find}
            </Link>
          )}
        </div>
      )}
      {levels.length > 1 && (
        <div role="group" aria-label={t.level} className="flex flex-wrap gap-2.5">
          {(['', ...levels] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={level === key}
              onClick={() => setPicked(key)}
              className="bg-soft aria-pressed:bg-hero aria-pressed:text-hero-ink rounded-button min-h-11 px-4 font-semibold hover:brightness-95"
            >
              {key === '' ? t.all : courseTexts.card.difficulties[key]}
            </button>
          ))}
        </div>
      )}
      <ul className="grid gap-4 sm:grid-cols-2">
        {[...shown].sort((a, b) => order(a) - order(b)).map(card)}
      </ul>
    </>
  );
}
