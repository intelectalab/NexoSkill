import { ArrowLeft } from 'lucide-react';
import { PageTitle } from '../ui/PageTitle';
import { createContext, type ReactNode, useContext } from 'react';

import { useFeature } from '../template';
import { Link } from '../ui/Link';
import { texts } from './texts';

/** Dónde se practica: en un curso, con lo suyo, o en «Mi ruta», que reúne lo de todos. */
export interface PracticePlace {
  base: string;
  course: string | null;
}
export const MY_PATH: PracticePlace = { base: '/mi-ruta', course: null };
export const inCourse = (id: string): PracticePlace => ({
  base: `/cursos/${id}/practicar`,
  course: id,
});

export const PlaceContext = createContext(MY_PATH);
export const usePlace = () => useContext(PlaceContext);

export function Back({ to, children }: { to: string; children: string }) {
  return (
    <Link
      to={to}
      className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
    >
      <ArrowLeft aria-hidden="true" className="size-5" /> {children}
    </Link>
  );
}

/** Dentro de un curso el título de la página es el del curso: las partes van debajo. */
export function Title({ children }: { children: ReactNode }) {
  const { course } = usePlace();
  return course === null ? (
    <PageTitle>{children}</PageTitle>
  ) : (
    <h2 className="text-2xl font-bold">{children}</h2>
  );
}

type Part = keyof typeof texts.parts;
const paths: Record<Part, string> = {
  topics: '',
  errors: '/errores',
  challenges: '/retos',
  history: '/historial',
};

/** Practicar, el cuaderno de errores y los retos: están juntos. */
export function Parts({ part, pending = 0 }: { part: Part; pending?: number }) {
  const { base, course } = usePlace();
  const rewards = useFeature('rewards');
  return (
    <nav aria-label={texts.practice.title} className="flex flex-wrap gap-2.5">
      {(Object.keys(paths) as Part[])
        .filter((key) => (key !== 'challenges' || rewards) && (key !== 'history' || !course))
        .map((key) => (
          <Link
            key={key}
            to={`${base}${paths[key]}`}
            aria-current={key === part ? 'page' : undefined}
            className="rounded-button border-line bg-surface hover:bg-soft aria-[current=page]:bg-brand aria-[current=page]:text-on-brand aria-[current=page]:border-brand inline-flex min-h-11 items-center gap-2 border px-4 font-semibold no-underline"
          >
            {key === 'topics' && !course ? texts.places.mine : texts.parts[key]}
            {key === 'errors' && pending > 0 && (
              <span className="bg-warn-soft text-warn rounded-full px-2 text-sm font-bold tabular-nums">
                {pending}
              </span>
            )}
          </Link>
        ))}
    </nav>
  );
}
