import { useContext } from 'react';

import { minutes, weekdayOf } from '../agenda/lanes';
import type { Block } from '../agenda/schedule';
import { texts as courseTexts } from '../courses/texts';
import type { CourseMode, ItemType, WorldLook } from '../courses/api';
import type { Scene } from '../questions/board/draft';
import { SceneView } from '../questions/board/SceneView';
import { say, TemplateContext } from '../template';
import { Link } from '../ui/Link';
import { Ring } from '../ui/Ring';
import { Hero, heroMain, heroPlain } from './Hero';
import { texts } from './texts';

const t = texts.studentHome;

export type HomeCourse = WorldLook & {
  id: string;
  title: string;
  cover?: Scene | null;
  progress: number;
  mode?: CourseMode;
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

/** Lo que sigue, en grande: es lo primero que ve. */
export function Next({
  course,
  courses,
  sells,
}: {
  course: HomeCourse | null;
  courses: HomeCourse[];
  sells: boolean;
}) {
  const template = useContext(TemplateContext);
  const none = courses.length === 0;
  const lessons = courses.filter((c) => c.mode !== 'MOCKS');
  const done = lessons.length > 0 && lessons.every((c) => c.progress === 100);
  if (!course?.next)
    return (
      <Hero label={t.next}>
        <h2 className="text-3xl leading-tight font-bold text-balance">
          {say(template, none ? (sells ? t.pickOne : t.noCourses) : done ? t.finished : t.waiting)}
        </h2>
        <p>{say(template, none ? (sells ? t.pickDetail : t.noCoursesDetail) : t.review)}</p>
        {(sells || !none) && (
          <Link to={none ? '/catalogo' : '/cursos'} className={`mt-3 ${heroMain}`}>
            {say(template, none ? t.toShop : t.toCourses)}
          </Link>
        )}
      </Hero>
    );
  const { next } = course;
  return (
    <Hero
      label={t.next}
      aside={
        <span aria-hidden="true" className="hidden w-52 md:block">
          {course.cover ? <SceneView scene={course.cover} wide /> : <Sketch type={next.type} />}
        </span>
      }
    >
      <p className="break-words">{course.title}</p>
      <h2 className="text-3xl leading-tight font-bold text-balance break-words">{next.title}</h2>
      <p>
        {courseTexts.types[next.type][0]} ·{' '}
        {say(template, course.progress === 0 ? t.untouched : t.sofar(course.progress))}
      </p>
      <div className="mt-3 flex flex-wrap gap-3">
        <Link to={`/cursos/${course.id}/${next.id}`} className={heroMain}>
          {course.progress === 0 ? t.start : t.go}
        </Link>
        <Link to={`/cursos/${course.id}`} className={heroPlain}>
          {say(template, t.seeCourse)}
        </Link>
      </div>
    </Hero>
  );
}

/** Las clases de hoy. La de ahora va resaltada. */
export function Hours({ blocks, now }: { blocks: Block[]; now: Date }) {
  if (blocks.length === 0) return null;
  return (
    <section className="grid content-start gap-3">
      <Head title={t.hours} to="/horario" more={t.week} />
      <ol className="grid gap-2.5">
        {blocks.map((b) => {
          const current = running(b, now);
          return (
            <li
              key={b.id}
              aria-current={current ? 'time' : undefined}
              className={`flex items-center gap-4 rounded-xl border px-4 py-3 leading-tight ${
                current ? 'border-brand bg-surface' : 'border-box-line bg-box'
              }`}
            >
              <b className="shrink-0 tabular-nums">{b.starts}</b>
              <span className="min-w-0 flex-1">
                <b className="block break-words">{b.name}</b>
                <span className="text-muted break-words">
                  {[b.teacher, b.room].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className={current ? 'text-brand-ink font-bold' : 'text-muted tabular-nums'}>
                {current ? t.now : t.until(b.ends)}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Los cursos con lo que lleva de cada uno. */
export function Shelf({ courses }: { courses: HomeCourse[] }) {
  const template = useContext(TemplateContext);
  return (
    <section className="grid content-start gap-3">
      <Head title={say(template, t.courses)} to="/cursos" more={t.all} />
      <ul className="grid gap-2.5">
        {courses.map((c) => (
          <li key={c.id} className="grid">
            <Link
              to={`/cursos/${c.id}`}
              className="border-box-line bg-box hover:border-brand flex items-center gap-4 rounded-2xl border px-4 py-3 leading-tight font-semibold no-underline"
            >
              {c.mode !== 'MOCKS' && (
                <Ring label={say(template, t.progress(c.title))} percent={c.progress} />
              )}
              <span className="min-w-0 break-words">
                {c.title}
                {c.mode === 'MOCKS' && (
                  <span className="text-muted block font-normal">{courseTexts.card.mocks}</span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Head({ title, to, more }: { title: string; to: string; more: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
      <h2 className="text-2xl font-bold">{title}</h2>
      <Link to={to} className="text-brand-ink font-semibold">
        {more}
      </Link>
    </div>
  );
}

/** Qué va a encontrar, dibujado: una hoja de preguntas, un video, algo por entregar o una lectura. */
function Sketch({ type }: { type: ItemType }) {
  return (
    <svg
      viewBox="0 0 200 140"
      className="stroke-accent w-full fill-none stroke-3"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {type === 'ACTIVITY' || type === 'QUIZ' ? (
        <>
          <path className="fill-hero-ink/8" d="M45 8h110v124H45z" />
          <path d="M62 30h62" />
          {[54, 80, 106].map((y) => (
            <g key={y}>
              <circle cx="68" cy={y} r="7" className={y === 80 ? 'fill-accent' : 'fill-hero'} />
              <path d={`M86 ${String(y)}h${y === 80 ? '50' : '38'}`} />
            </g>
          ))}
        </>
      ) : type === 'VIDEO' || type === 'LIVE' ? (
        <>
          <path className="fill-hero-ink/8" d="M20 14h160v96H20z" />
          <path className="fill-accent" d="M86 40l36 22-36 22z" />
          <path d="M20 128h160M64 122v12" />
        </>
      ) : type === 'TASK' ? (
        <>
          <path className="fill-hero-ink/8" d="M38 10h84v122H38z" />
          <path d="M54 34h50M54 54h50M54 74h26" />
          <path className="fill-hero" d="M92 104l6-22 58-58 16 16-58 58z" />
          <path d="M146 34l16 16" />
        </>
      ) : (
        <>
          <path
            className="fill-hero-ink/8"
            d="M100 30C78 14 46 12 16 20v96c30-8 62-6 84 10 22-16 54-18 84-10V20c-30-8-62-6-84 10z"
          />
          <path d="M100 30v96M34 44c16-3 32-2 48 4M34 66c16-3 32-2 48 4M118 48c16-6 32-7 48-4M118 70c16-6 32-7 48-4" />
        </>
      )}
    </svg>
  );
}
