import type { Difficulty } from './api';
import { ArtCredit, type ArtOf, CourseArt } from './CourseArt';
import { factsOf } from './facts';
import { texts } from './texts';

const t = texts.card;

/** El comienzo de un curso en venta, dentro de su tarjeta: su imagen, su nombre y lo que se sabe de él. */
export function Cover({
  course,
}: {
  course: ArtOf & {
    title: string;
    category?: string | null;
    difficulty?: Difficulty | null;
    goals?: string | null;
    mode?: 'GUIDED' | 'SELF' | null;
    hours?: number | null;
    starts_on?: string | null;
    sections?: unknown[];
  };
}) {
  const facts = factsOf({ ...course, sections: course.sections?.length });
  const goals = (course.goals ?? '').split('\n').filter((line) => line.trim() !== '');
  return (
    <>
      <CourseArt course={course} className="-mx-5 -mt-5 mb-1 rounded-t-[14px]" />
      <span className="grid gap-0.5">
        {(course.category ?? course.difficulty) && (
          <span className="text-muted text-[0.9375rem] break-words">
            {[course.category, course.difficulty && t.difficulties[course.difficulty]]
              .filter(Boolean)
              .join(' · ')}
          </span>
        )}
        <h3 className="text-xl leading-snug font-bold break-words">{course.title}</h3>
        {facts && <span className="text-[0.9375rem]">{facts}</span>}
        <ArtCredit course={course} />
      </span>
      {goals.length > 0 && (
        <details>
          <summary className="min-h-11 cursor-pointer content-center font-semibold">
            {t.goals}
          </summary>
          <ul className="grid list-disc gap-1 pb-2 pl-5">
            {goals.map((goal) => (
              <li key={goal} className="break-words">
                {goal}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
