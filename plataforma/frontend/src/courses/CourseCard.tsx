import type { ReactNode } from 'react';

import { Link } from '../ui/Link';
import { ArtCredit, type ArtOf, CourseArt } from './CourseArt';
import { texts } from './texts';

const t = texts.card;

/**
 * Un curso en una tarjeta. Toda ella es el enlace de su nombre: se abre con el teclado y en otra pestaña. Lo que
 * tiene su propia acción, como el menú, va por encima.
 */
export function CourseCard({
  course,
  to,
  tag,
  menu,
  children,
}: {
  course: ArtOf & { title: string; category?: string | null | undefined };
  /** Null: solo se mira, como en la vista previa. */
  to: string | null;
  tag?: ReactNode;
  menu?: ReactNode;
  children?: ReactNode;
}) {
  const name = (
    <span className="text-xl leading-snug font-bold break-words">{course.title || t.unnamed}</span>
  );
  return (
    <article
      className={`border-line bg-surface relative grid h-full content-start rounded-2xl border ${to ? 'hover:border-brand focus-within:border-brand hover:shadow-lg motion-safe:transition motion-safe:hover:-translate-y-0.5' : ''}`}
    >
      <CourseArt course={course} className="rounded-t-[15px]" />
      {tag && <span className="absolute top-3 left-3">{tag}</span>}
      <div className="grid gap-1.5 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="grid min-w-0 gap-0.5">
            {course.category && (
              <span className="text-muted text-[0.9375rem] break-words">{course.category}</span>
            )}
            <h2 className="min-w-0">
              {to ? (
                <Link
                  to={to}
                  className="no-underline outline-offset-4 after:absolute after:inset-0 after:rounded-2xl"
                >
                  {name}
                </Link>
              ) : (
                name
              )}
            </h2>
          </div>
          {menu && <span className="relative z-10 -mt-2 -mr-2 -mb-2 shrink-0">{menu}</span>}
        </div>
        {children}
        <ArtCredit course={course} />
      </div>
    </article>
  );
}
