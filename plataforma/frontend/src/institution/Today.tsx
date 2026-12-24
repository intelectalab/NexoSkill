import { useContext, useLayoutEffect, useRef } from 'react';

import { minutes, weekdayOf } from '../agenda/lanes';
import type { Block } from '../agenda/schedule';
import { colorOf } from '../courses/world';
import type { ItemType, WorldLook } from '../courses/api';
import type { Scene } from '../questions/board/draft';
import { SceneView } from '../questions/board/SceneView';
import { say, TemplateContext } from '../template';
import { Link } from '../ui/Link';
import { texts } from './texts';

const t = texts.studentHome;

export type HomeCourse = WorldLook & {
  id: string;
  title: string;
  cover?: Scene | null;
  progress: number;
  next: { id: string; title: string; type: ItemType } | null;
};

const running = (b: Block, now: Date) => {
  const at = now.getHours() * 60 + now.getMinutes();
  return minutes(b.starts) <= at && at < minutes(b.ends);
};
export const todays = (blocks: Block[], now: Date) =>
  blocks
    .filter((b) => b.weekday === weekdayOf(now))
    .sort((a, b) => minutes(a.starts) - minutes(b.starts));

/** Con qué sigue: lo de la clase que está ahora; si no, el curso que le toca en su ruta o lo primero que le falta. */
export function toFollow(
  courses: HomeCourse[],
  blocks: Block[],
  now: Date,
  inPath: string | null = null,
) {
  const open = courses.filter((c) => c.next !== null);
  const here = blocks.find((b) => running(b, now))?.course_id;
  return open.find((c) => c.id === here) ?? open.find((c) => c.id === inPath) ?? open[0] ?? null;
}

/** El día del alumno en una hoja: su horario y lo que sigue. */
export function Today({
  courses,
  blocks,
  now,
  sells,
  inPath,
}: {
  courses: HomeCourse[];
  blocks: Block[];
  now: Date;
  sells: boolean;
  /** El curso que le toca en la ruta que sigue. */
  inPath: string | null;
}) {
  const template = useContext(TemplateContext);
  const course = toFollow(courses, blocks, now, inPath);
  const none = courses.length === 0;
  const done = !none && courses.every((c) => c.progress === 100);
  return (
    <section
      aria-label={t.next}
      className={`bg-surface border-line grid overflow-hidden rounded-2xl border ${blocks.length > 0 ? 'md:grid-cols-[11rem_1fr]' : ''}`}
    >
      {blocks.length > 0 && <Hours blocks={blocks} courses={courses} now={now} />}
      {course?.next ? (
        <div className="grid items-center gap-x-8 gap-y-6 p-6 sm:grid-cols-[1fr_auto] sm:p-8">
          <div className="grid justify-items-start gap-2">
            <p className="break-words">{course.title}</p>
            <h2 className="text-4xl leading-none font-bold text-balance break-words">
              {course.next.title}
            </h2>
            <p className="text-muted">
              {say(template, course.progress === 0 ? t.untouched : t.sofar(course.progress))}
            </p>
            <Link
              to={`/cursos/${course.id}/${course.next.id}`}
              className="bg-brand text-on-brand rounded-button mt-3 inline-flex min-h-12 items-center px-6 font-bold no-underline hover:brightness-110"
            >
              {course.progress === 0 ? t.start : t.go}
            </Link>
          </div>
          <span aria-hidden="true" className="hidden w-52 sm:block">
            {course.cover ? (
              <SceneView scene={course.cover} wide />
            ) : (
              <Sketch type={course.next.type} />
            )}
          </span>
        </div>
      ) : (
        <div className="grid content-center justify-items-start gap-2 p-6 sm:p-8">
          <h2 className="text-3xl leading-tight font-bold text-balance">
            {say(
              template,
              none ? (sells ? t.pickOne : t.noCourses) : done ? t.finished : t.waiting,
            )}
          </h2>
          <p className="text-muted">
            {say(template, none ? (sells ? t.pickDetail : t.noCoursesDetail) : t.review)}
          </p>
          {(sells || !none) && (
            <Link
              to={none ? '/catalogo' : '/cursos'}
              className="text-brand-ink inline-flex min-h-11 items-center font-semibold"
            >
              {say(template, none ? t.toShop : t.toCourses)}
            </Link>
          )}
        </div>
      )}
    </section>
  );
}

export function Hours({
  blocks,
  courses,
  now,
}: {
  blocks: Block[];
  courses: HomeCourse[];
  now: Date;
}) {
  const list = useRef<HTMLOListElement>(null);
  // En el teléfono las horas van en fila: que se vea la de ahora
  useLayoutEffect(() => {
    const here = list.current?.querySelector<HTMLElement>('[aria-current]');
    if (here && list.current) list.current.scrollLeft = here.offsetLeft - list.current.offsetLeft;
  }, [blocks]);
  return (
    <div className="border-line max-md:border-b md:border-r">
      <h2 className="sr-only">{t.hours}</h2>
      <ol ref={list} className="flex overflow-x-auto md:grid md:py-3">
        {blocks.map((b) => {
          const course = courses.find((c) => c.id === b.course_id);
          const current = running(b, now);
          return (
            <li
              key={b.id}
              aria-current={current ? 'time' : undefined}
              className={`relative w-40 shrink-0 px-5 py-2.5 leading-tight md:w-auto ${current ? 'font-bold' : 'text-muted'}`}
            >
              {current && (
                <span
                  className={`absolute max-md:inset-x-0 max-md:bottom-0 max-md:h-1.5 md:inset-y-0 md:left-0 md:w-1.5 ${course ? colorOf(course) : 'bg-brand'}`}
                />
              )}
              <span className="block tabular-nums">
                {b.starts}
                {current && `, ${t.now}`}
              </span>
              <span className="block break-words">{b.name}</span>
              {b.room && <span className="block break-words">{b.room}</span>}
            </li>
          );
        })}
      </ol>
      <Link
        to="/horario"
        className="text-brand-ink flex min-h-11 items-center px-5 font-semibold md:pb-3"
      >
        {t.week}
      </Link>
    </div>
  );
}

/** Los cursos como cuadernos en una repisa. Sin cuadernos, en una lista. */
export function Shelf({ courses, notebooks }: { courses: HomeCourse[]; notebooks: boolean }) {
  const template = useContext(TemplateContext);
  return (
    <section className="grid content-start gap-4">
      <h2 className="text-2xl font-bold">{say(template, t.courses)}</h2>
      {notebooks ? (
        <ul className="border-muted/40 flex items-end gap-1.5 overflow-x-auto border-b-8 px-2 pt-2">
          {courses.map((c, i) => (
            <li key={c.id} className={`w-19 shrink-0 ${HEIGHTS[i % HEIGHTS.length] ?? ''}`}>
              <Link
                to={`/cursos/${c.id}`}
                title={c.title}
                className={`${colorOf(c)} flex h-full flex-col items-center gap-2 rounded-t-sm px-2 py-3 text-white no-underline transition-transform hover:-translate-y-1.5 focus-visible:-outline-offset-4`}
              >
                <span className="bg-label text-label-ink font-display max-h-full min-h-0 flex-1 overflow-hidden rounded-xs px-1.5 py-3 text-lg leading-tight font-bold [writing-mode:vertical-rl]">
                  {c.title}
                </span>
                <span className="tabular-nums">{t.percent(c.progress)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="divide-line border-line divide-y border-y">
          {courses.map((c) => (
            <li key={c.id}>
              <Link
                to={`/cursos/${c.id}`}
                className="group flex min-h-14 items-center gap-4 py-2 no-underline"
              >
                <span className={`${colorOf(c)} h-8 w-1.5 shrink-0`} />
                <span className="flex-1 font-semibold break-words group-hover:underline">
                  {c.title}
                </span>
                <span className="text-muted tabular-nums">{t.percent(c.progress)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const HEIGHTS = ['h-56', 'h-52', 'h-54', 'h-50'];

/** Qué va a encontrar, dibujado: una hoja de preguntas, un video, algo por entregar o una lectura. */
function Sketch({ type }: { type: ItemType }) {
  return (
    <svg
      viewBox="0 0 200 140"
      className="stroke-ink w-full fill-none stroke-3"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {type === 'ACTIVITY' || type === 'QUIZ' ? (
        <>
          <path className="fill-soft" d="M45 8h110v124H45z" />
          <path d="M62 30h62" />
          {[54, 80, 106].map((y) => (
            <g key={y}>
              <circle cx="68" cy={y} r="7" className={y === 80 ? 'fill-ink' : 'fill-surface'} />
              <path d={`M86 ${String(y)}h${y === 80 ? '50' : '38'}`} />
            </g>
          ))}
        </>
      ) : type === 'VIDEO' || type === 'LIVE' ? (
        <>
          <path className="fill-soft" d="M20 14h160v96H20z" />
          <path className="fill-ink" d="M86 40l36 22-36 22z" />
          <path d="M20 128h160M64 122v12" />
        </>
      ) : type === 'TASK' ? (
        <>
          <path className="fill-soft" d="M38 10h84v122H38z" />
          <path d="M54 34h50M54 54h50M54 74h26" />
          <path className="fill-surface" d="M92 104l6-22 58-58 16 16-58 58z" />
          <path d="M146 34l16 16" />
        </>
      ) : (
        <>
          <path
            className="fill-soft"
            d="M100 30C78 14 46 12 16 20v96c30-8 62-6 84 10 22-16 54-18 84-10V20c-30-8-62-6-84 10z"
          />
          <path d="M100 30v96M34 44c16-3 32-2 48 4M34 66c16-3 32-2 48 4M118 48c16-6 32-7 48-4M118 70c16-6 32-7 48-4" />
        </>
      )}
    </svg>
  );
}
